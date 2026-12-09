import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { autoSample, restoreSampleQuota } from './eval-sampling';
import { validateDraftScores, validateReview, calcExecutionScore } from './eval-review';
import { datasetSelectionPatch } from './eval-dataset';
import { calcWeightedScore, type EvalRecord, type ReviewDraft } from './eval-types';
import type { Json } from '@/integrations/supabase/types';

const scoreFields = z.object({ intent: z.number().finite(), accuracy: z.number().finite(), clarity: z.number().finite(), followup: z.number().finite(), foxRelevance: z.number().finite() });
const executionValue = z.union([z.number().finite(), z.enum(['不适用', '待核验'])]);
const executionFields = z.object({ planning: executionValue, retrieval: executionValue, tools: executionValue, verification: executionValue, efficiency: executionValue });
const draftFields = z.object({ scores: scoreFields.partial(), scoreScale: z.union([z.literal(4), z.literal(5)]).optional(), executionScores: executionFields.partial().optional(), conclusion: z.enum(['通过', '不通过', '']), failReason: z.string().max(20000), materialSufficient: z.boolean(), missingType: z.enum(['缺硬件资料/APP用户手册', '缺FAQ或SOP', '缺工具/进阶能力']) });
const patchFields = z.object({
  reviewStatus: z.enum(['待复核', '已复核']).optional(), reviewDraft: draftFields.optional(),
  humanScores: scoreFields.optional(), humanScoreScale: z.union([z.literal(4), z.literal(5)]).optional(),
  humanTotal: z.number().finite().optional(), humanConclusion: z.enum(['通过', '不通过']).optional(),
  humanFailReason: z.string().max(20000).optional(), humanExecutionScores: executionFields.partial().optional(),
  humanExecutionTotal: z.number().finite().optional(), annotationMode: z.enum(['独立模式']).optional(),
  materialSufficient: z.boolean().optional(), missingType: draftFields.shape.missingType.optional(),
  datasetSelections: z.array(z.enum(['Goodcase', 'Badcase', '回归', '校准'])).max(4).optional(),
  regressionCandidate: z.boolean().optional(), expectedBehavior: z.string().max(20000).optional(), passCriteria: z.string().max(20000).optional(),
  translatedConversation: z.string().max(200000).optional(), translatedQuestion: z.string().max(200000).optional(), translatedAnswer: z.string().max(200000).optional(), translatedContext: z.string().max(200000).optional(),
}).strict();

export const getEvalTeam = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: roles, error } = await context.supabase.from('user_roles').select('role').eq('user_id', context.userId);
  if (error) throw new Error('角色读取失败');
  const role = roles?.some(row => row.role === 'admin') ? 'admin' as const : roles?.some(row => row.role === 'user') ? 'user' as const : null;
  const { data: profiles } = await context.supabase.from('profiles').select('id,display_name,email');
  const { data: allRoles } = role === 'admin' ? await context.supabase.from('user_roles').select('user_id,role') : { data: [] };
  const operators = (profiles ?? []).filter(row => allRoles?.some(r => r.user_id === row.id && r.role === 'user') && !allRoles?.some(r => r.user_id === row.id && r.role === 'admin'));
  const { data: rows, error: recordsError } = await context.supabase.rpc('eval_member_records');
  if (recordsError) throw new Error('会话读取失败');
  const orderedRecords = ((rows ?? []) as unknown as EvalRecord[]).sort((a, b) => b.date.localeCompare(a.date) || a.seq - b.seq || a.id.localeCompare(b.id));
  return { userId: context.userId, role, profile: profiles?.find(row => row.id === context.userId) ?? null, operators, recordsJson: JSON.stringify(orderedRecords) };
});

export const importEvalRecords = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ records: z.array(z.record(z.string(), z.unknown())).max(10000) }))
  .handler(async ({ data, context }) => {
    const { data: admin } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' });
    if (!admin) throw new Error('仅产品运营 admin 可上传机评数据');
    const rows = data.records.map(record => {
      if (typeof record['id'] !== 'string' || !record['id'] || typeof record['question'] !== 'string') throw new Error('会话格式不正确');
      const { assignedTo: _assigned, revision: _revision, ...payload } = record;
      return { id: record['id'], payload: { ...payload, inQueue: false } as NonNullable<Json> };
    });
    const { error } = await context.supabase.from('eval_records').upsert(rows, { onConflict: 'id', ignoreDuplicates: true });
    if (error) throw new Error('数据保存失败，请重试');
    return { count: rows.length };
  });

export const assignEvalQueue = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ operator: z.uuid(), ids: z.array(z.string().min(1)).max(10000).optional(), quota: z.object({ down: z.number().int().min(0), up: z.number().int().min(0), low: z.number().int().min(0), high: z.number().int().min(0) }).optional() }))
  .handler(async ({ data, context }) => {
    const { data: admin } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' });
    if (!admin) throw new Error('仅产品运营 admin 可以抽样分配');
    const { data: rows, error } = await context.supabase.rpc('eval_member_records');
    if (error) throw new Error('会话读取失败');
    const records = (rows ?? []) as unknown as EvalRecord[];
    const picks = data.quota ? autoSample(records, restoreSampleQuota(data.quota)) : [...new Set(data.ids ?? [])].map(id => ({ id, source: '手动添加', signals: [] }));
    if (!picks.length) throw new Error('没有可分配的会话');
    const { data: count, error: assignError } = await context.supabase.rpc('assign_eval_records', { _ids: picks.map(p => p.id), _operator: data.operator, _sources: Object.fromEntries(picks.map(p => [p.id, { source: p.source, signals: p.signals }])) as Json });
    if (assignError) throw new Error(assignError.message);
    return { count: count ?? 0 };
  });

export const saveEvalRecord = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
 .inputValidator((input: { id: string; revision: number; patch: Record<string, unknown> }) => {
   const parsed = z.object({ id: z.string().min(1), revision: z.number().int().min(0), patch: patchFields }).parse(input);
   return { ...parsed, patch: JSON.parse(JSON.stringify(parsed.patch)) as Record<string, Json> };
 })
 .handler(async ({ data, context }) => {
   const { data: rows, error } = await context.supabase.rpc('eval_member_records');
   if (error) throw new Error('会话读取失败');
   const record = ((rows ?? []) as unknown as EvalRecord[]).find(row => row.id === data.id);
   if (!record) throw new Error('无权修改此会话');
   const patch = data.patch as Partial<EvalRecord>;
   const humanFields = ['reviewStatus', 'reviewDraft', 'humanScores', 'humanScoreScale', 'humanTotal', 'humanConclusion', 'humanFailReason', 'humanExecutionScores', 'humanExecutionTotal', 'annotationMode', 'materialSufficient', 'missingType'];
   const { data: isAdmin } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' });
   if (Object.keys(patch).some(key => humanFields.includes(key))) {
     if (isAdmin || record.assignedTo !== context.userId) throw new Error('人工评分仅由被分配的产品运营填写');
     if (record.reviewStatus === '已复核' || record.machineRevealed) throw new Error('此会话的人工标注已锁定');
     if (!patch.reviewDraft && patch.reviewStatus !== '已复核') throw new Error('请保存完整草稿或提交标注');
   }
   if (patch.reviewDraft) {
     const error = validateDraftScores(patch.reviewDraft);
     if (error) throw new Error(error);
   }
   if (patch.reviewStatus === '已复核') {
     const draft: ReviewDraft = { scores: patch.humanScores ?? {}, scoreScale: patch.humanScoreScale ?? 5, executionScores: patch.humanExecutionScores ?? {}, conclusion: patch.humanConclusion ?? '', failReason: patch.humanFailReason ?? '', materialSufficient: patch.materialSufficient ?? true, missingType: patch.missingType ?? '缺硬件资料/APP用户手册' };
     const error = validateReview(draft);
     if (error) throw new Error(error);
     if (!patch.humanScores) throw new Error('评分不完整');
     patch.humanTotal = calcWeightedScore(patch.humanScores, draft.scoreScale);
     const execution = calcExecutionScore(draft.executionScores ?? {}, draft.scoreScale);
     if (execution !== undefined) patch.humanExecutionTotal = execution;
     patch.annotationMode = '独立模式';
   }
   if (patch.datasetSelections) Object.assign(patch, datasetSelectionPatch(record, patch.datasetSelections));
   const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
   const { error: saveError } = await supabaseAdmin.rpc('patch_eval_record_as_member', { _id: data.id, _patch: patch as Json, _revision: data.revision, _actor: context.userId });
   if (saveError) throw new Error(saveError.message);
   return { ok: true };
 });
