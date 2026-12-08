import { useMemo, useState } from "react";
import { Shuffle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { autoSample, DEFAULT_QUOTA, isQueued, prioritySignals, restoreSampleQuota, sampleSummary, type SampleQuota } from "@/lib/eval-sampling";
import type { EvalRecord } from "@/lib/eval-types";

const QUOTA_KEY = "maimai_eval_sample_quota";

const STEPS: Array<{ key: keyof SampleQuota; source: "点踩" | "点赞" | "低分" | "高分"; title: string; hint: string }> = [
  { key: "down", source: "点踩", title: "1. 点踩问题", hint: "用户反馈为点踩的会话。" },
  { key: "up", source: "点赞", title: "2. 点赞问题", hint: "用户反馈为点赞的会话。" },
  { key: "low", source: "低分", title: "3. 低分题", hint: "每类场景仅选机评分数低于60分的会话，按分数从低到高抽取。" },
  { key: "high", source: "高分", title: "4. 高分题", hint: "每类场景仅选机评分数高于80分的会话，按分数从高到低抽取。" },
];

export function AutoSampleDialog({ records, onConfirm }: { records: EvalRecord[]; onConfirm: (picks: ReturnType<typeof autoSample>) => void }) {
  const [open, setOpen] = useState(false);
  const [quota, setQuota] = useState<SampleQuota>(DEFAULT_QUOTA);

  function openChange(next: boolean) {
    if (next) {
      try {
        const saved = JSON.parse(window.localStorage.getItem(QUOTA_KEY) ?? "null") as (Partial<SampleQuota> & { priority?: number }) | null;
        if (saved) setQuota(restoreSampleQuota(saved));
      } catch {
        setQuota(DEFAULT_QUOTA);
      }
    }
    setOpen(next);
  }

  const available = useMemo(() => records.filter((record) => !isQueued(record)), [records]);
  const flagged = useMemo(() => available.filter((record) => prioritySignals(record).length > 0).length, [available]);
  const picks = useMemo(() => (open ? autoSample(records, quota) : []), [open, records, quota]);
  const summary = sampleSummary(picks);
  const target = quota.down + quota.up + quota.low + quota.high;

  function confirm() {
    window.localStorage.setItem(QUOTA_KEY, JSON.stringify(quota));
    onConfirm(picks);
    toast.success(`已抽样 ${picks.length} 条加入标注队列`);
    setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={openChange}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" disabled={!records.length}><Shuffle className="mr-1.5 h-3.5 w-3.5" />自动抽样</Button>
      </DialogTrigger>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>自动抽样到标注队列</DialogTitle>
          <DialogDescription>从还没进入标注队列的 {available.length} 条会话中，按下面四步依次抽取。其中命中反馈的有 {flagged} 条。</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {STEPS.map((step) => (
            <div key={step.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md border border-border p-3">
              <div className="min-w-0">
                <Label htmlFor={`quota-${step.key}`} className="text-sm font-medium">{step.title}</Label>
                <p className="mt-1 text-xs text-muted-foreground">{step.hint}</p>
                <p className="mt-1 text-xs">本次将抽 <span className="font-mono font-semibold">{summary[step.source]}</span> 条</p>
              </div>
              <div className="flex items-center gap-1.5">
                <Input id={`quota-${step.key}`} type="number" min={0} step={1} className="h-8 w-20 text-right font-mono" value={quota[step.key]} onChange={(event) => setQuota({ ...quota, [step.key]: Math.max(0, Math.floor(Number(event.target.value) || 0)) })} />
                <span className="text-xs text-muted-foreground">条</span>
              </div>
            </div>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">每日名额合计 <span className="font-mono font-semibold text-foreground">{target}</span> 条，本次实际可抽 <span className="font-mono font-semibold text-foreground">{picks.length}</span> 条{picks.length < target ? "（符合抽样条件的会话不足）" : ""}。</p>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>取消</Button>
          <Button onClick={confirm} disabled={!picks.length}>加入标注队列</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
