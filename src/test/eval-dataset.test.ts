import { describe, expect, it } from "vitest";
import { calibrationStats, canAnnotateIndependently, datasetPlacement, inDataset, machineRelation, pendingMode } from "@/lib/eval-dataset";
import type { EvalRecord } from "@/lib/eval-types";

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
  it("人工结论决定 Goodcase / Badcase，与机评和模式无关", () => {
    expect(datasetPlacement(done({ humanConclusion: "通过", machineConclusion: "不通过", annotationMode: "快速模式" }))?.pool).toBe("Goodcase");
    expect(datasetPlacement(done({ humanConclusion: "不通过", annotationMode: "独立模式" }))?.pool).toBe("Badcase");
  });
  it("Badcase 默认进回归候选，Goodcase 为可选", () => {
    expect(datasetPlacement(done({ humanConclusion: "不通过" }))?.regression).toBe("待补充");
    expect(datasetPlacement(done({ humanConclusion: "通过" }))?.regression).toBe("可选");
    expect(datasetPlacement(done({ humanConclusion: "通过", regressionCandidate: true }))?.candidate).toBe(true);
    expect(datasetPlacement(done({ humanConclusion: "不通过", regressionCandidate: false }))?.regression).toBe("已移出");
  });
  it("补齐预期行为和通过标准后才进入回归集", () => {
    expect(datasetPlacement(done({ humanConclusion: "不通过", expectedBehavior: "应先确认型号" }))?.regression).toBe("待补充");
    expect(datasetPlacement(done({ humanConclusion: "不通过", expectedBehavior: "应先确认型号", passCriteria: "回答包含型号确认" }))?.regression).toBe("已入回归集");
  });
  it("只有独立模式进入评测器校准集，四种关系都算", () => {
    expect(datasetPlacement(done({ humanConclusion: "通过", annotationMode: "独立模式" }))?.calibration).toBe(true);
    expect(datasetPlacement(done({ humanConclusion: "不通过", annotationMode: "快速模式" }))?.calibration).toBe(false);
    expect(datasetPlacement(done({ humanConclusion: "不通过" }))?.calibration).toBe(false);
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
