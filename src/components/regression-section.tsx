import { useEffect, useState } from "react";
import { toast } from "sonner";
import { RegressionStatusBadge } from "@/components/annotation-badges";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { recordStandardAnswer, regressionStandardAnswerPatch, regressionVerificationPatch, regressionWorkflow } from "@/lib/eval-dataset";
import type { EvalConclusion, EvalRecord } from "@/lib/eval-types";

export function RegressionSection({ record, onSave }: {
  record: EvalRecord;
  onSave: (update: (latest: EvalRecord) => Partial<EvalRecord> | undefined) => boolean;
}) {
  const savedAnswer = recordStandardAnswer(record);
  const [answer, setAnswer] = useState(savedAnswer);
  const [result, setResult] = useState<EvalConclusion | "">(record.regressionResult ?? "");
  const [evidence, setEvidence] = useState(record.regressionEvidence ?? "");
  const workflow = regressionWorkflow(record);

  useEffect(() => setAnswer(savedAnswer), [savedAnswer]);

  useEffect(() => {
    setResult(record.regressionResult ?? "");
    setEvidence(record.regressionEvidence ?? "");
  }, [record.regressionResult, record.regressionEvidence, savedAnswer]);

  if (!workflow) return null;
  const hasAnswerChanges = answer.trim() !== savedAnswer;
  const canSaveAnswer = hasAnswerChanges && Boolean(answer.trim());
  const verificationDisabled = !workflow.canVerify || hasAnswerChanges;
  const canSaveVerification = !verificationDisabled && Boolean(result && regressionVerificationPatch(record, result, evidence));

  function saveAnswer() {
    if (onSave((latest) => regressionStandardAnswerPatch(latest, answer))) toast.success("标准答案已保存");
    else toast.error("标准答案未保存，请核对当前记录后重试");
  }

  function saveVerification() {
    if (!result || !canSaveVerification) return;
    const saved = onSave((latest) => recordStandardAnswer(latest) === savedAnswer
      ? regressionVerificationPatch(latest, result, evidence)
      : undefined);
    if (saved) toast.success("离线验证结果已保存");
    else toast.error("验证结果未保存，请核对当前标准答案后重试");
  }

  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-4" aria-label="AI助手处理流程">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">AI助手处理流程</h3>
        <RegressionStatusBadge status={workflow.status} />
      </div>
      <div className="space-y-2.5">
        <div className="space-y-1.5">
          <Label htmlFor="regression-standard-answer" className="block text-sm leading-5">标准答案</Label>
          <Textarea id="regression-standard-answer" rows={3} className="text-sm leading-relaxed" value={answer} onChange={(event) => setAnswer(event.target.value)} placeholder="填写 AI 助手应给出的正确回答" />
        </div>
        <Button size="sm" disabled={!canSaveAnswer} onClick={saveAnswer}>保存标准答案</Button>
      </div>

      <div className="border-t border-border pt-4">
        <fieldset disabled={verificationDisabled} className="min-w-0 space-y-2.5">
          <legend className="mb-1.5 text-sm font-medium leading-5">回归结论</legend>
          <Select disabled={verificationDisabled} value={result} onValueChange={(value) => { if (value === "通过" || value === "不通过") setResult(value); }}>
            <SelectTrigger aria-label="回归验证结论" className="w-40"><SelectValue placeholder="选择验证结论" /></SelectTrigger>
            <SelectContent><SelectItem value="通过">通过</SelectItem><SelectItem value="不通过">不通过</SelectItem></SelectContent>
          </Select>
          <div className="space-y-1.5">
            <Label htmlFor="regression-evidence" className="block text-sm leading-5">验证记录</Label>
            <Textarea id="regression-evidence" rows={2} className="text-sm leading-relaxed" value={evidence} onChange={(event) => setEvidence(event.target.value)} placeholder="填写验证结果、版本或运行链接" />
          </div>
          <Button size="sm" disabled={!canSaveVerification} onClick={saveVerification}>保存验证结果</Button>
        </fieldset>
      </div>
    </section>
  );
}
