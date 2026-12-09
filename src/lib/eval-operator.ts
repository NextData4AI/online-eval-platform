import type { EvalRecord } from "./eval-types";

// Presentation identity only; never used for authorization or data scoping.
export const CURRENT_OPERATOR = { displayName: "xiaorui" } as const;

export function currentReviewerPatch() {
  return { reviewedByName: CURRENT_OPERATOR.displayName };
}

export function reviewerName(record: Pick<EvalRecord, "reviewedByName" | "reviewedByOperatorId" | "assignedOperatorId">) {
  return record.reviewedByName?.trim() || (record.reviewedByOperatorId || record.assignedOperatorId ? "历史标注" : "—");
}