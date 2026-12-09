import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DATASET_OPTIONS, canChooseDataset, datasetSelectionPatch, type DatasetSelection } from "@/lib/eval-dataset";
import { useEvalStore } from "@/lib/eval-store";
import type { EvalRecord } from "@/lib/eval-types";

export function DatasetSelector({ record, onClose }: { record: EvalRecord; onClose: () => void }) {
  const { updateRecord } = useEvalStore();
  const [choices, setChoices] = useState<DatasetSelection[]>(record.datasetSelections ?? []);
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="sm:max-w-md">
      <DialogHeader><DialogTitle>选择数据集</DialogTitle><DialogDescription>会话 #{record.seq} · 人工结论：{record.humanConclusion}</DialogDescription></DialogHeader>
      <div className="space-y-4 py-3">
        {DATASET_OPTIONS.map((option) => <div key={option.key} className="flex items-center gap-3">
          <Checkbox id={`dataset-${option.key}`} checked={choices.includes(option.key)} disabled={!canChooseDataset(record, option.key)} onCheckedChange={(checked) => setChoices((previous) => checked === true ? [...previous, option.key] : previous.filter((choice) => choice !== option.key))} />
          <Label htmlFor={`dataset-${option.key}`} className="text-sm">{option.label}</Label>
        </div>)}
      </div>
      <DialogFooter><Button variant="outline" onClick={onClose}>暂不选择</Button><Button onClick={async () => { try { await updateRecord(record.id, datasetSelectionPatch(record, choices)); toast.success("数据集选择已保存"); onClose(); } catch (error) { toast.error(error instanceof Error ? error.message : "保存失败"); } }}>保存选择</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}