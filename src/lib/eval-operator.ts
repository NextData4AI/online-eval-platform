import type { EvalRecord } from "./eval-types";
import { isQueued } from "./eval-sampling";

// Actors for the local, unauthenticated demo.
export const CURRENT_OPERATOR = { id: "admin", displayName: "xiaorui", role: "admin" } as const;
export const DEMO_REVIEWERS = [
  { id: "operator-1", displayName: "标注人员 1", role: "user" },
  { id: "operator-2", displayName: "标注人员 2", role: "user" },
] as const;
export const DEMO_OPERATORS = [CURRENT_OPERATOR, ...DEMO_REVIEWERS] as const;
export type DemoOperator = (typeof DEMO_OPERATORS)[number];

export function currentReviewerPatch(operator: DemoOperator = CURRENT_OPERATOR) {
  return { reviewedByName: operator.displayName, reviewedByOperatorId: operator.id };
}

export function canSeeEvaluation(record: EvalRecord, operator: DemoOperator) {
  if (operator.role === "admin") return true;
  if (record.reviewStatus === "已复核") return (record.reviewedByOperatorId ?? record.assignedOperatorId) === operator.id;
  return isQueued(record) && record.assignedOperatorId === operator.id;
}

export function ownsAnnotation(record: EvalRecord, operator: DemoOperator) {
  if (operator.role === "user") return isQueued(record) && record.assignedOperatorId === operator.id;
  return !record.assignedOperatorId || record.assignedOperatorId === operator.id;
}

export function assigneeName(operatorId: string | undefined) {
  return DEMO_OPERATORS.find((operator) => operator.id === operatorId)?.displayName
    ?? (operatorId ? "历史分配" : "未分配");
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

export function queueAnnotatorName(record: Pick<EvalRecord, "reviewStatus" | "reviewedByName" | "reviewedByOperatorId" | "assignedOperatorId">) {
  if (record.reviewStatus !== "已复核") return assigneeName(record.assignedOperatorId);
  const operatorId = record.reviewedByOperatorId ?? record.assignedOperatorId;
  return record.reviewedByName?.trim()
    || DEMO_OPERATORS.find((operator) => operator.id === operatorId)?.displayName
    || (operatorId ? "历史标注" : "未记录标注人");
}
