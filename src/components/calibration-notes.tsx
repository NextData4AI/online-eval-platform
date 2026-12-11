import { useState } from "react";
import { toast } from "sonner";
import { CalibrationStatusBadge } from "@/components/annotation-badges";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { EvalRecord } from "@/lib/eval-types";

export function CalibrationNotes({ record, onSave }: {
  record: EvalRecord;
  onSave: (reason: string) => boolean;
}) {
  const [draft, setDraft] = useState<string>();
  const savedReason = record.calibrationReason ?? "";
  const value = draft ?? savedReason;
  const reason = value.trim();

  function saveReason() {
    if (!onSave(reason)) {
      toast.error("分歧原因未保存，请重新打开会话后重试");
      return;
    }
    setDraft(undefined);
    toast.success("分歧原因已保存");
  }

  return (
    <section className="space-y-3 rounded-xl border border-border bg-card p-4" aria-label="评测器校准流程">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">评测器校准流程</h3>
        <div aria-live="polite"><span className="sr-only">评测器校准状态</span><CalibrationStatusBadge record={record} /></div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="calibrationReason" className="text-xs">分歧原因</Label>
        <Textarea id="calibrationReason" rows={3} className="text-xs" placeholder="说明机评与人工结论不同的原因，可附对应证据"
          value={value} onChange={(event) => setDraft(event.target.value)} />
      </div>
      <div>
        <Button size="sm" disabled={reason === savedReason.trim()} onClick={saveReason}>保存校准记录</Button>
      </div>
    </section>
  );
}
