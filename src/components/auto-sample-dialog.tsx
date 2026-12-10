import { useMemo, useRef, useState } from "react";
import { Shuffle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { QuestionDateRangePicker } from "@/components/question-date-range";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { autoSample, DEFAULT_QUOTA, filterSampleCandidates, prioritySignals, restoreSampleQuota, SAMPLE_QUOTA_VERSION, sampleSummary, type SampleFilters, type SampleQuota } from "@/lib/eval-sampling";
import type { EvalRecord } from "@/lib/eval-types";

const QUOTA_KEY = "maimai_eval_sample_quota";
const DEFAULT_FILTERS: SampleFilters = { scenarios: [], startDate: "", endDate: "" };

const STEPS: Array<{ key: keyof SampleQuota; source: "点踩" | "点赞" | "低分" | "高分"; title: string; hint: string }> = [
  { key: "down", source: "点踩", title: "1. 点踩问题", hint: "用户反馈为点踩的会话。" },
  { key: "up", source: "点赞", title: "2. 点赞问题", hint: "用户反馈为点赞的会话。" },
  { key: "low", source: "低分", title: "3. 低分题", hint: "每类场景仅选机评分数低于60分的会话，按分数从低到高抽取。" },
  { key: "high", source: "高分", title: "4. 高分题", hint: "每类场景仅选机评分数高于80分的会话，按分数从高到低抽取。" },
];

export function AutoSampleDialog({ records, onConfirm }: { records: EvalRecord[]; onConfirm: (picks: ReturnType<typeof autoSample>) => void }) {
  const [open, setOpen] = useState(false);
  const [quota, setQuota] = useState<SampleQuota>(DEFAULT_QUOTA);
  const [filters, setFilters] = useState<SampleFilters>(DEFAULT_FILTERS);
  const confirmed = useRef(false);
  const { scenarios: selectedScenarios } = filters;

  function openChange(next: boolean) {
    if (next) {
      setFilters(DEFAULT_FILTERS);
      try {
        const saved = JSON.parse(window.localStorage.getItem(QUOTA_KEY) ?? "null");
        setQuota(restoreSampleQuota(saved));
      } catch {
        setQuota(DEFAULT_QUOTA);
      }
    }
    setOpen(next);
  }

  function toggleScenario(scenario: EvalRecord["scenario"]) {
    setFilters((current) => ({
      ...current,
      scenarios: current.scenarios.includes(scenario)
        ? current.scenarios.filter((selected) => selected !== scenario)
        : [...current.scenarios, scenario],
    }));
  }

  const scenarios = useMemo(() => [...new Set(records.map((record) => record.scenario))], [records]);
  const available = useMemo(() => filterSampleCandidates(records, filters), [records, filters]);
  const flagged = useMemo(() => available.filter((record) => prioritySignals(record).length > 0).length, [available]);
  const picks = useMemo(() => (open ? autoSample(available, quota) : []), [open, available, quota]);
  const summary = sampleSummary(picks);
  const target = quota.down + quota.up + quota.low + quota.high;

  function confirm() {
    if (!picks.length) return;
    window.localStorage.setItem(QUOTA_KEY, JSON.stringify({ ...quota, version: SAMPLE_QUOTA_VERSION }));
    confirmed.current = true;
    setOpen(false);
    onConfirm(picks);
  }

  return (
    <Dialog open={open} onOpenChange={openChange}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" disabled={!records.length}><Shuffle className="mr-1.5 h-3.5 w-3.5" />自动抽样</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-xl grid-rows-[auto_minmax(0,1fr)_auto] rounded-lg" onCloseAutoFocus={(event) => {
        if (!confirmed.current) return;
        confirmed.current = false;
        event.preventDefault();
      }}>
        <DialogHeader>
          <DialogTitle>自动抽样到标注队列</DialogTitle>
          <DialogDescription aria-live="polite">当前范围有 {available.length} 条未入队会话，其中 {flagged} 条有点赞或点踩。按四步依次抽取，每条会话本轮最多入选一次。</DialogDescription>
        </DialogHeader>
        <div className="-m-1 min-h-0 space-y-3 overflow-y-auto p-1">
          <div className="space-y-3 rounded-md border border-border p-3">
            <fieldset className="min-w-0">
              <legend className="text-xs font-medium">场景（可多选）</legend>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <Button type="button" size="sm" variant={selectedScenarios.length ? "outline" : "default"}
                  className="h-7 px-2" aria-pressed={!selectedScenarios.length}
                  onClick={() => setFilters((current) => ({ ...current, scenarios: [] }))}>全部场景</Button>
                {scenarios.map((scenario) => {
                  const selected = selectedScenarios.includes(scenario);
                  return <Button key={scenario} type="button" size="sm" variant={selected ? "default" : "outline"}
                    className="h-7 px-2" aria-pressed={selected} onClick={() => toggleScenario(scenario)}>{scenario}</Button>;
                })}
              </div>
            </fieldset>
            <QuestionDateRangePicker records={records} range={filters} showLabel
              onChange={(range) => setFilters((current) => ({ ...current, ...range }))} />
          </div>
          {STEPS.map((step) => (
            <div key={step.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md border border-border p-3">
              <div className="min-w-0">
                <Label htmlFor={`quota-${step.key}`} className="text-sm font-medium">{step.title}</Label>
                <p className="mt-1 text-xs text-muted-foreground">{step.hint}</p>
                <p className="mt-1 text-xs">预计抽取 <span className="font-mono font-semibold">{summary[step.source]}</span> 条</p>
              </div>
              <div className="flex items-center gap-1.5">
                <Input id={`quota-${step.key}`} type="number" min={0} step={1} className="h-8 w-20 text-right font-mono" value={quota[step.key]} onChange={(event) => setQuota({ ...quota, [step.key]: Math.max(0, Math.floor(Number(event.target.value) || 0)) })} />
                <span className="text-xs text-muted-foreground">条</span>
              </div>
            </div>
          ))}
        </div>
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground" aria-live="polite">本次名额合计 <span className="font-mono font-semibold text-foreground">{target}</span> 条，实际可抽 <span className="font-mono font-semibold text-foreground">{picks.length}</span> 条{picks.length < target ? "（部分规则候选不足）" : ""}。</p>
          <DialogFooter className="gap-y-2">
            <Button variant="outline" onClick={() => setOpen(false)}>取消</Button>
            <Button onClick={confirm} disabled={!picks.length}>添加到标注队列</Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
