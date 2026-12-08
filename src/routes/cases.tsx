import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Download, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SessionDetailDialog } from "@/components/session-detail-dialog";
import { downloadReviewWorkbook } from "@/lib/eval-export";
import { filterOverview } from "@/lib/eval-overview";
import { calibrationStats, datasetPlacement, inDataset, type DatasetView } from "@/lib/eval-dataset";
import { ModeBadge, RelationBadge } from "@/components/annotation-badges";
import { useEvalStore } from "@/lib/eval-store";

export const Route = createFileRoute("/cases")({
  head: () => ({
    meta: [
      { title: "评测数据集 | Maimai 评测运营平台" },
      { name: "description", content: "按人工结论与标注模式自动沉淀 Goodcase、Badcase、回归测试候选集和评测器校准集。" },
      { property: "og:title", content: "评测数据集 | Maimai 评测运营平台" },
      { property: "og:description", content: "按人工结论与标注模式自动沉淀 Goodcase、Badcase、回归测试候选集和评测器校准集。" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: EvaluationDatasetPage,
});

function formatScore(value: number | undefined) {
  return value === undefined ? "—" : value;
}

const VIEWS: Array<{ key: DatasetView; label: string; hint: string }> = [
  { key: "全部", label: "全部会话", hint: "含未标注" },
  { key: "Goodcase", label: "Goodcase 库", hint: "人工结论通过" },
  { key: "Badcase", label: "Badcase 库", hint: "人工结论不通过" },
  { key: "回归", label: "回归测试候选集", hint: "用于优化 AI 助手" },
  { key: "校准", label: "评测器校准集", hint: "仅独立模式标注" },
];

function EvaluationDatasetPage() {
  const { records } = useEvalStore();
  const [query, setQuery] = useState("");
  const [scenario, setScenario] = useState("全部");
  const [status, setStatus] = useState("全部");
  const [view, setView] = useState<DatasetView>("全部");
  const [relation, setRelation] = useState("全部");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const scenarios = Array.from(new Set(records.map((record) => record.scenario)));
  const visible = filterOverview(records, query, scenario, status).filter((record) => inDataset(record, view) && (relation === "全部" || datasetPlacement(record)?.relation === relation));
  const calibration = calibrationStats(records);
  const regressionReady = records.filter((record) => datasetPlacement(record)?.regression === "已入回归集").length;
  const reviewed = records.filter((record) => record.reviewStatus === "已复核").length;
  const selectedRecord = records.find((record) => record.id === selectedId) ?? null;

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="mb-1 font-mono text-[10px] text-muted-foreground">EVALUATION DATASET</p>
          <h2 className="text-2xl font-semibold">评测数据集</h2>
          <p className="mt-1 text-xs text-muted-foreground">标注完成后自动归类：人工结论决定好坏案例，独立模式的标注进入评测器校准集</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => downloadReviewWorkbook(visible)} disabled={!visible.length}>
          <Download className="mr-1.5 h-3.5 w-3.5" />导出数据集
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5" role="group" aria-label="数据集分类">
        {VIEWS.map((item) => {
          const count = records.filter((record) => inDataset(record, item.key)).length;
          return (
            <button key={item.key} type="button" aria-pressed={view === item.key} onClick={() => setView(item.key)}
              className={`min-w-0 rounded-lg border p-4 text-left transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring ${view === item.key ? "border-primary bg-accent" : "border-border bg-card hover:bg-muted/50"}`}>
              <p className="truncate text-xs font-medium">{item.label}</p>
              <p className="mt-2 font-mono text-2xl font-semibold">{count}<span className="ml-1 text-xs font-normal">条</span></p>
              <p className="mt-1 truncate text-[11px] text-muted-foreground">{item.key === "全部" ? `已标注 ${reviewed} · 待标注 ${records.length - reviewed}` : item.key === "回归" ? `已入回归 Dataset ${regressionReady} 条` : item.hint}</p>
            </button>
          );
        })}
      </div>

      {view === "校准" && (
        <section className="rounded-lg border border-border bg-card p-4" aria-label="评测器准确性">
          <h3 className="text-sm font-semibold">评测器准确性<span className="ml-2 text-xs font-normal text-muted-foreground">仅统计独立模式标注，共 {calibration.total} 条</span></h3>
          <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
            {[
              { label: "准确率", value: calibration.accuracy === undefined ? "—" : `${calibration.accuracy}%` },
              { label: "问题识别精确率", value: calibration.precision === undefined ? "—" : `${calibration.precision}%` },
              { label: "问题识别召回率", value: calibration.recall === undefined ? "—" : `${calibration.recall}%` },
              { label: "正确放行", value: calibration.counts.正确放行 },
              { label: "正确识别", value: calibration.counts.正确识别 },
              { label: "漏判", value: calibration.counts.漏判 },
              { label: "误判", value: calibration.counts.误判 },
            ].map((item) => <div key={item.label} className="rounded-md bg-muted/60 p-3"><p className="text-[11px] text-muted-foreground">{item.label}</p><p className="mt-1 font-mono text-lg font-semibold">{item.value}</p></div>)}
          </div>
          <p className="mt-3 text-[11px] text-muted-foreground">快速模式已标注 {calibration.fastTotal} 条，人机一致率 {calibration.fastAgreement === undefined ? "—" : `${calibration.fastAgreement}%`}（仅作参考，不计入正式统计）</p>
        </section>
      )}

      <section className="min-w-0" aria-label="评测数据集明细">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold">数据明细</h3>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <div className="relative min-w-0 flex-1 sm:w-64"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><Input aria-label="搜索数据集问题" placeholder="搜索问题" value={query} onChange={(event) => setQuery(event.target.value)} className="pl-8" /></div>
            <Select value={scenario} onValueChange={setScenario}><SelectTrigger className="w-36" aria-label="数据集场景筛选"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="全部">全部场景</SelectItem>{scenarios.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}</SelectContent></Select>
            <Select value={status} onValueChange={setStatus}><SelectTrigger className="w-32" aria-label="数据集标注状态"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="全部">全部状态</SelectItem><SelectItem value="待复核">待标注</SelectItem><SelectItem value="已复核">已标注</SelectItem></SelectContent></Select>
            <Select value={relation} onValueChange={setRelation}><SelectTrigger className="w-32" aria-label="人机关系筛选"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="全部">全部人机关系</SelectItem>{["正确放行", "正确识别", "漏判", "误判"].map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}</SelectContent></Select>
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <Table className="min-w-[1100px] table-fixed text-xs">
            <TableHeader><TableRow><TableHead className="w-28">日期</TableHead><TableHead className="w-24">场景</TableHead><TableHead>问题（中文 / 原文）</TableHead><TableHead className="w-24 text-center">机器评分</TableHead><TableHead className="w-24">机评结论</TableHead><TableHead className="w-24 text-center">人工评分</TableHead><TableHead className="w-24">标注结论</TableHead><TableHead className="w-20">标注模式</TableHead><TableHead className="w-24">人机关系</TableHead><TableHead className="w-28">{view === "回归" ? "回归状态" : "标注状态"}</TableHead></TableRow></TableHeader>
            <TableBody>
              {visible.map((record) => {
                const isReviewed = record.reviewStatus === "已复核";
                const placement = datasetPlacement(record);
                return <TableRow key={record.id} className="cursor-pointer focus-within:bg-muted/50" onClick={() => setSelectedId(record.id)}>
                  <TableCell className="whitespace-nowrap font-mono text-muted-foreground">{record.date}</TableCell>
                  <TableCell>{record.scenario}</TableCell>
                  <TableCell><button type="button" className="block w-full rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`查看数据集会话 ${record.date} ${record.seq} 详情`} onClick={() => setSelectedId(record.id)}><span className="line-clamp-2 break-words font-medium">{record.translatedQuestion || record.question}</span>{record.translatedQuestion && <span className="mt-1 line-clamp-1 text-[10px] text-muted-foreground">{record.question}</span>}</button></TableCell>
                  <TableCell className="text-center font-mono">{record.machineTotal}</TableCell>
                  <TableCell><Badge variant="secondary" className={record.machineConclusion === "通过" ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"}>{record.machineConclusion}</Badge></TableCell>
                  <TableCell className="text-center font-mono">{isReviewed ? formatScore(record.humanTotal) : "—"}</TableCell>
                  <TableCell><Badge variant="secondary" className={!isReviewed ? "text-muted-foreground" : record.humanConclusion === "通过" ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"}>{isReviewed ? record.humanConclusion ?? "未填写" : "—"}</Badge></TableCell>
                  <TableCell>{isReviewed ? <ModeBadge mode={record.annotationMode} /> : <span className="text-muted-foreground">—</span>}</TableCell>
                  <TableCell><RelationBadge relation={placement?.relation} /></TableCell>
                  <TableCell>{view === "回归" ? <Badge variant={placement?.regression === "已入回归集" ? "default" : "secondary"}>{placement?.regression === "已入回归集" ? "已入回归集" : "待补充"}</Badge> : <Badge variant={isReviewed ? "default" : "secondary"}>{isReviewed ? "已标注" : "待标注"}</Badge>}</TableCell>
                </TableRow>;
              })}
              {!visible.length && <TableRow><TableCell colSpan={10} className="h-40 text-center text-muted-foreground">{!records.length ? "暂无评测数据，请先上传评测表" : view === "全部" ? "没有匹配的数据" : "这个数据集还没有会话，完成标注后会自动归入"}</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">点击任一会话查看完整对话、逐维评分，并可补充回归预期行为和通过标准 · 当前显示 {visible.length} 条</p>
      </section>

      <SessionDetailDialog record={selectedRecord} onOpenChange={(open) => { if (!open) setSelectedId(null); }} />
    </div>
  );
}
