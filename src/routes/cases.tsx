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
import { useEvalStore } from "@/lib/eval-store";

export const Route = createFileRoute("/cases")({
  head: () => ({
    meta: [
      { title: "评测数据集 | Maimai 评测运营平台" },
      { name: "description", content: "集中管理上传会话、自动评测结果与人工标注结果，形成可持续复用的评测数据集。" },
      { property: "og:title", content: "评测数据集 | Maimai 评测运营平台" },
      { property: "og:description", content: "集中管理上传会话、自动评测结果与人工标注结果，形成可持续复用的评测数据集。" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: EvaluationDatasetPage,
});

function formatScore(value: number | undefined) {
  return value === undefined ? "—" : value;
}

function EvaluationDatasetPage() {
  const { records } = useEvalStore();
  const [query, setQuery] = useState("");
  const [scenario, setScenario] = useState("全部");
  const [status, setStatus] = useState("全部");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const scenarios = Array.from(new Set(records.map((record) => record.scenario)));
  const visible = filterOverview(records, query, scenario, status);
  const reviewed = records.filter((record) => record.reviewStatus === "已复核").length;
  const selectedRecord = records.find((record) => record.id === selectedId) ?? null;

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="mb-1 font-mono text-[10px] text-muted-foreground">EVALUATION DATASET</p>
          <h2 className="text-2xl font-semibold">评测数据集</h2>
          <p className="mt-1 text-xs text-muted-foreground">统一保留会话原文、自动评测结果和人工标注结果，点击会话可查看逐维评分</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => downloadReviewWorkbook(visible)} disabled={!visible.length}>
          <Download className="mr-1.5 h-3.5 w-3.5" />导出数据集
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-lg border border-border bg-card p-4"><p className="text-xs text-muted-foreground">全部会话</p><p className="mt-2 font-mono text-2xl font-semibold">{records.length}<span className="ml-1 text-xs font-normal">条</span></p></div>
        <div className="rounded-lg border border-border bg-card p-4"><p className="text-xs text-muted-foreground">已完成标注</p><p className="mt-2 font-mono text-2xl font-semibold text-success">{reviewed}<span className="ml-1 text-xs font-normal text-foreground">条</span></p></div>
        <div className="rounded-lg border border-border bg-card p-4"><p className="text-xs text-muted-foreground">待标注</p><p className="mt-2 font-mono text-2xl font-semibold text-info">{records.length - reviewed}<span className="ml-1 text-xs font-normal text-foreground">条</span></p></div>
      </div>

      <section className="min-w-0" aria-label="评测数据集明细">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold">数据明细</h3>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <div className="relative min-w-0 flex-1 sm:w-64"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><Input aria-label="搜索数据集问题" placeholder="搜索问题" value={query} onChange={(event) => setQuery(event.target.value)} className="pl-8" /></div>
            <Select value={scenario} onValueChange={setScenario}><SelectTrigger className="w-36" aria-label="数据集场景筛选"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="全部">全部场景</SelectItem>{scenarios.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}</SelectContent></Select>
            <Select value={status} onValueChange={setStatus}><SelectTrigger className="w-32" aria-label="数据集标注状态"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="全部">全部状态</SelectItem><SelectItem value="待复核">待标注</SelectItem><SelectItem value="已复核">已标注</SelectItem></SelectContent></Select>
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <Table className="min-w-[900px] table-fixed text-xs">
            <TableHeader><TableRow><TableHead className="w-28">日期</TableHead><TableHead className="w-24">场景</TableHead><TableHead>问题（中文 / 原文）</TableHead><TableHead className="w-24 text-center">机器评分</TableHead><TableHead className="w-24">机评结论</TableHead><TableHead className="w-24 text-center">人工评分</TableHead><TableHead className="w-24">标注结论</TableHead><TableHead className="w-24">标注状态</TableHead></TableRow></TableHeader>
            <TableBody>
              {visible.map((record) => {
                const isReviewed = record.reviewStatus === "已复核";
                return <TableRow key={record.id} className="cursor-pointer focus-within:bg-muted/50" onClick={() => setSelectedId(record.id)}>
                  <TableCell className="whitespace-nowrap font-mono text-muted-foreground">{record.date}</TableCell>
                  <TableCell>{record.scenario}</TableCell>
                  <TableCell><button type="button" className="block w-full rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`查看数据集会话 ${record.date} ${record.seq} 详情`} onClick={() => setSelectedId(record.id)}><span className="line-clamp-2 break-words font-medium">{record.translatedQuestion || record.question}</span>{record.translatedQuestion && <span className="mt-1 line-clamp-1 text-[10px] text-muted-foreground">{record.question}</span>}</button></TableCell>
                  <TableCell className="text-center font-mono">{record.machineTotal}</TableCell>
                  <TableCell><Badge variant="secondary" className={record.machineConclusion === "通过" ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"}>{record.machineConclusion}</Badge></TableCell>
                  <TableCell className="text-center font-mono">{isReviewed ? formatScore(record.humanTotal) : "—"}</TableCell>
                  <TableCell><Badge variant="secondary" className={!isReviewed ? "text-muted-foreground" : record.humanConclusion === "通过" ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"}>{isReviewed ? record.humanConclusion ?? "未填写" : "—"}</Badge></TableCell>
                  <TableCell><Badge variant={isReviewed ? "default" : "secondary"}>{isReviewed ? "已标注" : "待标注"}</Badge></TableCell>
                </TableRow>;
              })}
              {!visible.length && <TableRow><TableCell colSpan={8} className="h-40 text-center text-muted-foreground">{records.length ? "没有匹配的数据" : "暂无评测数据，请先上传评测表"}</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">点击任一会话查看完整对话、逐维评分和评测理由 · 当前显示 {visible.length} 条</p>
      </section>

      <SessionDetailDialog record={selectedRecord} onOpenChange={(open) => { if (!open) setSelectedId(null); }} />
    </div>
  );
}
