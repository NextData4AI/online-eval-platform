import { DIMENSION_META, type FiveDimScores, type ReviewDraft } from "./eval-types";

export function completeScores(scores: Partial<FiveDimScores>): FiveDimScores | undefined {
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
      return value === undefined || !Number.isFinite(value) || value < 0 || value > 5;
    })
  )
    return undefined;
  return { intent, accuracy, clarity, followup, foxRelevance };
}

export function validateReview(draft: ReviewDraft): string | undefined {
  if (!completeScores(draft.scores)) return "请完整填写五个维度的人工分数（0—5 分）";
  if (!draft.conclusion) return "请选择人工评分结论";
  if (draft.conclusion === "不通过" && !draft.failReason.trim())
    return "结论为「不通过」时，请填写不通过原因";
  return undefined;
}
