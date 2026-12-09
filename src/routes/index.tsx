import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ListPlus, Search } from "lucide-react";
import { toast } from "sonner";
import { QueueAssignmentDialog } from "@/components/queue-assignment-dialog";
import { useEvalTeam } from "@/components/eval-team-provider";
import type { SampleQuota } from "@/lib/eval-sampling";
import { Checkbox } from "@/components/ui/checkbox";
import { AutoSampleDialog } from "@/components/auto-sample-dialog";
import { annotationStatus, canSelectForQueue, isQueued, samplingLabels } from "@/lib/eval-sampling";
import { SessionDetailDialog } from "@/components/session-detail-dialog";
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useEvalStore } from "@/lib/eval-store";
import { filterMachineOverview, mean, overviewStats } from "@/lib/eval-overview";
import { calibrationStats } from "@/lib/eval-dataset";

export const Route = createFileRoute("/")({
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
  const { records, importRecords } = useEvalStore();
  const { team } = useEvalTeam();
  const [assignment, setAssignment] = useState<{ ids: string[]; quota?: SampleQuota } | null>(null);
  const [localAvailable, setLocalAvailable] = useState(false);
  useEffect(() => { try { setLocalAvailable((JSON.parse(window.localStorage.getItem("maimai_eval_records_v2") ?? "[]") as unknown[]).length > 0); } catch { setLocalAvailable(false); } }, []);
  const [queueFilter, setQueueFilter] = useState("全部");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [detailId, setDetailId] = useState<string | null>(null);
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
  const dates = records.map((record) => record.date).filter(Boolean).sort();
  const visible = filterMachineOverview(records, query, scenario, conclusion).filter((record) => queueFilter === "全部" || annotationStatus(record) === queueFilter);
  const pageCount = Math.max(1, Math.ceil(visible.length / 50));
  const currentPage = Math.min(page, pageCount);
  const rows = visible.slice((currentPage - 1) * 50, currentPage * 50);
  const queued = records.filter(isQueued);
  const chosen = records.filter((record) => selected.has(record.id) && canSelectForQueue(record));
  const toAdd = chosen;
  const pageSelectable = rows.filter(canSelectForQueue);
  const pageChecked = pageSelectable.length > 0 && pageSelectable.every((record) => selected.has(record.id));
  function toggle(id: string, on: boolean) {
    const record = records.find((item) => item.id === id);
    if (!record || !canSelectForQueue(record)) return;
    const next = new Set(selected);
    if (on) next.add(id); else next.delete(id);
    setSelected(next);
  }
  function togglePage(on: boolean) {
    const next = new Set(selected);
    for (const record of pageSelectable) { if (on) next.add(record.id); else next.delete(record.id); }
    setSelected(next);
  }
  function addSelected() { if (team?.role === "admin") setAssignment({ ids: toAdd.map(record => record.id) }); }
  async function migrateLocal() {
    try { const local = JSON.parse(window.localStorage.getItem("maimai_eval_records_v2") ?? "[]"); await importRecords(local); setLocalAvailable(false); toast.success("原有本地会话已保存到云端，本地备份保留"); }
    catch { toast.error("原有数据保存失败，请重试"); }
  }
  const kpis = [
    { label: "机评数量", value: stats.machineCount, unit: "条", detail: "全量机评会话", tone: "text-foreground" },
    { label: "人工通过率", value: reviewed.length ? Math.round(humanPassed / reviewed.length * 1000) / 10 : undefined, unit: "%", detail: `通过 ${humanPassed} / 不通过 ${reviewed.length - humanPassed}`, tone: "text-info" },
    { label: "人工均分", value: mean(reviewed.map((record) => record.humanTotal)), unit: "分", detail: "满分 100 · 已标注", tone: "text-foreground" },
    { label: "机评通过率", value: records.length ? Math.round(machinePassed / records.length * 1000) / 10 : undefined, unit: "%", detail: `通过 ${machinePassed} / 共 ${records.length} 条`, tone: "text-foreground" },
    { label: "机评均分", value: mean(records.map((record) => record.machineTotal)), unit: "分", detail: "满分 100 · 全部会话", tone: "text-foreground" },
    { label: "评测器准确率", value: calibration.accuracy, unit: "%", detail: `独立模式 ${calibration.total} 条 · 全部一致率 ${reviewed.length ? Math.round(consistent / reviewed.length * 1000) / 10 : "—"}%`, tone: "text-success" },
  ];

  return <div className="mx-auto max-w-[1440px] space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="mb-1 font-mono text-[10px] text-muted-foreground">MAIMAI · ONLINE EVALUATION</p><h2 className="text-2xl font-semibold">线上问题评测运营总览</h2><p className="mt-1 text-xs text-muted-foreground">{records.length ? `对话日期 ${dates[0]} — ${dates.at(-1)} · 共 ${records.length} 条会话` : '暂无评测数据'}</p></div>
    </div>
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
      {kpis.map((kpi) => <div key={kpi.label} className="min-w-0 rounded-lg border border-border bg-card p-3.5"><p className="text-xs text-muted-foreground">{kpi.label}</p><p className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${kpi.tone}`}>{format(kpi.value)}<span className="ml-1 text-xs font-normal text-foreground">{kpi.unit}</span></p><p className="mt-2 text-[11px] text-muted-foreground">{kpi.detail}</p></div>)}
    </div>
    <div className="grid gap-x-6 gap-y-5 lg:grid-cols-2"><ScenarioTable title="各场景机评结果" stats={stats.machineStats} /><ScenarioTable title="各场景人工评结果" stats={stats.scenarioStats} /><DimensionChart title="回答质量五维机评均分" data={stats.machineDimensions} machine /><DimensionChart title="回答质量五维人工评分" data={stats.answerDimensions} /></div>
    <section className="border-b border-border pb-5" aria-label="机评与人工结论对照">
      <h3 className="mb-3 text-sm font-semibold">机评与人工结论对照</h3>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <p>以人工结论为基准</p>
            <span className="font-mono">已标注 {stats.comparisonTotal} 条</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {stats.comparisons.map((group) => <div key={group.name} className="min-w-0 rounded-md bg-muted/60 p-3">
              <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><span className="font-medium text-foreground">{group.relation}</span>{group.name}</p>
              <p className={`mt-2 font-mono text-2xl font-semibold ${group.tone}`}>{group.count}<span className="ml-2 text-xs font-normal text-muted-foreground">{format(group.percent, "%")}</span></p>
            </div>)}
          </div>
    </section>
    <section className="min-w-0" aria-label="全量机评明细">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">全量机评明细</h3>{localAvailable && <Button size="sm" variant="outline" onClick={() => void migrateLocal()}>接入原有本地会话</Button>}
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <div className="relative min-w-0 flex-1 sm:w-64"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><Input aria-label="搜索问题" placeholder="搜索问题" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} className="pl-8" /></div>
          <Select value={scenario} onValueChange={(value) => { setScenario(value); setPage(1); }}><SelectTrigger className="w-36" aria-label="场景筛选"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="全部">全部场景</SelectItem>{stats.scenarios.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}</SelectContent></Select>
          <Select value={conclusion} onValueChange={(value) => { setConclusion(value); setPage(1); }}><SelectTrigger className="w-32" aria-label="机评结论筛选"><SelectValue>{conclusion === "全部" ? "机评结论" : conclusion}</SelectValue></SelectTrigger><SelectContent><SelectItem value="全部">全部结论</SelectItem><SelectItem value="通过">通过</SelectItem><SelectItem value="不通过">不通过</SelectItem></SelectContent></Select>
          <Select value={queueFilter} onValueChange={(value) => { setQueueFilter(value); setPage(1); }}><SelectTrigger className="w-32" aria-label="标注状态筛选"><SelectValue>{queueFilter === "全部" ? "队列状态" : queueFilter}</SelectValue></SelectTrigger><SelectContent><SelectItem value="全部">全部状态</SelectItem><SelectItem value="已标注">已标注</SelectItem><SelectItem value="待标注">待标注</SelectItem><SelectItem value="未标注">未标注</SelectItem></SelectContent></Select>
        </div>
      </div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/60 px-3 py-2">
        <p className="text-xs text-muted-foreground">{chosen.length ? <>已勾选 <span className="font-mono font-semibold text-foreground">{chosen.length}</span> 条</> : "勾选会话后可手动加入标注队列，或用自动抽样按规则批量选取。"}<span className="ml-2">队列中 {queued.length} 条 · 未入队 {records.length - queued.length} 条</span></p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={!toAdd.length} onClick={addSelected}><ListPlus className="mr-1.5 h-3.5 w-3.5" />添加到标注队列{toAdd.length ? `（${toAdd.length}）` : ""}</Button>
          <AutoSampleDialog records={records} onConfirm={(picks, quota) => setAssignment({ ids: picks.map(pick => pick.id), quota })} />
        </div>
      </div>
      <Table className="min-w-[1360px] table-fixed text-xs">
        <TableHeader><TableRow>
          <TableHead className="w-10"><Checkbox aria-label="勾选本页全部可选会话" checked={pageChecked} disabled={!pageSelectable.length} onCheckedChange={(value) => togglePage(value === true)} /></TableHead><TableHead className="w-24">日期</TableHead><TableHead className="w-24">场景</TableHead><TableHead className="w-72">问题（中文 / 原文）</TableHead>
          <TableHead className="w-20 text-center">机器评分</TableHead><TableHead className="w-24">机评结论</TableHead><TableHead className="w-56">机评理由</TableHead><TableHead className="w-32">标注队列</TableHead><TableHead className="w-44">标签</TableHead><TableHead className="w-28">操作</TableHead>
        </TableRow></TableHeader>
        <TableBody>
          {rows.map((record, index) => <TableRow key={record.id} data-state={selected.has(record.id) ? "selected" : undefined}>
            <TableCell><Checkbox aria-label={`勾选第 ${(currentPage - 1) * 50 + index + 1} 行会话`} checked={canSelectForQueue(record) && selected.has(record.id)} disabled={!canSelectForQueue(record)} onCheckedChange={(value) => toggle(record.id, value === true)} /></TableCell>
            <TableCell className="whitespace-nowrap font-mono text-muted-foreground">{record.date}</TableCell><TableCell>{record.scenario}</TableCell>
            <TableCell><span className="line-clamp-2 break-words font-medium" title={record.translatedQuestion || record.question}>{record.translatedQuestion || record.question}</span>{record.translatedQuestion && <span className="mt-1 line-clamp-1 text-[10px] text-muted-foreground">{record.question}</span>}</TableCell>
            <TableCell className="text-center font-mono font-medium">{record.machineTotal}</TableCell>
            <TableCell><Badge variant="secondary" className={`whitespace-nowrap rounded-sm px-1.5 py-0 text-[10px] ${record.machineConclusion === "通过" ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"}`}>{record.machineConclusion}</Badge></TableCell>
            <TableCell><span className="line-clamp-2 break-words text-muted-foreground" title={record.machineFailReason}>{record.machineConclusion === "不通过" ? record.machineFailReason || "—" : "—"}</span></TableCell>
            <TableCell><Badge variant="outline" className={`min-w-14 justify-center whitespace-nowrap rounded-sm border-transparent px-1.5 py-0 text-[10px] ${annotationStatus(record) === "已标注" ? "bg-success/10 text-success" : annotationStatus(record) === "待标注" ? "bg-info/10 text-info" : "bg-muted text-muted-foreground"}`}>{annotationStatus(record)}</Badge></TableCell>
            <TableCell><div className="flex flex-wrap gap-1">{samplingLabels(record).length ? samplingLabels(record).map((label) => <Badge key={label} variant="outline" className="rounded-sm px-1.5 py-0 text-[10px]">{label}</Badge>) : <span className="text-muted-foreground">—</span>}</div></TableCell>
            <TableCell><Button variant="ghost" size="sm" className="h-8 px-2 text-xs" aria-label={`查看第 ${(currentPage - 1) * 50 + index + 1} 行机评详情`} onClick={() => setDetailId(record.id)}>查看机评详情</Button></TableCell>
          </TableRow>)}
          {!rows.length && <TableRow><TableCell colSpan={10} className="h-32 text-center text-muted-foreground">{records.length ? "没有匹配的机评记录" : "暂无机评记录"}</TableCell></TableRow>}
        </TableBody>
      </Table>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2"><span className="text-xs text-muted-foreground">机器评分为百分制 · 每页 50 条</span><div className="flex items-center gap-3"><Button variant="outline" size="sm" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>上一页</Button><span className="font-mono text-xs">{currentPage} / {pageCount}</span><Button variant="outline" size="sm" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)}>下一页</Button></div></div>
    </section>
    {assignment && <QueueAssignmentDialog {...assignment} onClose={() => setAssignment(null)} onAssigned={() => setSelected(new Set())} />}
    <SessionDetailDialog machineOnly record={records.find((record) => record.id === detailId) ?? null} onOpenChange={(open) => { if (!open) setDetailId(null); }} />
  </div>;
}
