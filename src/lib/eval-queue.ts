import type { EvalRecord, QueueSource } from "./eval-types";
import { isQueued } from "./eval-sampling";

export interface QueuePick { id: string; source: QueueSource; signals: string[] }

/** All entry points add to one shared queue without assigning an identity. */
export function queuePatches(records: EvalRecord[], picks: QueuePick[]) {
  const available = new Set(records.filter((record) => !isQueued(record)).map((record) => record.id));
  return new Map<string, Partial<EvalRecord>>(picks.filter((pick) => available.has(pick.id)).map((pick) => [pick.id, {
    inQueue: true, queueSource: pick.source, queueSignals: pick.signals,
  }]));
}