import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Download, Search } from "lucide-react";
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SessionDetailDialog } from "@/components/session-detail-dialog";
import { useEvalStore } from "@/lib/eval-store";
import { downloadReviewWorkbook } from "@/lib/eval-export";
import { filterOverview, mean, overviewStats } from "@/lib/eval-overview";
import { DIMENSION_META } from "@/lib/eval-types";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    { title: "评测运营总览 | Maimai 线上问题人工评测运营工作台" },
    { name: "description", content: "查看人工与机评通过率、场景评分、回答质量五维均分、人机对照及会话明细。" },
    { property: "og:title", content: "评测运营总览 | Maimai 线上问题人工评测运营工作台" },
    { property: "og:description", content: "查看人工与机评通过率、场景评分、回答质量五维均分、人机对照及会话明细。" },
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
  const { records } = useEvalStore();
  const [query, setQuery] = useState("");
  const [scenario, setScenario] = useState("全部");
  const [status, setStatus] = useState("全部");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedRecord = records.find((record) => record.id === selectedId) ?? null;
  const stats = overviewStats(records);
  const reviewed = stats.reviewed;
  const humanPassed = reviewed.filter((record) => record.humanConclusion === "通过").length;
  const machinePassed = records.filter((record) => record.machineConclusion === "通过").length;
  const consistent = reviewed.filter((record) => record.humanConclusion === record.machineConclusion).length;
  const dates = records.map((record) => record.date).filter(Boolean).sort();
  const visible = filterOverview(records, query, scenario, status);
  const pageCount = Math.max(1, Math.ceil(visible.length / 50));
  const currentPage = Math.min(page, pageCount);
  const rows = visible.slice((currentPage - 1) * 50, currentPage * 50);
  const kpis = [
    { label: "审核会话", value: records.length, unit: "条", detail: `已复核 ${reviewed.length} / 待复核 ${records.length - reviewed.length}`, tone: "text-foreground" },
    { label: "人工通过率", value: reviewed.length ? Math.round(humanPassed / reviewed.length * 1000) / 10 : undefined, unit: "%", detail: `通过 ${humanPassed} / 不通过 ${reviewed.length - humanPassed}`, tone: "text-info" },
    { label: "人工均分", value: mean(reviewed.map((record) => record.humanTotal)), unit: "分", detail: "满分 100 · 已复核", tone: "text-foreground" },
    { label: "机评通过率", value: records.length ? Math.round(machinePassed / records.length * 1000) / 10 : undefined, unit: "%", detail: `通过 ${machinePassed} / 共 ${records.length} 条`, tone: "text-foreground" },
    { label: "机评均分", value: mean(records.map((record) => record.machineTotal)), unit: "分", detail: "满分 100 · 全部会话", tone: "text-foreground" },
    { label: "人机结论一致率", value: reviewed.length ? Math.round(consistent / reviewed.length * 1000) / 10 : undefined, unit: "%", detail: `一致 ${consistent} / 已复核 ${reviewed.length} 条`, tone: "text-success" },
  ];

  return <div className="mx-auto max-w-[1440px] space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="mb-1 font-mono text-[10px] text-muted-foreground">MAIMAI · ONLINE EVALUATION</p><h2 className="text-2xl font-semibold">线上问题评测运营总览</h2><p className="mt-1 text-xs text-muted-foreground">{records.length ? `对话日期 ${dates[0]} — ${dates.at(-1)} · 共 ${records.length} 条会话` : '暂无评测数据'}</p></div>
      <div className="flex gap-2"><Button variant="outline" size="sm" onClick={() => downloadReviewWorkbook(visible)} disabled={!visible.length}><Download className="mr-1.5 h-3.5 w-3.5" />导出表格</Button><Button asChild variant="outline" size="sm"><Link to="/review">人工复核<ArrowRight className="ml-1.5 h-3.5 w-3.5" /></Link></Button></div>
    </div>
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
      {kpis.map((kpi) => <div key={kpi.label} className="min-w-0 rounded-lg border border-border bg-card p-3.5"><p className="text-xs text-muted-foreground">{kpi.label}</p><p className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${kpi.tone}`}>{format(kpi.value)}<span className="ml-1 text-xs font-normal text-foreground">{kpi.unit}</span></p><p className="mt-2 text-[11px] text-muted-foreground">{kpi.detail}</p></div>)}
    </div>
    <div className="grid gap-x-6 gap-y-5 lg:grid-cols-2"><ScenarioTable title="各场景机评结果" stats={stats.machineStats} /><ScenarioTable title="各场景人工评结果" stats={stats.scenarioStats} /><DimensionChart title="回答质量五维机评均分" data={stats.machineDimensions} machine /><DimensionChart title="回答质量五维人工评分" data={stats.answerDimensions} /></div>
    <section className="border-b border-border pb-5" aria-label="机评与人工结论对照"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">机评与人工结论对照</h3><Button asChild variant="ghost" size="sm"><Link to="/divergence">人机分歧处理<ArrowRight className="ml-1.5 h-3.5 w-3.5" /></Link></Button></div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{stats.comparisons.map((group) => <div key={group.name} className="rounded-md bg-muted/60 p-3"><p className="text-xs text-muted-foreground">{group.name}</p><p className={`mt-2 font-mono text-2xl font-semibold ${group.tone}`}>{group.count}<span className="ml-2 text-xs font-normal text-muted-foreground">{reviewed.length ? Math.round(group.count / reviewed.length * 1000) / 10 : 0}%</span></p></div>)}</div></section>
    <section className="min-w-0" aria-label="会话明细">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><h3 className="text-sm font-semibold">会话明细 <span className="font-mono text-xs font-normal text-muted-foreground">{visible.length} / {records.length}</span></h3><div className="flex w-full flex-wrap gap-2 sm:w-auto"><div className="relative min-w-0 flex-1 sm:w-64"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><Input aria-label="搜索会话" placeholder="搜索问题、国家、电站、原因…" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} className="pl-8" /></div><Select value={scenario} onValueChange={(value) => { setScenario(value); setPage(1); }}><SelectTrigger className="w-36" aria-label="场景筛选"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="全部">全部场景</SelectItem>{stats.scenarios.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}</SelectContent></Select><Select value={status} onValueChange={(value) => { setStatus(value); setPage(1); }}><SelectTrigger className="w-32" aria-label="人工状态筛选"><SelectValue /></SelectTrigger><SelectContent>{['全部', '待复核', '已复核', '通过', '不通过'].map((name) => <SelectItem key={name} value={name}>{name === '全部' ? '全部状态' : name}</SelectItem>)}</SelectContent></Select></div></div>
      <Table className="min-w-[980px] table-fixed text-xs"><TableHeader><TableRow><TableHead className="w-10">#</TableHead><TableHead className="w-20">日期</TableHead><TableHead className="w-24">场景</TableHead><TableHead className="w-auto">问题（中文 / 原文）</TableHead>{DIMENSION_META.map((dimension) => <TableHead key={dimension.key} className="w-14 text-center text-[10px]">{dimension.label === '与FOX平台关联度' ? 'FOX关联度' : dimension.label === '问题后续逻辑' ? '后续逻辑' : dimension.label}</TableHead>)}<TableHead className="w-14 text-center">人工</TableHead><TableHead className="w-14 text-center">机评</TableHead><TableHead className="w-24">结论</TableHead></TableRow></TableHeader><TableBody>
        {rows.map((record) => <TableRow key={record.id} className="cursor-pointer focus-within:bg-muted/50" onClick={() => setSelectedId(record.id)}><TableCell className="font-mono text-muted-foreground">{record.seq}</TableCell><TableCell className="font-mono text-muted-foreground">{record.date.slice(5)}</TableCell><TableCell>{record.scenario}</TableCell><TableCell><button type="button" className="block w-full rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`查看会话 ${record.seq} 详情`} onClick={() => setSelectedId(record.id)}><span className="line-clamp-2 break-words font-medium" title={record.translatedQuestion || record.question}>{record.translatedQuestion || record.question}</span>{record.translatedQuestion && <span className="mt-1 line-clamp-1 text-[10px] text-muted-foreground">{record.question}</span>}</button></TableCell>{DIMENSION_META.map((dimension) => <TableCell key={dimension.key} className="text-center font-mono">{record.reviewStatus === '已复核' ? format(record.humanScores?.[dimension.key]) : '—'}</TableCell>)}<TableCell className="text-center font-mono">{record.reviewStatus === '已复核' ? format(record.humanTotal) : '—'}</TableCell><TableCell className="text-center font-mono">{record.machineTotal}</TableCell><TableCell><div className="flex flex-col items-start gap-1"><Badge variant="secondary" className={`whitespace-nowrap rounded-sm px-1.5 py-0 text-[10px] ${record.reviewStatus !== '已复核' ? 'text-muted-foreground' : record.humanConclusion === '通过' ? 'bg-success/10 text-success' : 'bg-destructive/10 text-destructive'}`}>{record.reviewStatus === '已复核' ? `人工${record.humanConclusion ?? '未填写'}` : '待人工复核'}</Badge><Badge variant="secondary" className={`whitespace-nowrap rounded-sm px-1.5 py-0 text-[10px] ${record.machineConclusion === '通过' ? 'bg-success/10 text-success' : 'bg-destructive/10 text-destructive'}`}>机评{record.machineConclusion}</Badge></div></TableCell></TableRow>)}
        {!rows.length && <TableRow><TableCell colSpan={12} className="h-32 text-center text-muted-foreground">{records.length ? '没有匹配的会话' : '暂无会话记录'}</TableCell></TableRow>}
      </TableBody></Table>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2"><span className="text-xs text-muted-foreground">点击任一会话查看详情 · 人工维度保留原分制 · 每页 50 条</span><div className="flex items-center gap-3"><Button variant="outline" size="sm" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>上一页</Button><span className="font-mono text-xs">{currentPage} / {pageCount}</span><Button variant="outline" size="sm" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)}>下一页</Button></div></div>
    </section>
    <SessionDetailDialog record={selectedRecord} onOpenChange={(open) => { if (!open) setSelectedId(null); }} />
  </div>;
}
