import { useState } from "react";
import { ArrowDown, ArrowDownUp, ArrowUp, Download, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SessionDetailDialog } from "@/components/session-detail-dialog";
import { downloadReviewWorkbook } from "@/lib/eval-export";
import { CALIBRATION_STATUSES, inDataset, REGRESSION_STATUSES, type DatasetView } from "@/lib/eval-dataset";
import { datasetResultRows, type DatasetColumn, type DatasetResultOptions } from "@/lib/eval-dataset-results";
import { CalibrationStatusBadge, ConclusionBadge, RegressionStatusBadge, RelationBadge, StatusBadge } from "@/components/annotation-badges";
import { MACHINE_RELATIONS, type EvalRecord, type MachineRelation } from "@/lib/eval-types";

const RESULT_COLUMNS: Array<{ column: DatasetColumn; label: string; className?: string }> = [
  { column: "date", label: "日期" },
  { column: "scenario", label: "场景" },
  { column: "question", label: "问题", className: "min-w-48" },
  { column: "machineConclusion", label: "机评结论", className: "w-20" },
  { column: "machineScore", label: "机评评分", className: "w-20 text-right" },
  { column: "humanConclusion", label: "人工结论", className: "w-20" },
  { column: "humanScore", label: "人工评分", className: "w-20 text-right" },
  { column: "relation", label: "人机比对" },
  { column: "reviewer", label: "标注人" },
  { column: "regression", label: "处理状态", className: "w-28" },
  { column: "calibration", label: "校准状态", className: "w-24" },
];

function StatusFilter<T extends string>({ label, value, statuses, includeUnassigned, onChange }: {
  label: string;
  value: T | "全部" | "未加入";
  statuses: readonly T[];
  includeUnassigned: boolean;
  onChange: (value: T | "全部" | "未加入") => void;
}) {
  const options = includeUnassigned ? [...statuses, "未加入" as const] : statuses;
  return <Select value={value} onValueChange={(selected) => onChange(options.find((status) => status === selected) ?? "全部")}>
    <SelectTrigger className="w-32" aria-label={`${label}筛选`}><SelectValue>{value === "全部" ? label : value}</SelectValue></SelectTrigger>
    <SelectContent>
      <SelectItem value="全部">全部{label}</SelectItem>
      {options.map((status) => <SelectItem key={status} value={status}>{status}</SelectItem>)}
    </SelectContent>
  </Select>;
}

interface EvaluationResultsProps {
  records: EvalRecord[];
  view: DatasetView;
  title: string;
  relation: MachineRelation | undefined;
  session: string | undefined;
  emptyMessage?: string | undefined;
  onRelationChange: (relation: MachineRelation | undefined) => void;
  onSessionChange: (session: string | undefined) => void;
}

export function EvaluationResults({
  records,
  view,
  title,
  relation,
  session,
  emptyMessage = "当前视图没有匹配的会话",
  onRelationChange,
  onSessionChange,
}: EvaluationResultsProps) {
  const [query, setQuery] = useState("");
  const [scenario, setScenario] = useState("全部");
  const [viewOptions, setViewOptions] = useState<Partial<Record<DatasetView, DatasetResultOptions>>>({});
  const options = viewOptions[view] ?? {};
  function updateOptions(patch: DatasetResultOptions) {
    setViewOptions((previous) => ({ ...previous, [view]: { ...previous[view], ...patch } }));
  }

  const scenarios = Array.from(new Set(records.map((record) => record.scenario)));
  const rows = datasetResultRows(records, view, query, scenario, relation, options);
  const selectedRecord = records.find((record) => record.id === session && inDataset(record, "全部")) ?? null;
  const showRegressionStatus = view !== "校准";
  const showCalibrationStatus = view !== "回归";
  const columns = RESULT_COLUMNS.filter(({ column }) =>
    (column !== "regression" || showRegressionStatus) && (column !== "calibration" || showCalibrationStatus));

  return <>
    <div className="flex justify-end">
      <Button variant="outline" size="sm" onClick={() => downloadReviewWorkbook(rows.map(({ record }) => record))} disabled={!rows.length}>
        <Download className="mr-1.5 h-3.5 w-3.5" />导出当前结果
      </Button>
    </div>

    <section className="min-w-0" aria-label={title}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h3 className="text-sm font-semibold">{title}<span className="ml-2 text-xs font-normal text-muted-foreground">{rows.length} 条</span></h3>
          {options.sort ? (
            <button type="button" className="rounded-sm text-xs text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring" onClick={() => updateOptions({ sort: undefined })}>恢复最近处理排序</button>
          ) : <span className="text-xs text-muted-foreground">按最近处理排序</span>}
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <div className="relative min-w-40 flex-1 sm:w-52"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><Input aria-label="搜索已标注问题" placeholder="搜索问题" value={query} onChange={(event) => setQuery(event.target.value)} className="pl-8" /></div>
          <Select value={scenario} onValueChange={setScenario}><SelectTrigger className="w-36" aria-label="已标注场景筛选"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="全部">全部场景</SelectItem>{scenarios.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}</SelectContent></Select>
          <Select value={relation ?? "全部"} onValueChange={(value) => onRelationChange(MACHINE_RELATIONS.find((item) => item === value))}>
            <SelectTrigger className="w-32" aria-label="人机比对筛选"><SelectValue>{relation ?? "人机比对"}</SelectValue></SelectTrigger>
            <SelectContent><SelectItem value="全部">全部人机比对</SelectItem>{MACHINE_RELATIONS.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}</SelectContent>
          </Select>
          {showRegressionStatus && <StatusFilter label="处理状态" value={options.regression ?? "全部"} statuses={REGRESSION_STATUSES} includeUnassigned={view !== "回归"} onChange={(regression) => updateOptions({ regression })} />}
          {showCalibrationStatus && <StatusFilter label="校准状态" value={options.calibration ?? "全部"} statuses={CALIBRATION_STATUSES} includeUnassigned={view !== "校准"} onChange={(calibration) => updateOptions({ calibration })} />}
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-border bg-card">
        <Table className="min-w-[1000px] text-xs">
          <TableHeader className="bg-muted/40"><TableRow>
            {columns.map(({ column, label, className }) => {
              const direction = options.sort?.column === column ? options.sort.direction : undefined;
              const Icon = direction === "ascending" ? ArrowUp : direction === "descending" ? ArrowDown : ArrowDownUp;
              return <TableHead key={column} className={className} aria-sort={direction}>
                <button type="button" aria-label={`按${label}排序`} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-sm py-1 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring ${direction ? "text-primary" : ""}`}
                  onClick={() => updateOptions({ sort: { column, direction: direction === "ascending" ? "descending" : "ascending" } })}>
                  {label}<Icon aria-hidden="true" className={`size-3 ${direction ? "" : "opacity-50"}`} />
                </button>
              </TableHead>;
            })}
          </TableRow></TableHeader>
          <TableBody>
            {rows.map(({ record, question, relation: rowRelation, reviewer, regression, calibration }) => (
              <TableRow key={record.id} className="cursor-pointer hover:bg-primary/5 focus-within:bg-primary/5" onClick={() => onSessionChange(record.id)}>
                <TableCell className="whitespace-nowrap font-mono text-muted-foreground">{record.date}</TableCell>
                <TableCell className="whitespace-nowrap">{record.scenario}</TableCell>
                <TableCell className="max-w-80"><button type="button" className="block w-full rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`查看数据集会话 ${record.date} ${record.seq} 详情`} onClick={(event) => { event.stopPropagation(); onSessionChange(record.id); }}><span className="line-clamp-2 break-words font-medium">{question}</span>{record.translatedQuestion && <span className="mt-1 line-clamp-1 text-[10px] text-muted-foreground">{record.question}</span>}</button></TableCell>
                <TableCell className="whitespace-nowrap"><ConclusionBadge conclusion={record.machineConclusion} /></TableCell>
                <TableCell className="text-right font-mono tabular-nums">{record.machineTotal}</TableCell>
                <TableCell className="whitespace-nowrap"><ConclusionBadge conclusion={record.humanConclusion} /></TableCell>
                <TableCell className="text-right font-mono tabular-nums">{record.humanTotal ?? "—"}</TableCell>
                <TableCell><RelationBadge relation={rowRelation} /></TableCell>
                <TableCell className="whitespace-nowrap">{reviewer}</TableCell>
                {showRegressionStatus && (
                  <TableCell className="whitespace-nowrap">
                    <RegressionStatusBadge status={regression} onClick={(event) => {
                      event.stopPropagation();
                      onSessionChange(record.id);
                    }} />
                  </TableCell>
                )}
                {showCalibrationStatus && (
                  <TableCell className="whitespace-nowrap">
                    {calibration ? <CalibrationStatusBadge record={record} /> : <StatusBadge label="未加入" />}
                  </TableCell>
                )}
              </TableRow>
            ))}
            {!rows.length && <TableRow><TableCell colSpan={columns.length} className="h-40 text-center text-muted-foreground">{emptyMessage}</TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>
    </section>

    <SessionDetailDialog record={selectedRecord} focusCalibration={view === "校准"} onOpenChange={(open) => { if (!open) onSessionChange(undefined); }} />
  </>;
}
