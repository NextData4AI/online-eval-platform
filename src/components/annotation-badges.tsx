import { Badge } from "@/components/ui/badge";
import { datasetPlacement } from "@/lib/eval-dataset";
import type { AnnotationMode, EvalRecord, MachineRelation } from "@/lib/eval-types";

const RELATION_TONE: Record<MachineRelation, string> = {
  正确放行: "bg-success/10 text-success",
  正确识别: "bg-success/10 text-success",
  漏判: "bg-destructive/10 text-destructive",
  误判: "bg-warning/15 text-warning-foreground",
};

export function RelationBadge({ relation }: { relation: MachineRelation | undefined }) {
  if (!relation) return <span className="text-muted-foreground">—</span>;
  return <Badge variant="secondary" className={`whitespace-nowrap rounded-sm px-1.5 py-0 text-[10px] ${RELATION_TONE[relation]}`}>{relation}</Badge>;
}

export function ModeBadge({ mode }: { mode: AnnotationMode | undefined }) {
  if (!mode) return <span className="text-muted-foreground">—</span>;
  return <Badge variant="outline" className="whitespace-nowrap rounded-sm px-1.5 py-0 text-[10px]">{mode === "独立模式" ? "独立" : "快速"}</Badge>;
}

/** 已标注会话经人工选择的数据集。 */
export function PlacementChips({ record }: { record: EvalRecord }) {
  const placement = datasetPlacement(record);
  if (!placement) return null;
  const chips = [
    placement.pool ? `${placement.pool} 库` : "",
    placement.regression === "已入回归集" ? "回归 Dataset" : placement.regression === "待补充" ? "回归测试候选集 · 待补充" : "",
    placement.calibration ? "评测器校准集" : "",
  ].filter(Boolean);
  if (!chips.length) return <span className="text-xs text-muted-foreground">尚未选择数据集</span>;
  return (
    <div className="flex flex-wrap gap-1.5" aria-label="数据集去向">
      {chips.map((chip) => <Badge key={chip} variant="secondary" className="rounded-sm px-1.5 py-0.5 text-[10px] font-normal">{chip}</Badge>)}
    </div>
  );
}
