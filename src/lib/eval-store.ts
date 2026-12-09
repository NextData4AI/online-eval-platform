import { useServerFn } from '@tanstack/react-start';
import { useEvalTeam } from '@/components/eval-team-provider';
import { importEvalRecords, saveEvalRecord, assignEvalQueue } from './eval-team.functions';
import type { EvalRecord } from './eval-types';
import type { SampleQuota } from './eval-sampling';

export function useEvalStore() {
  const { team, loading, refresh } = useEvalTeam();
  const importFn = useServerFn(importEvalRecords);
  const saveFn = useServerFn(saveEvalRecord);
  const assignFn = useServerFn(assignEvalQueue);
  const records = team?.records ?? [];
  async function importRecords(newRecords: EvalRecord[]) {
    await importFn({ data: { records: newRecords as unknown as Record<string, unknown>[] } });
    await refresh();
  }
  async function updateRecord(id: string, patch: Partial<EvalRecord>) {
    const record = records.find(row => row.id === id);
    if (!record) throw new Error('会话不存在');
    await saveFn({ data: { id, revision: record.revision ?? 0, patch: patch as Record<string, unknown> } });
    return await refresh();
  }
  async function assignRecords(operator: string, ids: string[]) {
    const result = await assignFn({ data: { operator, ids } }); await refresh(); return result;
  }
  async function sampleRecords(operator: string, quota: SampleQuota) {
    const result = await assignFn({ data: { operator, quota } }); await refresh(); return result;
  }
  return { records, hydrated: !loading, importRecords, updateRecord, assignRecords, sampleRecords };
}
