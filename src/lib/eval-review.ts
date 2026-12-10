import { calcWeightedScore, DIMENSION_META, EXECUTION_META, type EvalConclusion, type EvalRecord, type ExecutionScores, type FiveDimScores, type ReviewDraft } from "./eval-types";

export const HUMAN_PASS_SCORE = 75;

export function humanConclusionFromScore(total: number | undefined): EvalConclusion | undefined {
  if (total === undefined || !Number.isFinite(total)) return undefined;
  return total >= HUMAN_PASS_SCORE ? "通过" : "不通过";
}

export function initializeExecutionScores(saved: Partial<ExecutionScores> = {}): ExecutionScores {
  return {
    planning: saved.planning ?? "不适用",
    retrieval: saved.retrieval ?? "不适用",
    tools: saved.tools ?? "不适用",
    verification: saved.verification ?? "不适用",
    efficiency: saved.efficiency ?? "不适用",
  };
}

export function completeScores(scores: Partial<FiveDimScores>, scale: 4 | 5 = 5): FiveDimScores | undefined {
  const { intent, accuracy, clarity, followup, foxRelevance } = scores;
  if (
    intent === undefined ||
    accuracy === undefined ||
    clarity === undefined ||
    followup === undefined ||
    foxRelevance === undefined
  )
    return undefined;
  if (
    DIMENSION_META.some(({ key }) => {
      const value = scores[key];
      return value === undefined || !Number.isFinite(value) || value < 0 || value > scale;
    })
  )
    return undefined;
  return { intent, accuracy, clarity, followup, foxRelevance };
}

export function applySavedReviewScoreRule(record: EvalRecord): EvalRecord {
  if (record.reviewStatus !== "已复核" || record.humanConclusion !== "通过") return record;
  const scale = record.humanScoreScale ?? 5;
  const scores = record.humanScores && completeScores(record.humanScores, scale);
  const total = record.humanTotal ?? (scores ? calcWeightedScore(scores, scale) : undefined);
  if (humanConclusionFromScore(total) !== "不通过") return record;
  const selections = record.datasetSelections;
  return {
    ...record,
    humanConclusion: "不通过",
    humanFailReason: record.humanFailReason?.trim() ? record.humanFailReason : `人工评分低于 ${HUMAN_PASS_SCORE} 分，按评分规则判定。`,
    ...(selections?.includes("Goodcase") ? {
      datasetSelections: [...new Set(selections.map((choice) => choice === "Goodcase" ? "Badcase" : choice))],
    } : {}),
  };
}

export function validateReview(draft: ReviewDraft): string | undefined {
  const invalid = validateDraftScores(draft);
  if (invalid) return invalid;
  if (!completeScores(draft.scores, draft.scoreScale ?? 5)) return `请完整填写回答质量五个维度的人工分数（0—${draft.scoreScale ?? 5} 分）`;
  if (draft.executionScores && EXECUTION_META.some(({ key }) => draft.executionScores?.[key] === undefined))
    return "请完整填写执行质量五个维度，无法核验时请选择待核验";
  if (draft.executionScores && Object.values(draft.executionScores).includes("待核验"))
    return "执行质量仍有待核验项，请保存草稿，核验后再提交";
  if (!draft.conclusion) return "请选择人工评分结论";
  if (draft.conclusion === "不通过" && !draft.failReason.trim())
    return "结论为「不通过」时，请填写不通过原因";
  return undefined;
}

export function validateDraftScores(draft: ReviewDraft): string | undefined {
  const scale = draft.scoreScale ?? 5;
  if (Object.values(draft.scores).some((value) => !Number.isFinite(value) || value < 0 || value > scale))
    return `回答质量分数须在 0—${scale} 分之间`;
  if (draft.executionScores && Object.values(draft.executionScores).some((value) =>
    value !== "不适用" && value !== "待核验" && (!Number.isFinite(value) || value < 0 || value > scale)))
    return `执行质量分数须在 0—${scale} 分之间`;
  const scores = completeScores(draft.scores, scale);
  const expectedConclusion = scores && humanConclusionFromScore(calcWeightedScore(scores, scale));
  if (expectedConclusion && draft.conclusion && draft.conclusion !== expectedConclusion) {
    return expectedConclusion === "通过"
      ? `人工评分达到 ${HUMAN_PASS_SCORE} 分，结论须为通过`
      : `人工评分低于 ${HUMAN_PASS_SCORE} 分，结论须为不通过`;
  }
  return undefined;
}

export function calcExecutionScore(scores: Partial<ExecutionScores>, scale: 4 | 5 = 5): number | undefined {
  let weight = 0;
  let total = 0;
  for (const dim of EXECUTION_META) {
    const value = scores[dim.key];
    if (value === undefined || value === "待核验") return undefined;
    if (value === "不适用") continue;
    if (!Number.isFinite(value) || value < 0 || value > scale) return undefined;
    weight += dim.weight;
    total += value * dim.weight;
  }
  return weight ? Math.round(total / weight / scale * 1000) / 10 : undefined;
}
