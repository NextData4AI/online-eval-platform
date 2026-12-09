import type { EvalRecord } from "./eval-types";

/** Merge historical human results without replacing existing reviews or machine results. */
export function mergeCompletedImport(existing: EvalRecord[], incoming: EvalRecord[]): EvalRecord[] {
  const next = [...existing];
  for (const record of incoming) {
    const index = next.findIndex((item) => item.id === record.id || (item.seq === record.seq && item.date === record.date && item.question === record.question));
    const saved = next[index];
    if (!saved) {
      next.push({ ...record, inQueue: false });
      continue;
    }
    if (saved.reviewStatus === "已复核") continue;
    const updated: EvalRecord = {
      ...record,
      ...saved,
      reviewStatus: record.reviewStatus,
      machineEvaluationMissing: saved.machineEvaluationMissing ?? false,
      ...(record.humanScores ? { humanScores: record.humanScores } : {}),
      ...(record.humanTotal !== undefined ? { humanTotal: record.humanTotal } : {}),
      ...(record.humanConclusion ? { humanConclusion: record.humanConclusion } : {}),
      ...(record.humanFailReason !== undefined ? { humanFailReason: record.humanFailReason } : {}),
      ...(record.humanScoreScale ? { humanScoreScale: record.humanScoreScale } : {}),
      sourceRow: { ...saved.sourceRow, ...record.sourceRow },
    };
    delete updated.reviewDraft;
    next[index] = updated;
  }
  return next;
}