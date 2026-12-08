import { describe, expect, it } from "vitest";
import { calibrationStats, canAnnotateIndependently, datasetSelectionPatch, datasetPlacement, inDataset, machineRelation, pendingMode } from "@/lib/eval-dataset";
import type { EvalRecord } from "@/lib/eval-types";
import * as XLSX from "xlsx";
import { createReviewWorkbook } from "@/lib/eval-export";
import { parseReviewFile } from "@/lib/eval-import";

const base: EvalRecord = { id: "s1", seq: 1, date: "2026-12-08", isVoice: "否", plantName: "电站A", plantStatus: "正常", country: "中国", toolName: "无", toolSuccess: "无", userFeedback: "未评价", fromRecommendation: false, question: "功率查询", thinking: "", answer: "", context: "", scenario: "数据查询", machineScores: { intent: 5, accuracy: 5, clarity: 5, followup: 5, foxRelevance: 5 }, machineTotal: 100, machineConclusion: "通过", machineFailReason: "", reviewStatus: "待复核" };
const done = (patch: Partial<EvalRecord>): EvalRecord => ({ ...base, reviewStatus: "已复核", ...patch });

describe("人机评测关系", () => {
  it("以人工结论为基准计算四种关系", () => {
    expect(machineRelation("通过", "通过")).toBe("正确放行");
    expect(machineRelation("不通过", "不通过")).toBe("正确识别");
    expect(machineRelation("通过", "不通过")).toBe("漏判");
    expect(machineRelation("不通过", "通过")).toBe("误判");
  });
  it("未标注的会话没有人机关系和数据集去向", () => {
    expect(datasetPlacement(base)).toBeUndefined();
    expect(inDataset(base, "Goodcase")).toBe(false);
    expect(inDataset(base, "全部")).toBe(false);
  });
});

describe("数据集流转", () => {
  it("人工数据集选择经导出再导入后保留，未选择仍为空", async () => {
    const record = done({ humanConclusion: "通过", annotationMode: "独立模式", humanScores: { intent: 4, accuracy: 4, clarity: 4, followup: 4, foxRelevance: 4 }, datasetSelections: ["Goodcase", "回归", "校准"] });
    const workbook = createReviewWorkbook([record, { ...record, id: "empty", datasetSelections: [] }]);
    const buffer = XLSX.write(workbook, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    const records = await parseReviewFile({ arrayBuffer: async () => buffer } as File);
    expect(records[0]?.datasetSelections).toEqual(["Goodcase", "回归", "校准"]);
    expect(records[1]?.datasetSelections).toEqual([]);
  });
  it("本期只允许未提前看过机评的待标注会话进行独立标注", () => {
    expect(canAnnotateIndependently(base)).toBe(true);
    expect(canAnnotateIndependently({ ...base, machineRevealed: true })).toBe(false);
    expect(canAnnotateIndependently(done({ annotationMode: "独立模式" }))).toBe(false);
    expect(canAnnotateIndependently(done({ annotationMode: "快速模式" }))).toBe(false);
  });
  it("已标注会话只包含完成标注的记录，不包含入队未完成的记录", () => {
    expect(inDataset(done({ humanConclusion: "通过" }), "全部")).toBe(true);
    expect(inDataset({ ...base, inQueue: true }, "全部")).toBe(false);
  });
  it("标注后不自动进入任何数据集，包括历史自动归类记录", () => {
    for (const record of [done({ humanConclusion: "通过", annotationMode: "独立模式" }), done({ humanConclusion: "不通过", regressionCandidate: true, expectedBehavior: "正确回答", passCriteria: "满足标准" })]) {
      expect(inDataset(record, "全部")).toBe(true);
      for (const view of ["Goodcase", "Badcase", "回归", "校准"] as const) expect(inDataset(record, view)).toBe(false);
    }
  });
  it("只归入人工选中的数据集，可多选且可移除", () => {
    const record = done({ humanConclusion: "通过", annotationMode: "独立模式" });
    const selected = { ...record, ...datasetSelectionPatch(record, ["Goodcase", "回归", "校准"]) };
    expect(inDataset(selected, "Goodcase")).toBe(true);
    expect(inDataset(selected, "回归")).toBe(true);
    expect(inDataset(selected, "校准")).toBe(true);
    expect(inDataset(selected, "Badcase")).toBe(false);
    const removed = { ...selected, ...datasetSelectionPatch(selected, []) };
    expect(datasetPlacement(removed)?.pool).toBeUndefined();
    expect(inDataset(removed, "回归")).toBe(false);
    expect(inDataset(removed, "校准")).toBe(false);
  });
  it("好坏案例遵守人工结论，校准选择保留原有资格限制", () => {
    const pass = done({ humanConclusion: "通过", annotationMode: "快速模式" });
    expect(datasetSelectionPatch(pass, ["Goodcase", "Badcase", "校准"])).toEqual({ datasetSelections: ["Goodcase"], regressionCandidate: false });
    const fail = done({ humanConclusion: "不通过", annotationMode: "独立模式" });
    expect(datasetSelectionPatch(fail, ["Goodcase", "Badcase", "校准"])).toEqual({ datasetSelections: ["Badcase", "校准"], regressionCandidate: false });
    expect(datasetSelectionPatch(base, ["回归"])).toEqual({ datasetSelections: [], regressionCandidate: false });
  });
  it("人工选择回归候选后补齐两项才进入回归 Dataset", () => {
    const record = done({ humanConclusion: "不通过", datasetSelections: ["回归"] });
    expect(datasetPlacement(record)?.regression).toBe("待补充");
    expect(datasetPlacement({ ...record, expectedBehavior: "确认型号" })?.regression).toBe("待补充");
    expect(datasetPlacement({ ...record, expectedBehavior: "确认型号", passCriteria: "包含型号确认" })?.regression).toBe("已入回归集");
  });
  it("提交前看过机评的会话只能按快速模式标注", () => {
    expect(pendingMode({ ...base, machineRevealed: true }, "独立模式")).toBe("快速模式");
    expect(pendingMode(base, "独立模式")).toBe("独立模式");
  });
});

describe("评测器准确性统计", () => {
  it("正式统计只用独立模式，快速模式一致率单独作参考", () => {
    const stats = calibrationStats([
      done({ humanConclusion: "通过", annotationMode: "独立模式" }),
      done({ humanConclusion: "不通过", annotationMode: "独立模式" }),
      done({ humanConclusion: "不通过", machineConclusion: "不通过", annotationMode: "独立模式" }),
      done({ humanConclusion: "通过", machineConclusion: "不通过", annotationMode: "独立模式" }),
      done({ humanConclusion: "通过", annotationMode: "快速模式" }),
      base,
    ]);
    expect(stats.total).toBe(4);
    expect(stats.counts).toEqual({ 正确放行: 1, 正确识别: 1, 漏判: 1, 误判: 1 });
    expect(stats.accuracy).toBe(50);
    expect(stats.precision).toBe(50);
    expect(stats.recall).toBe(50);
    expect(stats.fastTotal).toBe(1);
    expect(stats.fastAgreement).toBe(100);
  });
  it("没有独立模式样本时不给出准确率", () => {
    expect(calibrationStats([done({ humanConclusion: "通过", annotationMode: "快速模式" })]).accuracy).toBeUndefined();
  });
});
