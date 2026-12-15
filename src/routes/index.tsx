import { useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ListPlus, Search } from "lucide-react";
import { AnnotationStatusFilter, type AnnotationStatusFilterValue } from "@/components/annotation-status-filter";
import { ALL_QUESTION_DATES, QuestionDateRangePicker } from "@/components/question-date-range";
import { Checkbox } from "@/components/ui/checkbox";
import { AutoSampleDialog } from "@/components/auto-sample-dialog";
import { AssignQueueDialog } from "@/components/assign-queue-dialog";
import { UploadReviewButton } from "@/components/upload-review-button";
import { AnnotationStatusBadge, ConclusionBadge, RelationBadge, SamplingBadge } from "@/components/annotation-badges";
import { isQueued, samplingLabels } from "@/lib/eval-sampling";
import { SessionDetailDialog } from "@/components/session-detail-dialog";
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useEvalStore } from "@/lib/eval-store";
import { filterMachineOverview, mean, overviewStats } from "@/lib/eval-overview";
import { calibrationStats } from "@/lib/eval-dataset";
import { canAssignAnnotation, type QueuePick } from "@/lib/eval-queue";
import { MACHINE_RELATIONS, type MachineRelation } from "@/lib/eval-types";

interface OverviewSearch {
  view?: "comparison" | undefined;
  relation?: MachineRelation | undefined;
  session?: string | undefined;
}

const MACHINE_PAGE_SIZE = 25;

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): OverviewSearch => ({
    view: search["view"] === "comparison" ? "comparison" : undefined,
    relation: MACHINE_RELATIONS.find((relation) => relation === search["relation"]),
    session: typeof search["session"] === "string" ? search["session"] : undefined,
  }),
  head: () => ({ meta: [
    { title: "评测运营总览 | Maimai 评测运营平台" },
    { name: "description", content: "查看人工与自动评测通过率、场景评分、回答质量五维均分、人机对照及全量机评明细。" },
    { property: "og:title", content: "评测运营总览 | Maimai 评测运营平台" },
    { property: "og:description", content: "查看人工与自动评测通过率、场景评分、回答质量五维均分、人机对照及全量机评明细。" },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" },
  ] }), component: OverviewPage,
});

function format(value: number | undefined, suffix = "") { return value === undefined ? "—" : `${value}${suffix}`; }

type ScenarioStat = ReturnType<typeof overviewStats>["machineStats"][number] | ReturnType<typeof overviewStats>["scenarioStats"][number];
function ScenarioTable({ title, stats }: { title: string; stats: ScenarioStat[] }) {
  return <section className="min-w-0 border-b border-border pb-4" aria-label={title}>
    <h3 className="mb-3 text-sm font-semibold">{title}</h3>
    <Table className="text-xs"><TableHeader><TableRow>
      {['场景', '已审', '通过', '不通过', '通过率', '均分'].map((name) => <TableHead key={name} className="h-8 whitespace-nowrap text-right first:text-left">{name}</TableHead>)}
    </TableRow></TableHeader><TableBody>
      {stats.map((item) => <TableRow key={item.name}><TableCell className="whitespace-nowrap">{item.name}</TableCell><TableCell className="text-right font-mono">{item.count}</TableCell><TableCell className="text-right font-mono text-success">{item.passed}</TableCell><TableCell className="text-right font-mono text-destructive">{item.failed}</TableCell><TableCell className="text-right font-mono">{format(item.passRate, '%')}</TableCell><TableCell className="text-right font-mono">{format(item.avgScore)}</TableCell></TableRow>)}
      {!stats.length && <TableRow><TableCell colSpan={6} className="h-36 text-center text-muted-foreground">暂无评测数据</TableCell></TableRow>}
    </TableBody></Table>
  </section>;
}

function DimensionChart({ title, data, machine = false }: { title: string; data: Array<{ name: string; score: number | undefined }>; machine?: boolean }) {
  const hasScores = data.some((item) => item.score !== undefined);
  return <section className="min-w-0 border-b border-border pb-4" aria-label={title}>
    <h3 className="text-sm font-semibold">{title}<span className="ml-2 text-xs font-normal text-muted-foreground">（0–5 分）</span></h3>
    <div className="mt-4 h-56">
      {!hasScores ? <div className="flex h-full items-center justify-center text-sm text-muted-foreground">暂无评分数据</div> : <ResponsiveContainer width="100%" height="100%"><BarChart data={data} margin={{ top: 22, right: 8, left: -28, bottom: 16 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
        <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={0} tickFormatter={(name: string) => name === "与FOX平台关联度" ? "FOX关联度" : name === "问题后续逻辑" ? "后续逻辑" : name} axisLine={false} tickLine={false} />
        <YAxis domain={[0, 5]} ticks={[0, 2, 5]} tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
        <Tooltip cursor={{ fill: "var(--muted)" }} contentStyle={{ background: "var(--card)", borderColor: "var(--border)", color: "var(--foreground)", borderRadius: 6 }} formatter={(value: number) => [`${value} / 5`, '平均分']} />
        <Bar dataKey="score" fill={machine ? "var(--chart-3)" : "var(--info)"} radius={[4, 4, 0, 0]} maxBarSize={70}><LabelList dataKey="score" position="top" fill="var(--foreground)" fontSize={11} /></Bar>
      </BarChart></ResponsiveContainer>}
    </div>
  </section>;
}

function OverviewPage() {
  const { records, hydrated, importRecords } = useEvalStore();
  const { view, relation, session } = Route.useSearch();
  const navigate = Route.useNavigate();
  const comparisonSection = useRef<HTMLElement>(null);
  useEffect(() => {
    if ((view === "comparison" || relation) && hydrated) comparisonSection.current?.scrollIntoView();
  }, [view, relation, hydrated]);
  const [dateFilter, setDateFilter] = useState(ALL_QUESTION_DATES);
  const [queueFilter, setQueueFilter] = useState<AnnotationStatusFilterValue>("全部");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [detailId, setDetailId] = useState<string | null>(null);
  const [assignment, setAssignment] = useState<QueuePick[] | null>(null);
  const assignmentToolbar = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [scenario, setScenario] = useState("全部");
  const [conclusion, setConclusion] = useState("全部");
  const [page, setPage] = useState(1);
  const stats = overviewStats(records);
  const reviewed = stats.reviewed;
  const humanPassed = reviewed.filter((record) => record.humanConclusion === "通过").length;
  const machinePassed = records.filter((record) => record.machineConclusion === "通过").length;
  const consistent = reviewed.filter((record) => record.humanConclusion === record.machineConclusion).length;
  const calibration = calibrationStats(records);
  const visible = filterMachineOverview(records, query, scenario, conclusion, {
    status: queueFilter,
    dates: dateFilter,
  });
  const pageCount = Math.max(1, Math.ceil(visible.length / MACHINE_PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageStart = (currentPage - 1) * MACHINE_PAGE_SIZE;
  const rows = visible.slice(pageStart, pageStart + MACHINE_PAGE_SIZE);
  const queued = records.filter(isQueued);
  const chosen = records.filter((record) => selected.has(record.id) && canAssignAnnotation(record));
  const pageSelectable = rows.filter(canAssignAnnotation);
  const pageChecked = pageSelectable.length > 0 && pageSelectable.every((record) => selected.has(record.id));
  function toggle(id: string, on: boolean) {
    const record = records.find((item) => item.id === id);
    if (!record || !canAssignAnnotation(record)) return;
    const next = new Set(selected);
    if (on) next.add(id); else next.delete(id);
    setSelected(next);
  }
  function togglePage(on: boolean) {
    const next = new Set(selected);
    for (const record of pageSelectable) { if (on) next.add(record.id); else next.delete(record.id); }
    setSelected(next);
  }
  const metricGroups = [
    { label: "机评数量与评测器准确率", metrics: [
      { label: "机评数量", value: stats.machineCount, unit: "条", detail: "全量机评会话" },
      { label: "评测器准确率", value: calibration.accuracy, unit: "%", detail: `独立模式 ${calibration.total} 条 · 全部一致率 ${reviewed.length ? Math.round(consistent / reviewed.length * 1000) / 10 : "—"}%` },
    ] },
    { label: "通过率", metrics: [
      { label: "人工通过率", value: reviewed.length ? Math.round(humanPassed / reviewed.length * 1000) / 10 : undefined, unit: "%", detail: `通过 ${humanPassed} / 不通过 ${reviewed.length - humanPassed}` },
      { label: "机评通过率", value: records.length ? Math.round(machinePassed / records.length * 1000) / 10 : undefined, unit: "%", detail: `通过 ${machinePassed} / 共 ${records.length} 条` },
    ] },
    { label: "均分", metrics: [
      { label: "人工均分", value: mean(reviewed.map((record) => record.humanTotal)), unit: "分", detail: "满分 100 · 已标注" },
      { label: "机评均分", value: mean(records.map((record) => record.machineTotal)), unit: "分", detail: "满分 100 · 全部会话" },
    ] },
  ];

  return <div className="mx-auto max-w-[1440px] space-y-6">
    <div className="grid gap-3 lg:grid-cols-3">
      {metricGroups.map((group) => (
        <div key={group.label} role="group" aria-label={group.label} className="grid min-w-0 grid-cols-2 gap-3">
          {group.metrics.map((metric) => (
            <div key={metric.label} className="min-w-0 rounded-lg border border-border bg-card p-3.5">
              <p className="text-xs text-muted-foreground">{metric.label}</p>
              <p className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${metric.unit === "%" ? "text-info" : "text-foreground"}`}>
                {format(metric.value)}<span className="ml-1 text-xs font-normal">{metric.unit}</span>
              </p>
              <p className="mt-2 text-[11px] text-muted-foreground">{metric.detail}</p>
            </div>
          ))}
        </div>
      ))}
    </div>
    <section className="min-w-0" aria-label="全量机评明细">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h3 className="text-sm font-semibold">全量机评明细</h3>
          <UploadReviewButton count={records.length} importRecords={importRecords} onAdded={() => setPage(1)} />
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
          <div className="relative min-w-[min(100%,11rem)] flex-1 sm:w-64"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><Input aria-label="搜索问题" placeholder="搜索问题" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} className="pl-8" /></div>
          <Select value={scenario} onValueChange={(value) => { setScenario(value); setPage(1); }}><SelectTrigger className="w-36" aria-label="场景筛选"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="全部">全部场景</SelectItem>{stats.scenarios.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}</SelectContent></Select>
          <Select value={conclusion} onValueChange={(value) => { setConclusion(value); setPage(1); }}><SelectTrigger className="w-32" aria-label="机评结论筛选"><SelectValue>{conclusion === "全部" ? "机评结论" : conclusion}</SelectValue></SelectTrigger><SelectContent><SelectItem value="全部">全部结论</SelectItem><SelectItem value="通过">通过</SelectItem><SelectItem value="不通过">不通过</SelectItem></SelectContent></Select>
          <AnnotationStatusFilter value={queueFilter} onChange={(value) => { setQueueFilter(value); setPage(1); }} includeUnqueued />
          <QuestionDateRangePicker
            records={records}
            range={dateFilter}
            onChange={(range) => { setDateFilter(range); setPage(1); }}
            size="default"
          />
        </div>
      </div>
      <div ref={assignmentToolbar} tabIndex={-1} className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/60 px-3 py-2">
        <p className="text-xs text-muted-foreground">{chosen.length ? <>已勾选 <span className="font-mono font-semibold text-foreground">{chosen.length}</span> 条</> : "可勾选待分发问答，或从未入队问答中自动抽样。"}<span className="ml-2">队列中 {queued.length} 条 · 未入队 {records.length - queued.length} 条</span></p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={!chosen.length} onClick={() => setAssignment(chosen.map((record) => ({ id: record.id, source: "手动添加", signals: [] })))}><ListPlus className="mr-1.5 h-3.5 w-3.5" />分发标注任务{chosen.length ? `（${chosen.length}）` : ""}</Button>
          <AutoSampleDialog records={records.filter(canAssignAnnotation)} onConfirm={setAssignment} />
        </div>
      </div>
      <Table className="min-w-[1120px] table-fixed text-xs">
        <TableHeader><TableRow>
          <TableHead className="w-10"><Checkbox aria-label="勾选本页全部可选会话" checked={pageChecked} disabled={!pageSelectable.length} onCheckedChange={(value) => togglePage(value === true)} /></TableHead><TableHead className="w-24">日期</TableHead><TableHead className="w-24">场景</TableHead><TableHead className="w-72">当前问题</TableHead>
          <TableHead className="w-20 text-center">机器评分</TableHead><TableHead className="w-24">机评结论</TableHead><TableHead className="w-32">标注状态</TableHead><TableHead className="w-44">标签</TableHead><TableHead className="w-28">操作</TableHead>
        </TableRow></TableHeader>
        <TableBody>
          {rows.map((record, index) => <TableRow key={record.id} className="hover:bg-primary/5 data-[state=selected]:bg-primary/10" data-state={selected.has(record.id) ? "selected" : undefined}>
            <TableCell><Checkbox aria-label={`勾选第 ${pageStart + index + 1} 行会话`} checked={canAssignAnnotation(record) && selected.has(record.id)} disabled={!canAssignAnnotation(record)} onCheckedChange={(value) => toggle(record.id, value === true)} /></TableCell>
            <TableCell className="whitespace-nowrap font-mono text-muted-foreground">{record.date}</TableCell><TableCell>{record.scenario}</TableCell>
            <TableCell><span className="line-clamp-2 break-words font-medium" title={record.translatedQuestion || record.question}>{record.translatedQuestion || record.question}</span>{record.translatedQuestion && <span className="mt-1 line-clamp-1 text-[10px] text-muted-foreground">{record.question}</span>}</TableCell>
            <TableCell className="text-center font-mono font-medium">{record.machineTotal}</TableCell>
            <TableCell><ConclusionBadge conclusion={record.machineConclusion} /></TableCell>
            <TableCell><AnnotationStatusBadge record={record} /></TableCell>
            <TableCell><div className="flex flex-wrap gap-1">{samplingLabels(record).length ? samplingLabels(record).map((label) => <SamplingBadge key={label} label={label} />) : <span className="text-muted-foreground">—</span>}</div></TableCell>
            <TableCell><Button variant="ghost" size="sm" className="h-8 px-2 text-xs" aria-label={`查看第 ${pageStart + index + 1} 行机评详情`} onClick={() => setDetailId(record.id)}>查看机评详情</Button></TableCell>
          </TableRow>)}
          {!rows.length && <TableRow><TableCell colSpan={9} className="h-32 text-center text-muted-foreground">{records.length ? "没有匹配的机评记录" : "暂无机评记录"}</TableCell></TableRow>}
        </TableBody>
      </Table>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2"><span className="text-xs text-muted-foreground">机器评分为百分制 · 每页 {MACHINE_PAGE_SIZE} 条</span><div className="flex items-center gap-3"><Button variant="outline" size="sm" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>上一页</Button><span className="font-mono text-xs">{currentPage} / {pageCount}</span><Button variant="outline" size="sm" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)}>下一页</Button></div></div>
    </section>
    <div className="grid gap-x-6 gap-y-5 lg:grid-cols-2"><ScenarioTable title="各场景机评结果" stats={stats.machineStats} /><ScenarioTable title="各场景人工评结果" stats={stats.scenarioStats} /><DimensionChart title="回答质量五维机评均分" data={stats.machineDimensions} machine /><DimensionChart title="回答质量五维人工评分" data={stats.answerDimensions} /></div>
    <section ref={comparisonSection} className="scroll-mt-16 space-y-3" aria-labelledby="human-machine-relation">
      <h3 id="human-machine-relation" className="text-sm font-semibold">人机关系</h3>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {stats.comparisons.map((group) => (
          <div key={group.relation} className="rounded-md border border-border bg-card px-3 py-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <RelationBadge relation={group.relation} />
              <span className="font-mono">{group.count} 条</span>
            </div>
            <p className="mt-1.5 text-muted-foreground">机评{group.machine} · 人工{group.human}</p>
          </div>
        ))}
      </div>
    </section>
    <SessionDetailDialog record={reviewed.find((record) => record.id === session) ?? null}
      onOpenChange={(open) => { if (!open) void navigate({ search: (previous) => ({ ...previous, session: undefined }), replace: true, resetScroll: false }); }} />
    <SessionDetailDialog machineOnly record={records.find((record) => record.id === detailId) ?? null} onOpenChange={(open) => { if (!open) setDetailId(null); }} />
    {assignment && <AssignQueueDialog picks={assignment} onClose={() => setAssignment(null)}
      onAssigned={() => setSelected(new Set())} returnFocusTo={assignmentToolbar.current} />}
  </div>;
}
