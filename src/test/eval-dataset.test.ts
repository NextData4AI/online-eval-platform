import { describe, expect, it } from "vitest";
import { CALIBRATION_STATUSES, DATASET_SELECTIONS, isCalibrationStatus, calibrationStats, canAnnotateIndependently, datasetPlacement, inDataset, machineRelation, pendingMode, recordCalibrationStatus, regressionCriteriaPatch, regressionRepairPatch, regressionVerificationPatch, regressionWorkflow } from "@/lib/eval-dataset";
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
  it.each(["intent", "accuracy", "clarity", "followup", "foxRelevance"] as const)("双通过时，%s 分差恰好 2 分即进入校准", (key) => {
    const record = done({ humanConclusion: "通过", humanScores: { ...base.machineScores, [key]: 3 } });
    expect(DATASET_SELECTIONS.filter((view) => inDataset(record, view))).toEqual(["Goodcase", "校准"]);
    expect(inDataset({ ...record, humanScores: { ...base.machineScores, [key]: 3.1 } }, "校准")).toBe(false);
  });

  it("双不通过时按五分制比较，达到阈值时保留助手处理并进入校准", () => {
    const zeroScores = { intent: 0, accuracy: 0, clarity: 0, followup: 0, foxRelevance: 0 };
    const record = done({
      machineConclusion: "不通过",
      humanConclusion: "不通过",
      machineScores: { ...zeroScores, followup: 0.5 },
      humanScores: { ...zeroScores, followup: 2 },
      humanScoreScale: 4,
    });
    expect(DATASET_SELECTIONS.filter((view) => inDataset(record, view))).toEqual(["Badcase", "回归", "校准"]);
    expect(inDataset({ ...record, machineScores: { ...zeroScores, followup: 1 } }, "校准")).toBe(false);
    expect(inDataset({ ...record, humanScores: undefined }, "校准")).toBe(false);
  });

  it("校准状态仅接受待校准、校准中、已校准", () => {
    expect(CALIBRATION_STATUSES).toEqual(["待校准", "校准中", "已校准"]);
    for (const status of ["待校准", "校准中", "已校准"]) expect(isCalibrationStatus(status)).toBe(true);
    expect(isCalibrationStatus("已标注")).toBe(false);
    expect(isCalibrationStatus("")).toBe(false);
  });
  it("校准状态按已保存的原因和建议更新，保留未填写过这两项的历史状态", () => {
    const record = done({ calibrationStatus: "校准中", calibrationCriteriaGap: "历史标准遗漏" });
    expect(recordCalibrationStatus(record)).toBe("校准中");
    expect(recordCalibrationStatus({ ...record, calibrationReason: "  ", calibrationSuggestion: "" })).toBe("待校准");
    expect(recordCalibrationStatus({ ...record, calibrationReason: "漏判原因" })).toBe("校准中");
    expect(recordCalibrationStatus({ ...record, calibrationSuggestion: "优化建议" })).toBe("校准中");
    expect(recordCalibrationStatus({ ...record, calibrationReason: "漏判原因", calibrationSuggestion: "优化建议" })).toBe("已校准");
  });
  it("保留旧表归集字段，导出和重新导入的实际去向按人机关系计算", async () => {
    const record = done({ humanConclusion: "通过", annotationMode: "独立模式", humanScores: { intent: 4, accuracy: 4, clarity: 4, followup: 4, foxRelevance: 4 }, datasetSelections: ["Goodcase", "回归", "校准"] });
    const workbook = createReviewWorkbook([record, { ...record, id: "empty", datasetSelections: [] }]);
    const sheet = workbook.Sheets[workbook.SheetNames[0]!]!;
    const rows = XLSX.utils.sheet_to_json(sheet);
    expect(rows).toMatchObject([{ 数据集去向: "Goodcase 库" }, { 数据集去向: "Goodcase 库" }]);
    const buffer = XLSX.write(workbook, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    const records = await parseReviewFile({ arrayBuffer: async () => buffer } as File);
    expect(records[0]?.datasetSelections).toEqual(["Goodcase", "回归", "校准"]);
    expect(records[1]?.datasetSelections).toEqual([]);
    for (const imported of records) {
      expect(DATASET_SELECTIONS.filter((view) => inDataset(imported, view))).toEqual(["Goodcase"]);
    }
  });
  it("校准原因、标准遗漏和优化建议随评测表导出并可重新导入", async () => {
    const notes = {
      calibrationReason: "评测器把暂无数据判为执行失败",
      calibrationCriteriaGap: "缺少设备离线时的空结果判定规则",
      calibrationSuggestion: "补充空结果与工具报错的对比例子",
    };
    const record = done({ machineConclusion: "不通过", humanConclusion: "通过", humanScores: base.machineScores, datasetSelections: ["Goodcase", "校准"], calibrationStatus: "校准中", ...notes });
    const workbook = createReviewWorkbook([record]);
    const sheet = workbook.Sheets[workbook.SheetNames[0]!]!;
    const [row] = XLSX.utils.sheet_to_json(sheet);
    expect(row).toMatchObject({ "疑似漏判或误判原因": notes.calibrationReason, "评测标准遗漏": notes.calibrationCriteriaGap, "评测器优化建议": notes.calibrationSuggestion, "校准状态": "已校准" });
    const buffer = XLSX.write(workbook, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    const [imported] = await parseReviewFile({ arrayBuffer: async () => buffer } as File);
    expect(imported).toMatchObject({ ...notes, calibrationStatus: "已校准" });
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
  it.each([
    ["通过", "通过", ["Goodcase"]],
    ["不通过", "不通过", ["Badcase", "回归"]],
    ["通过", "不通过", ["Badcase", "回归", "校准"]],
    ["不通过", "通过", ["Goodcase", "校准"]],
  ] as const)("机评%s、人工%s的已标注问答始终按人机关系归集", (machineConclusion, humanConclusion, selections) => {
    const record = done({ machineConclusion, humanConclusion, annotationMode: "独立模式" });
    const historical = [
      { ...record, datasetSelections: [] },
      { ...record, datasetSelections: [...DATASET_SELECTIONS], regressionCandidate: true },
    ];
    for (const annotation of [record, ...historical]) {
      expect(DATASET_SELECTIONS.filter((view) => inDataset(annotation, view))).toEqual(selections);
    }
  });
  it.each([undefined, "快速模式"] as const)("历史误判也归入 Goodcase 和校准集（模式 %s）", (annotationMode) => {
    const record = done({ machineConclusion: "不通过", humanConclusion: "通过", ...(annotationMode ? { annotationMode } : {}) });
    expect(DATASET_SELECTIONS.filter((view) => inDataset(record, view))).toEqual(["Goodcase", "校准"]);
    expect(calibrationStats([record]).total).toBe(0);
  });
  it("自动归集为回归候选后补齐两项才进入回归 Dataset", () => {
    const record = done({ humanConclusion: "不通过" });
    expect(datasetPlacement(record)?.regression).toBe("待补充");
    expect(datasetPlacement({ ...record, expectedBehavior: "确认型号" })?.regression).toBe("待补充");
    expect(datasetPlacement({ ...record, expectedBehavior: "确认型号", passCriteria: "包含型号确认" })?.regression).toBe("已入回归集");
  });
  it("提交前看过机评的会话只能按快速模式标注", () => {
    expect(pendingMode({ ...base, machineRevealed: true }, "独立模式")).toBe("快速模式");
    expect(pendingMode(base, "独立模式")).toBe("独立模式");
  });
});

describe("回归测试流程", () => {
  const criteria = { expectedBehavior: "确认型号", passCriteria: "给出适用型号" };
  const candidate = () => done({ ...criteria, humanConclusion: "不通过" });

  it("Badcase 先补齐用例并记录修复，再登记离线验证", () => {
    const incomplete = { ...candidate(), passCriteria: "" };
    expect(regressionWorkflow(incomplete)?.status).toBe("待补充用例");
    expect(regressionRepairPatch(incomplete, "更新工具选择规则")).toBeUndefined();
    const ready = candidate();
    expect(regressionWorkflow(ready)?.status).toBe("待修复");
    expect(regressionVerificationPatch(ready, "通过", "复跑成功")).toBeUndefined();
    const repaired = { ...ready, ...regressionRepairPatch(ready, "更新工具选择规则") };
    expect(regressionWorkflow(repaired)?.status).toBe("待离线验证");
    const verified = { ...repaired, ...regressionVerificationPatch(repaired, "通过", "复跑成功") };
    expect(regressionWorkflow(verified)?.status).toBe("验证通过");
    expect(regressionWorkflow({ ...verified, ...regressionRepairPatch(verified, "再更新规则") })?.status).toBe("待离线验证");
  });

  it("保留历史回归资料，Goodcase 不再进入回归流程", () => {
    const record = done({ ...criteria, humanConclusion: "通过", datasetSelections: ["Goodcase", "回归"] });
    expect(regressionWorkflow(record)).toBeUndefined();
    expect(regressionVerificationPatch(record, "通过", "复跑成功")).toBeUndefined();
  });

  it("修改回归用例会清除旧的验证结论", () => {
    const repaired = { ...candidate(), regressionRepair: "补充型号确认" };
    const verified = { ...repaired, ...regressionVerificationPatch(repaired, "不通过", "未确认型号") };
    expect(regressionWorkflow(verified)?.status).toBe("验证未通过");
    expect(regressionCriteriaPatch(verified, " 确认型号 ", "给出适用型号")).toEqual({});
    expect(regressionWorkflow({ ...verified, ...regressionCriteriaPatch(verified, "确认设备", "使用指定型号") })?.status).toBe("待离线验证");
  });

  it("导出再导入保留修复、回归验证和校准状态", async () => {
    const record = {
      ...candidate(),
      annotationMode: "独立模式" as const,
      datasetSelections: ["Badcase", "回归", "校准"] as NonNullable<EvalRecord["datasetSelections"]>,
      humanScores: { intent: 3, accuracy: 3, clarity: 3, followup: 3, foxRelevance: 3 },
      humanFailReason: "没有确认型号",
      calibrationStatus: "校准中" as const,
      regressionRepair: "补充设备类型检查",
      regressionResult: "通过" as const,
      regressionEvidence: "在离线环境复跑通过",
    };
    const buffer = XLSX.write(createReviewWorkbook([record]), { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    const [imported] = await parseReviewFile({ arrayBuffer: async () => buffer } as File);
    expect(imported).toMatchObject({ regressionRepair: record.regressionRepair, regressionResult: record.regressionResult, regressionEvidence: record.regressionEvidence, calibrationStatus: record.calibrationStatus });
    expect(imported && regressionWorkflow(imported)?.status).toBe("验证通过");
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
