import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { regressionCriteriaPatch, regressionRepairPatch, regressionVerificationPatch, regressionWorkflow } from "@/lib/eval-dataset";
import type { EvalConclusion, EvalRecord } from "@/lib/eval-types";

export function RegressionSection({ record, onSave }: {
  record: EvalRecord;
  onSave: (patch: Partial<EvalRecord>) => void;
}) {
  const [expected, setExpected] = useState(record.expectedBehavior ?? "");
  const [criteria, setCriteria] = useState(record.passCriteria ?? "");
  const [repair, setRepair] = useState(record.regressionRepair ?? "");
  const [result, setResult] = useState<EvalConclusion | "">(record.regressionResult ?? "");
  const [evidence, setEvidence] = useState(record.regressionEvidence ?? "");
  const workflow = regressionWorkflow(record);

  useEffect(() => {
    setExpected(record.expectedBehavior ?? "");
    setCriteria(record.passCriteria ?? "");
  }, [record.expectedBehavior, record.passCriteria]);

  useEffect(() => setRepair(record.regressionRepair ?? ""), [record.regressionRepair]);

  useEffect(() => {
    setResult(record.regressionResult ?? "");
    setEvidence(record.regressionEvidence ?? "");
  }, [record.regressionResult, record.regressionEvidence, record.expectedBehavior, record.passCriteria, record.regressionRepair]);

  if (!workflow) return null;
  const criteriaPatch = regressionCriteriaPatch(record, expected, criteria);
  const hasCriteriaChanges = Object.keys(criteriaPatch).length > 0;
  const repairPatch = regressionRepairPatch(record, repair);
  const hasRepairChanges = workflow.needsRepair && repair.trim() !== (record.regressionRepair ?? "").trim();
  const verificationPatch = result ? regressionVerificationPatch(record, result, evidence) : undefined;

  function save(patch: Partial<EvalRecord>, message: string) {
    onSave(patch);
    toast.success(message);
  }

  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-4" aria-label="回归测试流程">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">回归测试流程</h3>
        <Badge variant="secondary">{workflow.status}</Badge>
      </div>
      <div className="grid gap-3 rounded-lg bg-muted/50 p-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="regression-expected" className="text-xs">预期行为</Label>
          <Textarea id="regression-expected" rows={3} className="bg-background text-xs" value={expected} onChange={(event) => setExpected(event.target.value)} placeholder="AI 助手应该如何处理这个问题" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="regression-criteria" className="text-xs">通过标准</Label>
          <Textarea id="regression-criteria" rows={3} className="bg-background text-xs" value={criteria} onChange={(event) => setCriteria(event.target.value)} placeholder="哪些结果可以判定为通过" />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
          <span className="text-xs text-muted-foreground">{record.regressionResult ? "修改用例后需要重新验证。" : "补齐两项后可继续处理回归。"}</span>
          <Button size="sm" variant="outline" disabled={!hasCriteriaChanges} onClick={() => save(criteriaPatch, "回归用例已保存")}>保存回归用例</Button>
        </div>
      </div>

      {workflow.needsRepair && (
        <fieldset disabled={workflow.status === "待补充用例" || hasCriteriaChanges} className="min-w-0 space-y-2.5 rounded-lg border border-border p-3 disabled:opacity-60">
          <Label htmlFor="regression-repair" className="text-sm font-medium">问题修复</Label>
          <Textarea id="regression-repair" rows={2} className="text-xs" value={repair} onChange={(event) => setRepair(event.target.value)} placeholder="记录已完成的修复，可附变更或工单链接" />
          <Button size="sm" variant="outline" disabled={!hasRepairChanges || !repairPatch} onClick={() => { if (repairPatch) save(repairPatch, "修复记录已保存，可登记离线验证"); }}>保存修复记录</Button>
        </fieldset>
      )}

      <fieldset disabled={!workflow.canVerify || hasCriteriaChanges || hasRepairChanges} className="min-w-0 space-y-2.5 rounded-lg border border-border p-3 disabled:opacity-60">
        <legend className="px-1 text-sm font-medium">离线回归验证</legend>
        <Select value={result} onValueChange={(value) => { if (value === "通过" || value === "不通过") setResult(value); }}>
          <SelectTrigger aria-label="回归验证结论" className="w-40"><SelectValue placeholder="选择验证结论" /></SelectTrigger>
          <SelectContent><SelectItem value="通过">通过</SelectItem><SelectItem value="不通过">不通过</SelectItem></SelectContent>
        </Select>
        <Label htmlFor="regression-evidence" className="text-xs">验证记录</Label>
        <Textarea id="regression-evidence" rows={2} className="text-xs" value={evidence} onChange={(event) => setEvidence(event.target.value)} placeholder="填写验证结果、版本或运行链接" />
        <Button size="sm" disabled={!verificationPatch} onClick={() => { if (verificationPatch) save(verificationPatch, "离线验证结果已保存"); }}>保存验证结果</Button>
      </fieldset>
    </section>
  );
}
