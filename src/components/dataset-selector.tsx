import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DATASET_OPTIONS, canChooseDataset, datasetGuidance, datasetSelectionPatch, defaultDatasetSelections, type DatasetSelection } from "@/lib/eval-dataset";
import { useEvalStore } from "@/lib/eval-store";
import type { EvalRecord } from "@/lib/eval-types";

export function DatasetSelector({ record, onClose }: { record: EvalRecord; onClose: () => void }) {
  const { updateRecord } = useEvalStore();
  const [choices, setChoices] = useState<DatasetSelection[]>(record.datasetSelections ?? []);
  const guidance = datasetGuidance(record);
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="sm:max-w-md">
      <DialogHeader><DialogTitle>调整数据集去向</DialogTitle><DialogDescription>会话 #{record.seq} · 人工结论 {record.humanConclusion}</DialogDescription></DialogHeader>
      {guidance && <div className="space-y-3 border-b border-border pb-4">
        <div className="flex flex-wrap items-center gap-2"><Badge variant="secondary">{guidance.relation}</Badge><span className="text-sm text-muted-foreground">人机结论{guidance.consistent ? "一致" : "不一致"}</span></div>
        <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-2 text-sm">
          <dt className="text-muted-foreground">AI 助手需要修复</dt><dd className={guidance.assistantNeedsRepair ? "font-medium text-destructive" : "text-muted-foreground"}>{guidance.assistantNeedsRepair ? "是" : "否"}</dd>
          <dt className="text-muted-foreground">评测器需要优化</dt><dd className={guidance.evaluatorNeedsOptimization ? "font-medium text-warning-foreground" : "text-muted-foreground"}>{guidance.evaluatorNeedsOptimization ? "是" : "否"}</dd>
        </dl>
      </div>}
      <div className="space-y-4 py-3">
        {DATASET_OPTIONS.map((option) => <div key={option.key} className="flex items-center gap-3">
          <Checkbox id={`dataset-${option.key}`} checked={choices.includes(option.key)} disabled={!canChooseDataset(record, option.key)} onCheckedChange={(checked) => setChoices((previous) => checked === true ? [...previous, option.key] : previous.filter((choice) => choice !== option.key))} />
          <Label htmlFor={`dataset-${option.key}`} className="min-w-0 flex-1 text-sm">{option.label}</Label>
          {guidance && <span className={`shrink-0 text-xs ${!canChooseDataset(record, option.key) ? "text-muted-foreground" : "text-primary"}`}>
            {!canChooseDataset(record, option.key) ? "不可选择" : option.key === "回归" ? guidance.regression : option.key === "校准" ? guidance.calibration : "建议入库"}
          </span>}
        </div>)}
      </div>
      {choices.includes("回归") && <p className="text-xs text-muted-foreground">{record.expectedBehavior?.trim() && record.passCriteria?.trim() ? "已补齐预期行为和通过标准" : "回归候选待补充：预期行为、通过标准"}</p>}
      <DialogFooter className="sm:flex-wrap">
        <Button variant="ghost" onClick={() => setChoices(defaultDatasetSelections(record))}>应用流程默认去向</Button>
        <Button variant="outline" onClick={onClose}>取消</Button>
        <Button onClick={() => { updateRecord(record.id, datasetSelectionPatch(record, choices)); toast.success("数据集去向已保存"); onClose(); }}>保存选择</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
