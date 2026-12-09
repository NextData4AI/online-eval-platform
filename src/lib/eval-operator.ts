import type { EvalRecord } from "./eval-types";

// Presentation identity only; never used for authorization or data scoping.
export const CURRENT_OPERATOR = { displayName: "xiaorui" } as const;

export function currentReviewerPatch() {
  return { reviewedByName: CURRENT_OPERATOR.displayName };
}

/** User-confirmed correction only for the existing four completed reviews. */
export function backfillConfirmedReviewers<T extends Pick<EvalRecord, "reviewStatus" | "reviewedByName">>(records: T[]): T[] {
  if (records.filter((record) => record.reviewStatus === "已复核").length !== 4) return records;
  return records.map((record) => record.reviewStatus === "已复核"
    ? { ...record, reviewedByName: "xiaorui" }
    : record);
}

export function reviewerName(record: Pick<EvalRecord, "reviewedByName" | "reviewedByOperatorId" | "assignedOperatorId">) {
  return record.reviewedByName?.trim() || (record.reviewedByOperatorId || record.assignedOperatorId ? "历史标注" : "—");
}