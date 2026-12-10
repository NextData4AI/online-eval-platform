import type { EvalRecord, QueueSource } from "./eval-types";
import { isQueued } from "./eval-sampling";

export interface QueuePick { id: string; source: QueueSource; signals: string[] }

export function canAssignAnnotation(record: EvalRecord) {
  return record.reviewStatus !== "已复核" && !record.machineRevealed
    && (!isQueued(record) || !record.assignedOperatorId);
}

export function assignmentPatches(records: EvalRecord[], picks: QueuePick[], operatorId: string) {
  const available = new Map(records.filter(canAssignAnnotation).map((record) => [record.id, record]));
  const patches = new Map<string, Partial<EvalRecord>>();
  for (const pick of picks) {
    const record = available.get(pick.id);
    if (!record || patches.has(pick.id)) continue;
    patches.set(pick.id, {
      inQueue: true,
      assignedOperatorId: operatorId,
      queueSource: isQueued(record) ? record.queueSource ?? pick.source : pick.source,
      queueSignals: isQueued(record) ? record.queueSignals ?? pick.signals : pick.signals,
    });
  }
  return patches;
}
