import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { createElement, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { CalibrationNotes } from "@/components/calibration-notes";
import { RegressionSection } from "@/components/regression-section";
import { answerScoreDifference, CALIBRATION_STATUSES, DATASET_SELECTIONS, isCalibrationStatus, calibrationStats, canAnnotateIndependently, datasetPlacement, inDataset, machineRelation, pendingMode, recordCalibrationStatus, recordStandardAnswer, regressionStandardAnswerPatch, regressionVerificationPatch, regressionWorkflow } from "@/lib/eval-dataset";
import type { EvalRecord } from "@/lib/eval-types";
import * as XLSX from "xlsx";
import { createReviewWorkbook } from "@/lib/eval-export";
import { parseReviewFile } from "@/lib/eval-import";
import { datasetResultRows } from "@/lib/eval-dataset-results";
import { useEvalStore } from "@/lib/eval-store";

const base: EvalRecord = { id: "s1", seq: 1, date: "2026-12-08", isVoice: "否", plantName: "电站A", plantStatus: "正常", country: "中国", toolName: "无", toolSuccess: "无", userFeedback: "未评价", fromRecommendation: false, question: "功率查询", thinking: "", answer: "", context: "", scenario: "数据查询", machineScores: { intent: 5, accuracy: 5, clarity: 5, followup: 5, foxRelevance: 5 }, machineTotal: 100, machineConclusion: "通过", machineFailReason: "", reviewStatus: "待复核" };
const done = (patch: Partial<EvalRecord>): EvalRecord => ({ ...base, reviewStatus: "已复核", ...patch });

describe("评测数据集明细", () => {
  it("按已保存的状态组合筛选，并支持筛出未加入的记录", () => {
    const records = [
      done({ id: "partial", humanConclusion: "不通过", calibrationSuggestion: "历史建议" }),
      done({ id: "complete", humanConclusion: "不通过", calibrationReason: "原因", calibrationSuggestion: "建议", standardAnswer: "标准答案" }),
      done({ id: "unassigned", machineConclusion: "不通过", humanConclusion: "不通过" }),
    ];
    const matching = datasetResultRows(records, "Badcase", "功率", "数据查询", "漏判", { calibration: "已校准", regression: "待离线验证" });
    expect(matching.map(({ record }) => record.id)).toEqual(["complete"]);
    const unassigned = datasetResultRows(records, "Badcase", "", "全部", undefined, { calibration: "未加入" });
    expect(unassigned.map(({ record }) => record.id)).toEqual(["unassigned"]);
    const calibrating = datasetResultRows(records, "校准", "", "全部", undefined, { calibration: "校准中", regression: "待离线验证" });
    expect(calibrating.map(({ record }) => record.id)).toEqual(["partial"]);
  });

  it("默认按处理时间排序，历史数据按问答日期排序，评分可按数字升降序排列", () => {
    const records = [
      done({ id: "recent-question", humanConclusion: "不通过", machineTotal: 100, date: "2026-12-10" }),
      done({ id: "processed", humanConclusion: "不通过", machineTotal: 9, date: "2026-11-01", resultUpdatedAt: "2026-12-11T09:00:00Z" }),
      done({ id: "older-question", humanConclusion: "不通过", machineTotal: 80, date: "2026-11-25" }),
    ];
    const ids = (sort?: Parameters<typeof datasetResultRows>[5]["sort"]) =>
      datasetResultRows(records, "回归", "", "全部", undefined, { sort }).map(({ record }) => record.id);
    expect(ids()).toEqual(["processed", "recent-question", "older-question"]);
    expect(ids({ column: "machineScore", direction: "ascending" })).toEqual(["processed", "older-question", "recent-question"]);
    expect(ids({ column: "machineScore", direction: "descending" })).toEqual(["recent-question", "older-question", "processed"]);
  });

  it("记录标注提交、回归和校准写入的时间，跳过草稿、翻译和重复保存", () => {
    window.localStorage.clear();
    const hook = renderHook(() => useEvalStore());
    try {
      act(() => hook.result.current.importRecords([base]));
      act(() => hook.result.current.updateRecord(base.id, { reviewStatus: "待复核" }));
      expect(hook.result.current.records[0]?.resultUpdatedAt).toBeUndefined();
      vi.setSystemTime(new Date("2026-12-11T09:00:00Z"));
      act(() => hook.result.current.updateRecord(base.id, { reviewStatus: "已复核", humanConclusion: "不通过" }));
      expect(hook.result.current.records[0]?.resultUpdatedAt).toBe("2026-12-11T09:00:00.000Z");
      vi.setSystemTime(new Date("2026-12-11T10:00:00Z"));
      act(() => hook.result.current.updateRecord(base.id, { standardAnswer: "标准答案" }));
      expect(hook.result.current.records[0]?.resultUpdatedAt).toBe("2026-12-11T10:00:00.000Z");
      vi.setSystemTime(new Date("2026-12-11T11:00:00Z"));
      act(() => hook.result.current.updateRecord(base.id, { calibrationReason: "原因" }));
      expect(hook.result.current.records[0]?.resultUpdatedAt).toBe("2026-12-11T11:00:00.000Z");
      vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
      act(() => hook.result.current.updateRecord(base.id, { calibrationReason: "原因", translatedConversation: "翻译" }));
      expect(hook.result.current.records[0]?.resultUpdatedAt).toBe("2026-12-11T11:00:00.000Z");
    } finally {
      hook.unmount();
      window.localStorage.clear();
      vi.useRealTimers();
    }
  });
});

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
    expect(datasetPlacement(record)).toMatchObject({ pool: "Goodcase", relation: "正确放行", candidate: false, calibration: true });
    expect(inDataset(record, "校准")).toBe(true);
    expect(inDataset({ ...record, humanScores: { ...base.machineScores, [key]: 3.1 } }, "校准")).toBe(false);
  });

  it("双不通过时，反向分差同样触发校准，同时保留助手处理", () => {
    const zeroScores = { intent: 0, accuracy: 0, clarity: 0, followup: 0, foxRelevance: 0 };
    const record = done({ machineConclusion: "不通过", humanConclusion: "不通过", machineScores: zeroScores, machineTotal: 0, humanScores: { ...zeroScores, followup: 2 }, humanTotal: 6 });
    expect(answerScoreDifference(record, "followup")).toBe(-2);
    expect(datasetPlacement(record)).toMatchObject({ relation: "正确识别", pool: "Badcase", candidate: true, calibration: true });
    expect(DATASET_SELECTIONS.filter((view) => inDataset(record, view))).toEqual(["Badcase", "回归", "校准"]);
    const rows = datasetResultRows([record], "校准", "", "全部", "正确识别", { calibration: "待校准" });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.calibration).toBe("待校准");
  });

  it("历史四分制折算到五分制后比较，缺少维度评分时保留原有归集", () => {
    const record = done({ machineScores: { ...base.machineScores, intent: 3, accuracy: 4 }, humanConclusion: "通过", humanScoreScale: 4, humanScores: { intent: 4, accuracy: 2, clarity: 4, followup: 4, foxRelevance: 4 } });
    expect(inDataset(record, "校准")).toBe(true);
    expect(answerScoreDifference(record, "intent")).toBe(-2);
    expect(answerScoreDifference(record, "accuracy")).toBe(1.5);
    expect(inDataset({ ...record, machineScores: { ...record.machineScores, intent: 4 } }, "校准")).toBe(false);
    const missing = done({ humanConclusion: "通过" });
    expect(answerScoreDifference(missing, "intent")).toBeUndefined();
    expect(inDataset(missing, "校准")).toBe(false);
  });

  it("校准状态仅接受待校准、校准中、已校准", () => {
    expect(CALIBRATION_STATUSES).toEqual(["待校准", "校准中", "已校准"]);
    for (const status of ["待校准", "校准中", "已校准"]) expect(isCalibrationStatus(status)).toBe(true);
    expect(isCalibrationStatus("已标注")).toBe(false);
    expect(isCalibrationStatus("")).toBe(false);
  });
  it("仅凭已保存的分歧原因判定已校准，兼容旧的校准状态和建议", () => {
    const record = done({ calibrationStatus: "校准中", calibrationCriteriaGap: "历史标准遗漏" });
    expect(recordCalibrationStatus(record)).toBe("校准中");
    expect(recordCalibrationStatus({ ...record, calibrationReason: "  ", calibrationSuggestion: "历史建议" })).toBe("待校准");
    expect(recordCalibrationStatus({ ...record, calibrationReason: "漏判原因" })).toBe("已校准");
    expect(recordCalibrationStatus({ ...record, calibrationSuggestion: "优化建议" })).toBe("校准中");
    expect(recordCalibrationStatus({ ...record, calibrationSuggestion: "历史建议", calibrationStatus: "待校准" })).toBe("待校准");
    expect(recordCalibrationStatus({ ...record, calibrationReason: "漏判原因", calibrationSuggestion: "优化建议" })).toBe("已校准");
  });

  it("评测器校准流程只填写分歧原因，状态随保存更新", () => {
    function Workflow() {
      const [record, setRecord] = useState(() => done({ humanConclusion: "不通过", calibrationSuggestion: "历史建议" }));
      return createElement(CalibrationNotes, {
        record,
        onSave: (calibrationReason) => {
          setRecord({ ...record, calibrationReason });
          return true;
        },
      });
    }

    const view = render(createElement(Workflow));
    try {
      const input = screen.getByRole("textbox", { name: "分歧原因" });
      const save = screen.getByRole("button", { name: "保存校准记录" });
      expect(screen.queryByLabelText("评测器优化建议")).not.toBeInTheDocument();
      expect(save).toBeDisabled();
      fireEvent.change(input, { target: { value: "机评遗漏工具返回的限制" } });
      fireEvent.click(save);
      expect(screen.getByText("已校准", { exact: true })).toBeInTheDocument();
      fireEvent.change(input, { target: { value: "" } });
      fireEvent.click(save);
      expect(screen.getByText("待校准", { exact: true })).toBeInTheDocument();
    } finally {
      view.unmount();
    }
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
  it("自动归集后补齐标准答案即可进入回归 Dataset", () => {
    const record = done({ humanConclusion: "不通过" });
    expect(datasetPlacement(record)?.regression).toBe("待补充");
    expect(datasetPlacement({ ...record, passCriteria: "包含型号确认" })?.regression).toBe("待补充");
    expect(datasetPlacement({ ...record, standardAnswer: "确认型号" })?.regression).toBe("已入回归集");
  });
  it("提交前看过机评的会话只能按快速模式标注", () => {
    expect(pendingMode({ ...base, machineRevealed: true }, "独立模式")).toBe("快速模式");
    expect(pendingMode(base, "独立模式")).toBe("独立模式");
  });
});

describe("AI助手处理流程", () => {
  const candidate = () => done({ humanConclusion: "不通过" });

  function Workflow({ initial }: { initial: EvalRecord }) {
    const [record, setRecord] = useState(initial);
    return createElement(RegressionSection, {
      record,
      onSave: (update) => {
        const patch = update(record);
        if (!patch) return false;
        setRecord({ ...record, ...patch });
        return true;
      },
    });
  }

  it("保存非空标准答案后，可以直接登记离线验证", () => {
    const incomplete = candidate();
    expect(regressionWorkflow(incomplete)?.status).toBe("待补充标准答案");
    expect(regressionStandardAnswerPatch(incomplete, "  ")).toBeUndefined();
    expect(regressionVerificationPatch(incomplete, "通过", "复跑成功")).toBeUndefined();
    const ready = { ...incomplete, ...regressionStandardAnswerPatch(incomplete, " 确认型号 ") };
    expect(ready.standardAnswer).toBe("确认型号");
    expect(regressionWorkflow(ready)?.status).toBe("待离线验证");
    const verified = { ...ready, ...regressionVerificationPatch(ready, "通过", "复跑成功") };
    expect(regressionWorkflow(verified)?.status).toBe("验证通过");
  });

  it("处理表单仅需一个标准答案，保存后解锁验证入口", () => {
    const view = render(createElement(Workflow, { initial: candidate() }));
    try {
      const save = screen.getByRole("button", { name: "保存标准答案" });
      const verification = screen.getByRole("combobox", { name: "回归验证结论" });
      expect(save).toBeDisabled();
      expect(verification).toBeDisabled();
      expect(screen.queryByLabelText("问题修复")).not.toBeInTheDocument();
      fireEvent.change(screen.getByLabelText("标准答案"), { target: { value: "先确认设备型号" } });
      expect(save).toBeEnabled();
      expect(verification).toBeDisabled();
      fireEvent.click(save);
      expect(screen.getByText("待离线验证")).toBeInTheDocument();
      expect(verification).toBeEnabled();
    } finally {
      view.unmount();
    }
  });

  it("验证结果保存后置灰，修改验证记录后可再次保存", () => {
    const initial = { ...candidate(), standardAnswer: "确认型号", regressionResult: "通过" as const, regressionEvidence: "首次复跑通过" };
    const view = render(createElement(Workflow, { initial }));
    try {
      const save = screen.getByRole("button", { name: "保存验证结果" });
      const evidence = screen.getByLabelText("验证记录");
      expect(save).toBeDisabled();
      fireEvent.change(evidence, { target: { value: "第二次复跑通过" } });
      expect(save).toBeEnabled();
      fireEvent.click(save);
      expect(save).toBeDisabled();
      expect(evidence).toHaveValue("第二次复跑通过");
      fireEvent.change(evidence, { target: { value: " 第二次复跑通过 " } });
      expect(save).toBeDisabled();
      fireEvent.change(evidence, { target: { value: "第三次复跑通过" } });
      expect(save).toBeEnabled();
    } finally {
      view.unmount();
    }
  });

  it("保留历史回归资料，Goodcase 不再进入回归流程", () => {
    const record = done({ expectedBehavior: "确认型号", humanConclusion: "通过", datasetSelections: ["Goodcase", "回归"] });
    expect(regressionWorkflow(record)).toBeUndefined();
    expect(regressionStandardAnswerPatch(record, "新答案")).toBeUndefined();
    expect(regressionVerificationPatch(record, "通过", "复跑成功")).toBeUndefined();
  });

  it("沿用历史预期行为，修改标准答案后重新验证", () => {
    const legacy = { ...candidate(), expectedBehavior: "确认型号", passCriteria: "给出适用型号", regressionRepair: "补充型号确认" };
    expect(recordStandardAnswer(legacy)).toBe("确认型号");
    const verified = { ...legacy, ...regressionVerificationPatch(legacy, "不通过", "未确认型号") };
    expect(regressionWorkflow(verified)?.status).toBe("验证未通过");
    expect(regressionStandardAnswerPatch(verified, " 确认型号 ")).toBeUndefined();
    const revised = { ...verified, ...regressionStandardAnswerPatch(verified, "确认设备") };
    expect(recordStandardAnswer(revised)).toBe("确认设备");
    expect(revised).toMatchObject({ expectedBehavior: "确认型号", passCriteria: "给出适用型号", regressionResult: undefined, regressionEvidence: undefined });
    expect(regressionWorkflow(revised)?.status).toBe("待离线验证");
  });

  it("导出再导入时保留标准答案、原回答和历史处理资料", async () => {
    const record = {
      ...candidate(),
      answer: "根据设备信息直接操作",
      standardAnswer: "先确认设备型号",
      expectedBehavior: "历史预期行为",
      passCriteria: "历史通过标准",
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
    expect(imported).toMatchObject({ answer: record.answer, standardAnswer: record.standardAnswer, expectedBehavior: record.expectedBehavior, passCriteria: record.passCriteria, regressionRepair: record.regressionRepair, regressionResult: record.regressionResult, regressionEvidence: record.regressionEvidence, calibrationStatus: record.calibrationStatus });
    expect(imported && regressionWorkflow(imported)?.status).toBe("验证通过");
  });

  it("旧模板缺少原回答时，不以标准答案冒充助手原回答", async () => {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet([{ 问题: "怎么确认型号？", 标准答案: "查看设备铭牌" }]));
    const buffer = XLSX.write(workbook, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    const [imported] = await parseReviewFile({ arrayBuffer: async () => buffer } as File);
    expect(imported).toMatchObject({ answer: "", standardAnswer: "查看设备铭牌" });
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
