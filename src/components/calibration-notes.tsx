import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { EvalRecord, MachineRelation } from "@/lib/eval-types";

type CalibrationNotesPatch = Pick<EvalRecord, "calibrationReason" | "calibrationSuggestion">;

export function CalibrationNotes({ record, relation, onSave }: {
  record: EvalRecord;
  relation: MachineRelation;
  onSave: (patch: CalibrationNotesPatch) => void;
}) {
  const reasonLabel = relation === "漏判" || relation === "误判" ? `疑似${relation}原因` : "疑似判定偏差原因";
  const fields = [
    { key: "calibrationReason", label: reasonLabel, placeholder: "记录可能导致判定偏差的原因及对应证据" },
    { key: "calibrationSuggestion", label: "评测器优化建议", placeholder: "说明建议调整的评分规则、提示词或示例" },
  ] as const;
  const [draft, setDraft] = useState<CalibrationNotesPatch>({});
  const patch: CalibrationNotesPatch = {};
  for (const { key } of fields) {
    const value = draft[key]?.trim();
    if (value !== undefined && value !== (record[key] ?? "").trim()) patch[key] = value;
  }

  return (
    <section className="space-y-3 rounded-xl border border-border bg-card p-4" aria-label="评测器校准记录">
      <h3 className="text-sm font-semibold">评测器校准记录</h3>
      <div className="grid gap-3 md:grid-cols-2">
        {fields.map(({ key, label, placeholder }) => (
          <div key={key} className="min-w-0 space-y-1.5">
            <Label htmlFor={key} className="text-xs">{label}</Label>
            <Textarea id={key} rows={3} className="text-xs" placeholder={placeholder}
              value={draft[key] ?? record[key] ?? ""}
              onChange={(event) => setDraft((previous) => ({ ...previous, [key]: event.target.value }))} />
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">保存两项内容后，状态更新为已校准。</p>
        <Button size="sm" disabled={Object.keys(patch).length === 0} onClick={() => {
          onSave(patch);
          setDraft({});
          toast.success("校准记录已保存");
        }}>保存校准记录</Button>
      </div>
    </section>
  );
}
