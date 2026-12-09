import type { EvalRecord, QueueSource } from "./eval-types";
import { isQueued } from "./eval-sampling";
import type { DemoRole } from "./demo-roles";

export const DEMO_OPERATORS = [{ id: "operator-1", name: "运营1" }, { id: "operator-2", name: "运营2" }];
export const QUEUE_RECIPIENTS = [{ id: "admin", name: "运营 admin" }, ...DEMO_OPERATORS];
export interface AssignmentPick { id: string; source: QueueSource; signals: string[] }
export function assignmentPatches(records: EvalRecord[], picks: AssignmentPick[], operatorId: string) {
  if (!QUEUE_RECIPIENTS.some((operator) => operator.id === operatorId)) throw new Error("请选择运营");
  const available = new Set(records.filter((record) => !isQueued(record)).map((record) => record.id));
  return new Map<string, Partial<EvalRecord>>(picks.filter((pick) => available.has(pick.id)).map((pick) => [pick.id, {
    inQueue: true, assignedOperatorId: operatorId, queueSource: pick.source, queueSignals: pick.signals,
  }]));
}
export function inOperatorQueue(record: EvalRecord, operatorId: string) {
  return isQueued(record) && record.assignedOperatorId === operatorId;
}

/** Historical completed assignments retain their owner; unowned imports remain admin-only. */
export function operatorDatasetRecords(records: EvalRecord[], role: DemoRole, operatorId: string) {
  if (role === "admin") return records;
  return records.filter((record) => record.reviewStatus === "已复核" &&
    (record.reviewedByOperatorId ?? record.assignedOperatorId) === operatorId);
}