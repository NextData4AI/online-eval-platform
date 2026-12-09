import { useState } from 'react';
import { toast } from 'sonner';
import { useEvalTeam } from './eval-team-provider';
import { useEvalStore } from '@/lib/eval-store';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from './ui/dialog';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from './ui/select';
import type { SampleQuota } from '@/lib/eval-sampling';
export function QueueAssignmentDialog({ ids, quota, onClose, onAssigned }: { ids: string[]; quota?: SampleQuota; onClose: () => void; onAssigned: () => void }) {
  const { team } = useEvalTeam();
  const { assignRecords, sampleRecords } = useEvalStore();
  const [operator, setOperator] = useState('');
  const [saving, setSaving] = useState(false);
  async function confirm() {
    if (!operator || saving) return;
    setSaving(true);
    try { const result = quota ? await sampleRecords(operator, quota) : await assignRecords(operator, ids); toast.success(`已分配 ${result.count} 条到该产品运营的人工标注队列`); onAssigned(); onClose(); }
    catch (error) { toast.error(error instanceof Error ? error.message : '分配失败'); }
    finally { setSaving(false); }
  }
  return <Dialog open onOpenChange={open => { if (!open && !saving) onClose(); }}><DialogContent className="sm:max-w-md"><DialogHeader><DialogTitle>分配人工标注队列</DialogTitle><DialogDescription>已抽样 {ids.length} 条会话</DialogDescription></DialogHeader>
    <Select value={operator} onValueChange={setOperator}><SelectTrigger aria-label="指定产品运营"><SelectValue placeholder="选择产品运营" /></SelectTrigger><SelectContent>{team?.operators.map(member => <SelectItem key={member.id} value={member.id}>{member.display_name} · {member.email}</SelectItem>)}</SelectContent></Select>
    {!team?.operators.length && <p className="text-sm text-muted-foreground">暂无产品运营成员，请让成员先注册登录。</p>}
    <DialogFooter><Button variant="outline" disabled={saving} onClick={onClose}>取消</Button><Button disabled={!operator || saving} onClick={() => void confirm()}>{saving ? '分配中…' : '确认分配'}</Button></DialogFooter></DialogContent></Dialog>;
}
