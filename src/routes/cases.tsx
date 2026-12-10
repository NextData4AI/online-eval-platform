import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Download, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SessionDetailDialog } from "@/components/session-detail-dialog";
import { downloadReviewWorkbook } from "@/lib/eval-export";
import { filterOverview, overviewStats } from "@/lib/eval-overview";
import { DATASET_VIEWS, datasetPlacement, inDataset, regressionWorkflow, type DatasetView } from "@/lib/eval-dataset";
import { CalibrationStatusBadge, RelationBadge } from "@/components/annotation-badges";
import { MACHINE_RELATIONS, type MachineRelation } from "@/lib/eval-types";
import { useEvalStore } from "@/lib/eval-store";
import { reviewerName } from "@/lib/eval-operator";

interface CaseSearch {
  view?: DatasetView | undefined;
  relation?: MachineRelation | undefined;
  session?: string | undefined;
}

export const Route = createFileRoute("/cases")({
  validateSearch: (search: Record<string, unknown>): CaseSearch => ({
    view: DATASET_VIEWS.find((view) => view === search["view"]),
    relation: MACHINE_RELATIONS.find((relation) => relation === search["relation"]),
    session: typeof search["session"] === "string" ? search["session"] : undefined,
  }),
  head: () => ({
    meta: [
      { title: "人机评测对比与数据集 | Maimai 评测运营平台" },
      { name: "description", content: "对比机评和人工结论，管理案例库、回归候选和评测器校准样本。" },
    ],
  }),
  component: EvaluationDatasetPage,
});

const VIEWS: Array<{ key: DatasetView; label: string; hint: string }> = [
  { key: "全部", label: "人机评测对比", hint: "对照机评和人工结论" },
  { key: "Badcase", label: "Badcase 库", hint: "人工不通过 · 优先回归" },
  { key: "Goodcase", label: "Goodcase 库", hint: "人工通过 · 按需回归" },
  { key: "回归", label: "回归测试候选集", hint: "补充用例、修复、离线验证" },
  { key: "校准", label: "评测器校准集", hint: "优先处理漏判和误判" },
];

function EvaluationDatasetPage() {
  const { records } = useEvalStore();
  const { view = "全部", relation, session } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [query, setQuery] = useState("");
  const [scenario, setScenario] = useState("全部");
  const scenarios = Array.from(new Set(records.map((record) => record.scenario)));
  const visible = filterOverview(records, query, scenario, "全部")
    .filter((record) => inDataset(record, view) && (!relation || datasetPlacement(record)?.relation === relation));
  if (view === "回归") {
    visible.sort((first, second) => Number(second.humanConclusion === "不通过") - Number(first.humanConclusion === "不通过"));
  }
  const selectedRecord = records.find((record) => record.id === session && inDataset(record, "全部")) ?? null;
  const comparisons = view === "全部" ? overviewStats(records).comparisons : [];
  const activeView = VIEWS.find((item) => item.key === view);
  const showRegressionStatus = view !== "校准";
  const showCalibrationStatus = view !== "回归";

  function openSession(id: string | undefined) {
    void navigate({ search: (previous) => ({ ...previous, session: id }), replace: true, resetScroll: false });
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <div className="space-y-3">
        <nav className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5" aria-label="评测数据集分类">
          {VIEWS.map((item) => (
            <Link key={item.key} to="/cases" search={{ view: item.key, relation: undefined, session: undefined }} resetScroll={false}
              aria-current={view === item.key ? "page" : undefined}
              className={`min-w-0 rounded-lg border p-4 transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring ${view === item.key ? "border-primary bg-accent" : "border-border bg-card hover:bg-muted/50"}`}>
              <p className="text-sm font-medium">{item.label}</p>
              <p className="mt-2 font-mono text-2xl font-semibold">{records.filter((record) => inDataset(record, item.key)).length}<span className="ml-1 text-xs font-normal">条</span></p>
              <p className="mt-1 text-[11px] text-muted-foreground">{item.hint}</p>
            </Link>
          ))}
        </nav>
        <div className="flex justify-end">
          <Button variant="outline" size="sm" onClick={() => downloadReviewWorkbook(visible)} disabled={!visible.length}>
            <Download className="mr-1.5 h-3.5 w-3.5" />导出当前结果
          </Button>
        </div>
      </div>

      {view === "全部" && (
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4" role="group" aria-label="按人机评测结果筛选">
          {comparisons.map((group) => (
            <button key={group.relation} type="button" aria-pressed={relation === group.relation}
              className={`rounded-md border px-3 py-2.5 text-left text-xs hover:bg-muted/70 ${relation === group.relation ? "border-primary bg-accent" : "border-border bg-card"}`}
              onClick={() => void navigate({ search: (previous) => ({ ...previous, relation: relation === group.relation ? undefined : group.relation }), resetScroll: false })}>
              <span className="flex items-center justify-between gap-2"><RelationBadge relation={group.relation} /><span className="font-mono">{group.count} 条</span></span>
              <span className="mt-1.5 block text-muted-foreground">机评{group.machine} · 人工{group.human}</span>
            </button>
          ))}
        </div>
      )}

      <section className="min-w-0" aria-label="评测数据集明细">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold">{activeView?.label}<span className="ml-2 text-xs font-normal text-muted-foreground">{visible.length} 条</span></h3>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <div className="relative min-w-0 flex-1 sm:w-64"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><Input aria-label="搜索数据集问题" placeholder="搜索问题" value={query} onChange={(event) => setQuery(event.target.value)} className="pl-8" /></div>
            <Select value={scenario} onValueChange={setScenario}><SelectTrigger className="w-36" aria-label="数据集场景筛选"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="全部">全部场景</SelectItem>{scenarios.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}</SelectContent></Select>
            <Select value={relation ?? "全部"} onValueChange={(value) => void navigate({ search: (previous) => ({ ...previous, relation: MACHINE_RELATIONS.find((item) => item === value) }), resetScroll: false })}>
              <SelectTrigger className="w-32" aria-label="人机比对筛选"><SelectValue>{relation ?? "人机比对"}</SelectValue></SelectTrigger>
              <SelectContent><SelectItem value="全部">全部人机比对</SelectItem>{MACHINE_RELATIONS.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <Table className="min-w-[1000px] text-xs">
            <TableHeader><TableRow>
              <TableHead>日期</TableHead><TableHead>场景</TableHead><TableHead className="min-w-48">问题</TableHead>
              <TableHead className="w-20 whitespace-nowrap">机评结论</TableHead>
              <TableHead className="w-16 whitespace-nowrap text-right">机评评分</TableHead>
              <TableHead className="w-20 whitespace-nowrap">人工结论</TableHead>
              <TableHead className="w-16 whitespace-nowrap text-right">人工评分</TableHead>
              <TableHead>人机比对</TableHead><TableHead>标注人</TableHead>
              {showRegressionStatus && <TableHead className="w-28 whitespace-nowrap">回归状态</TableHead>}
              {showCalibrationStatus && <TableHead className="w-24 whitespace-nowrap">校准状态</TableHead>}
            </TableRow></TableHeader>
            <TableBody>
              {visible.map((record) => {
                const placement = datasetPlacement(record);
                const regression = showRegressionStatus ? regressionWorkflow(record) : undefined;
                return <TableRow key={record.id} className="cursor-pointer focus-within:bg-muted/50" onClick={() => openSession(record.id)}>
                  <TableCell className="whitespace-nowrap font-mono text-muted-foreground">{record.date}</TableCell>
                  <TableCell className="whitespace-nowrap">{record.scenario}</TableCell>
                  <TableCell className="max-w-80"><button type="button" className="block w-full rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`查看数据集会话 ${record.date} ${record.seq} 详情`} onClick={(event) => { event.stopPropagation(); openSession(record.id); }}><span className="line-clamp-2 break-words font-medium">{record.translatedQuestion || record.question}</span>{record.translatedQuestion && <span className="mt-1 line-clamp-1 text-[10px] text-muted-foreground">{record.question}</span>}</button></TableCell>
                  <TableCell className="whitespace-nowrap"><Badge variant="secondary" className={record.machineConclusion === "通过" ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"}>{record.machineConclusion}</Badge></TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{record.machineTotal}</TableCell>
                  <TableCell className="whitespace-nowrap"><Badge variant="secondary" className={!record.humanConclusion ? "text-muted-foreground" : record.humanConclusion === "通过" ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"}>{record.humanConclusion ?? "未填写"}</Badge></TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{record.humanTotal ?? "—"}</TableCell>
                  <TableCell><RelationBadge relation={placement?.relation} /></TableCell>
                  <TableCell className="whitespace-nowrap">{reviewerName(record)}</TableCell>
                  {showRegressionStatus && (
                    <TableCell className="whitespace-nowrap">
                      {regression ? (
                        <button type="button" className="text-primary underline-offset-4 hover:underline focus-visible:underline" onClick={(event) => { event.stopPropagation(); openSession(record.id); }}>{regression.status}</button>
                      ) : <span className="text-muted-foreground">未加入</span>}
                    </TableCell>
                  )}
                  {showCalibrationStatus && (
                    <TableCell className="whitespace-nowrap">
                      {placement?.calibration ? <CalibrationStatusBadge record={record} /> : <span className="text-muted-foreground">未加入</span>}
                    </TableCell>
                  )}
                </TableRow>;
              })}
              {!visible.length && <TableRow><TableCell colSpan={9 + Number(showRegressionStatus) + Number(showCalibrationStatus)} className="h-40 text-center text-muted-foreground">{!records.length ? "暂无评测数据，请先导入机评结果" : "当前视图没有匹配的会话"}</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
      </section>

      <SessionDetailDialog record={selectedRecord} focusRegression={view === "回归"} focusCalibration={view === "校准"} onOpenChange={(open) => { if (!open) openSession(undefined); }} />
    </div>
  );
}
