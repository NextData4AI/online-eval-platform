import { DIMENSION_META, type AnnotationMode, type EvalConclusion, type EvalRecord, type FiveDimScores, type MachineRelation } from "./eval-types";

export const DATASET_SELECTIONS = ["Goodcase", "Badcase", "回归", "校准"] as const;
export const DATASET_VIEWS = ["全部", ...DATASET_SELECTIONS] as const;
export type DatasetView = (typeof DATASET_VIEWS)[number];
export type DatasetSelection = Exclude<DatasetView, "全部">;
export const DATASET_LABELS: Record<DatasetSelection, string> = {
  回归: "AI助手校准集",
  校准: "评测器校准集",
  Goodcase: "人工通过案例集",
  Badcase: "人工不通过案例集",
};
export const CALIBRATION_STATUSES = ["待校准", "校准中", "已校准"] as const;
const CALIBRATION_SCORE_GAP = 2;
export const REGRESSION_STATUSES = ["待补充标准答案", "待离线验证", "验证通过", "验证未通过"] as const;
export type RegressionStatus = (typeof REGRESSION_STATUSES)[number];
export const STANDARD_ANSWER_HEADER = "标准答案";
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
  if (calibrationReason !== undefined) return calibrationReason.trim() ? "已校准" : "待校准";
  if (calibrationSuggestion === undefined || calibrationStatus === "待校准") return calibrationStatus;
  return calibrationSuggestion.trim() ? "校准中" : "待校准";
}
const PLACEMENT_BY_RELATION = {
  正确放行: { pool: "Goodcase", candidate: false, calibration: false },
  正确识别: { pool: "Badcase", candidate: true, calibration: false },
  漏判: { pool: "Badcase", candidate: true, calibration: true },
  误判: { pool: "Goodcase", candidate: false, calibration: true },
} as const;

/** 以人工结论为基准，判断机评是否判断正确。 */
export function machineRelation(machine: EvalConclusion, human: EvalConclusion): MachineRelation {
  if (machine === "通过") return human === "通过" ? "正确放行" : "漏判";
  return human === "不通过" ? "正确识别" : "误判";
}

export function recordRelation(record: EvalRecord): MachineRelation | undefined {
  if (record.reviewStatus !== "已复核" || !record.humanConclusion) return undefined;
  return machineRelation(record.machineConclusion, record.humanConclusion);
}

/** 提交前已看过机评的会话只能按快速模式标注。 */
export function pendingMode(record: EvalRecord, queueMode: AnnotationMode): AnnotationMode {
  return record.machineRevealed ? "快速模式" : queueMode;
}

/** 当前独立标注入口不接受已完成或已提前看过机评的记录，避免污染校准数据。 */
export function canAnnotateIndependently(record: EvalRecord): boolean {
  return record.reviewStatus !== "已复核" && !record.machineRevealed;
}

export function recordStandardAnswer(record: EvalRecord) {
  return (record.standardAnswer ?? record.expectedBehavior ?? "").trim();
}

export function answerScoreDifference(record: EvalRecord, dimension: keyof FiveDimScores): number | undefined {
  const machine = record.machineScores[dimension];
  const human = record.humanScores?.[dimension];
  if (!Number.isFinite(machine) || human === undefined || !Number.isFinite(human)) return undefined;
  return machine - human * (5 / (record.humanScoreScale ?? 5));
}

export function datasetPlacement(record: EvalRecord) {
  const relation = recordRelation(record);
  if (!relation) return undefined;
  const placement = PLACEMENT_BY_RELATION[relation];
  const calibration = placement.calibration || DIMENSION_META.some(({ key }) => {
    const difference = answerScoreDifference(record, key);
    return difference !== undefined && Math.abs(difference) >= CALIBRATION_SCORE_GAP;
  });
  const regression = placement.candidate ? (recordStandardAnswer(record) ? "已入回归集" : "待补充") : undefined;
  return { relation, ...placement, calibration, regression };
}

export function regressionWorkflow(record: EvalRecord): { canVerify: boolean; status: RegressionStatus } | undefined {
  const placement = datasetPlacement(record);
  if (!placement?.candidate) return undefined;
  if (placement.regression !== "已入回归集") return { canVerify: false, status: "待补充标准答案" };
  const status = record.regressionResult === "通过" ? "验证通过"
    : record.regressionResult === "不通过" ? "验证未通过" : "待离线验证";
  return { canVerify: true, status };
}

export function regressionStandardAnswerPatch(record: EvalRecord, answer: string): Partial<EvalRecord> | undefined {
  const standardAnswer = answer.trim();
  if (!standardAnswer || standardAnswer === recordStandardAnswer(record) || !datasetPlacement(record)?.candidate) return undefined;
  return { standardAnswer, regressionResult: undefined, regressionEvidence: undefined };
}

export function regressionVerificationPatch(record: EvalRecord, result: EvalConclusion, evidence: string): Partial<EvalRecord> | undefined {
  const regressionEvidence = evidence.trim();
  if (!regressionEvidence || !regressionWorkflow(record)?.canVerify) return undefined;
  if (result === record.regressionResult && regressionEvidence === record.regressionEvidence?.trim()) return undefined;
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
