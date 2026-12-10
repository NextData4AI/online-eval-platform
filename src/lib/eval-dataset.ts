import type { AnnotationMode, EvalConclusion, EvalRecord, MachineRelation } from "./eval-types";

export const DATASET_VIEWS = ["全部", "Goodcase", "Badcase", "回归", "校准"] as const;
export type DatasetView = (typeof DATASET_VIEWS)[number];
export type DatasetSelection = Exclude<DatasetView, "全部">;
export const CALIBRATION_STATUSES = ["待校准", "校准中", "已校准"] as const;
export const CALIBRATION_NOTE_HEADERS = {
  calibrationReason: "疑似漏判或误判原因",
  calibrationCriteriaGap: "评测标准遗漏",
  calibrationSuggestion: "评测器优化建议",
} as const;
export function isCalibrationStatus(value: string): value is NonNullable<EvalRecord["calibrationStatus"]> {
  return CALIBRATION_STATUSES.some((status) => status === value);
}

export function recordCalibrationStatus(record: EvalRecord): EvalRecord["calibrationStatus"] {
  const { calibrationReason, calibrationSuggestion, calibrationStatus } = record;
  if (calibrationReason === undefined && calibrationSuggestion === undefined) return calibrationStatus;
  const hasReason = Boolean(calibrationReason?.trim());
  const hasSuggestion = Boolean(calibrationSuggestion?.trim());
  if (hasReason && hasSuggestion) return "已校准";
  return hasReason || hasSuggestion ? "校准中" : "待校准";
}
export const DATASET_OPTIONS: Array<{ key: DatasetSelection; label: string }> = [
  { key: "Goodcase", label: "Goodcase 库" },
  { key: "Badcase", label: "Badcase 库" },
  { key: "回归", label: "回归测试候选集" },
  { key: "校准", label: "评测器校准集" },
];

export function canChooseDataset(record: EvalRecord, choice: DatasetSelection): boolean {
  const relation = recordRelation(record);
  if (!relation) return false;
  if (choice === "Goodcase") return record.humanConclusion === "通过";
  if (choice === "Badcase") return record.humanConclusion === "不通过";
  if (choice === "校准") return record.annotationMode === "独立模式" || relation === "漏判" || relation === "误判";
  return true;
}

export function datasetSelectionPatch(record: EvalRecord, choices: DatasetSelection[]): Partial<EvalRecord> {
  const datasetSelections = [...new Set(choices)].filter((choice) => canChooseDataset(record, choice));
  return { datasetSelections, regressionCandidate: datasetSelections.includes("回归") };
}
export type RegressionStatus = "已入回归集" | "待补充" | "可选" | "已移出";

/** 以人工结论为基准，判断机评是否判断正确。 */
export function machineRelation(machine: EvalConclusion, human: EvalConclusion): MachineRelation {
  if (machine === "通过") return human === "通过" ? "正确放行" : "漏判";
  return human === "不通过" ? "正确识别" : "误判";
}

export function recordRelation(record: EvalRecord): MachineRelation | undefined {
  if (record.reviewStatus !== "已复核" || !record.humanConclusion) return undefined;
  return machineRelation(record.machineConclusion, record.humanConclusion);
}

/** Guidance never selects a dataset: only an explicit saved selection creates membership. */
export function datasetGuidance(record: EvalRecord) {
  const relation = recordRelation(record);
  if (!relation) return undefined;
  const assistantNeedsRepair = record.humanConclusion === "不通过";
  const evaluatorNeedsOptimization = relation === "漏判" || relation === "误判";
  return {
    relation,
    consistent: !evaluatorNeedsOptimization,
    pool: assistantNeedsRepair ? ("Badcase" as const) : ("Goodcase" as const),
    regression: assistantNeedsRepair ? ("优先加入" as const) : ("按需加入" as const),
    calibration: evaluatorNeedsOptimization ? ("优先加入" as const) : ("抽样加入" as const),
    assistantNeedsRepair,
    evaluatorNeedsOptimization,
  };
}

export function defaultDatasetSelections(record: EvalRecord): DatasetSelection[] {
  const guidance = datasetGuidance(record);
  if (!guidance) return [];
  const choices: DatasetSelection[] = [guidance.pool];
  if (guidance.assistantNeedsRepair) choices.push("回归");
  if (guidance.evaluatorNeedsOptimization) choices.push("校准");
  return choices;
}

export function submittedReviewDatasets(record: EvalRecord): Partial<EvalRecord> {
  const choices = defaultDatasetSelections(record);
  return {
    ...datasetSelectionPatch(record, choices),
    ...(choices.includes("校准") ? { calibrationStatus: "待校准" } : {}),
  };
}

/** 提交前已看过机评的会话只能按快速模式标注。 */
export function pendingMode(record: EvalRecord, queueMode: AnnotationMode): AnnotationMode {
  return record.machineRevealed ? "快速模式" : queueMode;
}

/** 当前独立标注入口不接受已完成或已提前看过机评的记录，避免污染校准数据。 */
export function canAnnotateIndependently(record: EvalRecord): boolean {
  return record.reviewStatus !== "已复核" && !record.machineRevealed;
}

export function datasetPlacement(record: EvalRecord) {
  const relation = recordRelation(record);
  if (!relation || !record.humanConclusion) return undefined;
  const bad = record.humanConclusion === "不通过";
  const selected = (record.datasetSelections ?? []).filter((choice) => canChooseDataset(record, choice));
  const candidate = selected.includes("回归");
  const ready = candidate && Boolean(record.expectedBehavior?.trim()) && Boolean(record.passCriteria?.trim());
  const regression: RegressionStatus = ready ? "已入回归集" : candidate ? "待补充" : bad ? "已移出" : "可选";
  return {
    relation,
    pool: selected.includes(bad ? "Badcase" : "Goodcase") ? (bad ? ("Badcase" as const) : ("Goodcase" as const)) : undefined,
    candidate,
    regression,
    calibration: selected.includes("校准"),
  };
}

export function regressionWorkflow(record: EvalRecord) {
  const placement = datasetPlacement(record);
  if (!placement?.candidate) return undefined;
  const needsRepair = record.humanConclusion === "不通过";
  const ready = placement.regression === "已入回归集";
  const canVerify = ready && (!needsRepair || Boolean(record.regressionRepair?.trim()));
  const priority = needsRepair ? "优先" : "按需";
  if (!ready) return { priority, needsRepair, canVerify, status: "待补充用例" };
  if (!canVerify) return { priority, needsRepair, canVerify, status: "待修复" };
  const status = record.regressionResult === "通过" ? "验证通过"
    : record.regressionResult === "不通过" ? "验证未通过" : "待离线验证";
  return { priority, needsRepair, canVerify, status };
}

export function regressionCriteriaPatch(record: EvalRecord, expected: string, criteria: string): Partial<EvalRecord> {
  const expectedBehavior = expected.trim();
  const passCriteria = criteria.trim();
  if (expectedBehavior === (record.expectedBehavior ?? "").trim() && passCriteria === (record.passCriteria ?? "").trim()) return {};
  return { expectedBehavior, passCriteria, regressionResult: undefined, regressionEvidence: undefined };
}

export function regressionRepairPatch(record: EvalRecord, repair: string): Partial<EvalRecord> | undefined {
  const regressionRepair = repair.trim();
  if (!regressionRepair || record.humanConclusion !== "不通过" || datasetPlacement(record)?.regression !== "已入回归集") return undefined;
  if (regressionRepair === record.regressionRepair?.trim()) return {};
  return { regressionRepair, regressionResult: undefined, regressionEvidence: undefined };
}

export function regressionVerificationPatch(record: EvalRecord, result: EvalConclusion, evidence: string): Partial<EvalRecord> | undefined {
  const regressionEvidence = evidence.trim();
  if (!regressionEvidence || !regressionWorkflow(record)?.canVerify) return undefined;
  return { regressionResult: result, regressionEvidence };
}

export function inDataset(record: EvalRecord, view: DatasetView): boolean {
  if (view === "全部") return record.reviewStatus === "已复核";
  const placement = datasetPlacement(record);
  if (!placement) return false;
  if (view === "回归") return placement.candidate;
  if (view === "校准") return placement.calibration;
  return placement.pool === view;
}

function percent(part: number, whole: number): number | undefined {
  return whole ? Math.round((part / whole) * 1000) / 10 : undefined;
}

/** 正式准确性统计只用独立模式样本；快速模式一致率仅作参考。 */
export function calibrationStats(records: EvalRecord[]) {
  const counts: Record<MachineRelation, number> = { 正确放行: 0, 正确识别: 0, 漏判: 0, 误判: 0 };
  let fastTotal = 0;
  let fastAgree = 0;
  for (const record of records) {
    const relation = recordRelation(record);
    if (!relation) continue;
    if (record.annotationMode === "独立模式") counts[relation] += 1;
    else if (record.annotationMode === "快速模式") {
      fastTotal += 1;
      if (relation === "正确放行" || relation === "正确识别") fastAgree += 1;
    }
  }
  const total = counts.正确放行 + counts.正确识别 + counts.漏判 + counts.误判;
  return {
    total,
    counts,
    accuracy: percent(counts.正确放行 + counts.正确识别, total),
    // 机评「不通过」里真正有问题的比例
    precision: percent(counts.正确识别, counts.正确识别 + counts.误判),
    // 真正有问题的会话被机评发现的比例
    recall: percent(counts.正确识别, counts.正确识别 + counts.漏判),
    fastTotal,
    fastAgreement: percent(fastAgree, fastTotal),
  };
}
