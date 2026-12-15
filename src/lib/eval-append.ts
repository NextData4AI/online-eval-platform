import type { EvalRecord } from "./eval-types";

// Only compare the original spreadsheet cells. Local assignments, translations and
// reviews change over time. Source sequence numbers distinguish identical turns.
function sourceKey(record: EvalRecord) {
  const row = record.sourceRow;
  if (!row || !Object.keys(row).length) return record.id;
  return JSON.stringify(
    Object.keys(row)
      .sort()
      .map((key) => [key, row[key]]),
  );
}

export function newImportRows(existing: EvalRecord[], incoming: EvalRecord[]) {
  const seen = new Set(existing.map(sourceKey));
  const ids = new Set(existing.map((record) => record.id));
  const used = new Set(existing.map((record) => record.seq));
  let lastSeq = existing.reduce((max, record) => Math.max(max, record.seq), 0);
  const added: EvalRecord[] = [];
  for (const record of incoming) {
    const key = sourceKey(record);
    if (seen.has(key)) continue;
    seen.add(key);

    // Daily reports may restart at 1. Preserve the source number in sourceRow.
    const seq = used.has(record.seq) ? lastSeq + 1 : record.seq;
    lastSeq = Math.max(lastSeq, seq);
    used.add(seq);
    const id = ids.has(record.id) ? `REC-${crypto.randomUUID()}` : record.id;
    ids.add(id);
    added.push({ ...record, id, seq });
  }
  return added;
}
