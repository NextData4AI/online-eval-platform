import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Languages, ListPlus, LoaderCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CalibrationStatusBadge, PlacementChips, RelationBadge } from "@/components/annotation-badges";
import { CalibrationNotes } from "@/components/calibration-notes";
import { datasetPlacement, recordCalibrationStatus } from "@/lib/eval-dataset";
import { DatasetSelector } from "@/components/dataset-selector";
import { RegressionSection } from "@/components/regression-section";
import { canAssignAnnotation } from "@/lib/eval-queue";
import { assigneeName } from "@/lib/eval-operator";
import { useDemoSession } from "@/components/demo-session";
import { AssignQueueDialog } from "@/components/assign-queue-dialog";
import { ConversationTranscript } from "@/components/conversation-transcript";
import { translateConversation } from "@/lib/eval-translation.functions";
import { useEvalStore } from "@/lib/eval-store";
import {
  DIMENSION_META,
  EXECUTION_META,
  type EvalRecord,
  type ExecutionScores,
  type FiveDimScores,
} from "@/lib/eval-types";

type ConversationLanguage = "原文" | "中文";

interface SessionDetailDialogProps {
  record: EvalRecord | null;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus?: (event: Event) => void;
  machineOnly?: boolean;
  focusRegression?: boolean;
  focusCalibration?: boolean;
}

function ScoreBar({ value, scale, tone = "info" }: { value: number | undefined; scale: number; tone?: "info" | "success" }) {
  const percentage = value === undefined ? 0 : Math.max(0, Math.min(100, (value / scale) * 100));
  return (
    <div className="h-1.5 min-w-16 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
      <div className={`h-full rounded-full ${tone === "success" ? "bg-success" : "bg-info"}`} style={{ width: `${percentage}%` }} />
    </div>
  );
}

function AnswerScores({
  scores,
  scale,
  comparison,
  comparisonScale = 5,
  tone,
}: {
  scores: Partial<FiveDimScores> | undefined;
  scale: 4 | 5;
  comparison?: FiveDimScores;
  comparisonScale?: 4 | 5;
  tone: "info" | "success";
}) {
  return (
    <div className="space-y-2.5">
      {DIMENSION_META.map((dimension) => {
        const score = scores?.[dimension.key];
        const normalized = typeof score === "number" ? (score / scale) * 5 : undefined;
        const comparisonScore = comparison?.[dimension.key];
        const difference = normalized !== undefined && typeof comparisonScore === "number" ? normalized - (comparisonScore / comparisonScale) * 5 : undefined;
        return (
          <div key={dimension.key} className="flex items-center gap-3 text-xs">
            <span className="w-28 shrink-0 text-muted-foreground">{dimension.label} {dimension.weightLabel}</span>
            <ScoreBar value={score} scale={scale} tone={tone} />
            <span className="w-12 shrink-0 text-right font-mono font-medium">{score ?? "—"}{typeof score === "number" ? `/${scale}` : ""}</span>
            {comparison && <span className={`w-12 shrink-0 text-right font-mono text-[11px] ${difference && difference > 0 ? "text-success" : difference && difference < 0 ? "text-destructive" : "text-muted-foreground"}`}>{difference === undefined ? "" : `${difference > 0 ? "+" : ""}${difference.toFixed(1)}`}</span>}
          </div>
        );
      })}
    </div>
  );
}

function ExecutionScoreList({ scores, scale }: { scores: Partial<ExecutionScores>; scale: 4 | 5 }) {
  return (
    <div className="mt-4 space-y-2.5 border-t border-border pt-3">
      <p className="text-xs font-medium text-foreground">执行质量</p>
      {EXECUTION_META.map((dimension) => {
        const score = scores[dimension.key];
        return (
          <div key={dimension.key} className="flex items-center gap-3 text-xs">
            <span className="w-28 shrink-0 text-muted-foreground">{dimension.label}</span>
            <ScoreBar value={typeof score === "number" ? score : undefined} scale={scale} tone="success" />
            <span className="w-16 shrink-0 text-right font-mono font-medium">{typeof score === "number" ? `${score}/${scale}` : score ?? "—"}</span>
          </div>
        );
      })}
    </div>
  );
}

export function SessionDetailDialog({ record, onOpenChange, onCloseAutoFocus, machineOnly = false, focusRegression = false, focusCalibration = false }: SessionDetailDialogProps) {
  const translate = useServerFn(translateConversation);
  const { updateRecord } = useEvalStore();
  const { operator } = useDemoSession();
  const [language, setLanguage] = useState<ConversationLanguage>("原文");
  const [translatingId, setTranslatingId] = useState("");
  const [translationError, setTranslationError] = useState("");
  const [choosingDataset, setChoosingDataset] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const detailTitle = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    setLanguage("原文");
    setTranslationError("");
    setChoosingDataset(false);
    setAssigning(false);
  }, [record?.id]);

  if (!record) return null;

  const reviewed = !machineOnly && record.reviewStatus === "已复核";
  const placement = datasetPlacement(record);
  const regression = reviewed && placement?.candidate ? <RegressionSection key={record.id} record={record} onSave={(patch) => updateRecord(record.id, patch)} /> : null;
  const calibration = reviewed && placement?.calibration ? (
    <CalibrationNotes key={record.id} record={record} relation={placement.relation} onSave={(notes) => {
      updateRecord(record.id, (latest) => ({ ...notes, calibrationStatus: recordCalibrationStatus({ ...latest, ...notes }) ?? "待校准" }));
    }} />
  ) : null;
  const humanScale = record.humanScoreScale ?? 5;
  const hasTranslation = Boolean(record.translatedConversation || (record.translatedQuestion && record.translatedAnswer));
  const loading = translatingId === record.id;
  const original = (
    <ConversationTranscript
      conversation={record.originalConversation}
      context={record.context}
      question={record.question}
      answer={record.answer}
    />
  );
  const chinese = hasTranslation ? (
    <ConversationTranscript
      conversation={record.translatedConversation}
      context={record.translatedContext}
      question={record.translatedQuestion}
      answer={record.translatedAnswer}
      emptyContext="未提供上下文中文译文"
      emptyQuestion="未提供问题中文译文"
      emptyAnswer="未提供回答中文译文"
    />
  ) : null;

  async function showChineseConversation() {
    if (!record || loading) return;
    if (hasTranslation) {
      setLanguage("中文");
      return;
    }
    const id = record.id;
    const text = record.originalConversation || [
      record.context ? `同会话前文上下文：\n${record.context}` : "",
      `用户：\n${record.question}`,
      record.thinking ? `思考过程与工具链路：\n${record.thinking}` : "",
      `助手：\n${record.answer}`,
    ].filter(Boolean).join("\n\n");
    setTranslatingId(id);
    setTranslationError("");
    try {
      const result = await translate({ data: { text } });
      if (result.error) setTranslationError(result.error);
      else {
        updateRecord(id, { translatedConversation: result.text });
        setLanguage("中文");
      }
    } catch {
      setTranslationError("翻译暂时未完成，请稍后重试，原文内容已保留。");
    } finally {
      setTranslatingId((current) => current === id ? "" : current);
    }
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-6xl gap-0 overflow-y-auto rounded-xl p-0 sm:max-w-6xl" aria-label={`${machineOnly ? "机评" : "会话"} ${record.seq} 详情`} onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader className="min-w-0 border-b border-border px-5 py-4 pr-12 sm:px-6">
          <DialogDescription className="font-mono text-[11px]">会话 #{record.seq} · {record.date} · {record.country}</DialogDescription>
          <DialogTitle ref={detailTitle} tabIndex={-1} className="mt-1 break-words text-left text-xl outline-none">{machineOnly ? `机评详情 · ${record.plantName || `会话 ${record.seq}`}` : record.plantName || `会话 ${record.seq}`}</DialogTitle>
          <div className="flex flex-wrap gap-2 pt-1">
            <Badge variant="secondary">{record.scenario}</Badge>
            <Badge variant="outline">用户反馈：{record.userFeedback}</Badge>
            {reviewed && <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground"><span className="shrink-0">电站名称</span><Badge variant="outline" className="min-w-0 rounded-sm px-1.5 py-0 text-[10px]"><span className="break-words">{record.plantName?.trim() || "—"}</span></Badge></span>}
            {reviewed && <span className="flex items-center gap-1.5 text-xs text-muted-foreground">人机关系 <RelationBadge relation={placement?.relation} /></span>}
          </div>
          {reviewed && <div className="flex flex-wrap items-center gap-3 pt-1"><PlacementChips record={record} /><Button size="sm" onClick={() => setChoosingDataset(true)}>调整数据集</Button></div>}
          {reviewed && placement?.calibration && <div className="flex items-center gap-2 pt-1 text-xs" aria-live="polite"><span>校准状态</span><CalibrationStatusBadge record={record} /></div>}
          {machineOnly && operator.role === "admin" && <div className="pt-2">
            {canAssignAnnotation(record) ? (
              <Button size="sm" aria-haspopup="dialog" onClick={() => setAssigning(true)}>
                <ListPlus className="mr-1.5 h-4 w-4" />分发标注任务
              </Button>
            ) : record.assignedOperatorId && <Badge variant="secondary">已分配给 {assigneeName(record.assignedOperatorId)}</Badge>}
          </div>}
        </DialogHeader>

        <div className="min-w-0 space-y-5 p-4 sm:p-6">
          {focusRegression && regression}
          {focusCalibration && calibration}
          <div className={`grid min-w-0 grid-cols-1 items-start gap-4 ${machineOnly ? "" : "lg:grid-cols-2"}`}>
            {!machineOnly && <section className="rounded-xl border border-border bg-card p-4" aria-label="人工评分详情">
              <div className="flex items-start justify-between gap-3">
                <div><p className="text-xs text-muted-foreground">人工评分</p><p className="mt-1 font-mono text-3xl font-semibold">{reviewed ? record.humanTotal ?? "—" : "—"}</p></div>
                <Badge variant="secondary" className={reviewed ? record.humanConclusion === "通过" ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive" : "text-muted-foreground"}>{reviewed ? record.humanConclusion ?? "未填写" : "待标注"}</Badge>
              </div>
              <div className="mt-4"><AnswerScores scores={record.humanScores} scale={humanScale} tone="success" /></div>
              {record.humanExecutionScores && <ExecutionScoreList scores={record.humanExecutionScores} scale={humanScale} />}
              {reviewed && <p className="mt-4 whitespace-pre-wrap break-words rounded-lg bg-muted/60 p-3 text-xs leading-5 text-muted-foreground"><span className="font-medium text-foreground">人工不通过理由：</span>{record.humanFailReason || "无备注"}</p>}
            </section>}

            <section className="min-w-0 rounded-xl border border-border bg-card p-4" aria-label="机评评分详情">
              <div className="flex items-start justify-between gap-3">
                <div><p className="text-xs text-muted-foreground">机评评分</p><p className="mt-1 font-mono text-3xl font-semibold">{record.machineTotal}</p></div>
                <Badge variant="secondary" className={record.machineConclusion === "通过" ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"}>{record.machineConclusion}</Badge>
              </div>
              {!machineOnly && <p className="mt-2 text-xs text-muted-foreground">{reviewed && record.humanTotal !== undefined ? `与人工差值 ${(record.machineTotal - record.humanTotal).toFixed(1)} · 结论${record.machineConclusion === record.humanConclusion ? "一致" : "分歧"}` : "等待人工标注后比较"}</p>}
              <div className="mt-4"><AnswerScores scores={record.machineScores} scale={5} tone="info" {...(reviewed && record.humanScores ? { comparison: record.humanScores, comparisonScale: humanScale } : {})} /></div>
              <p className="mt-4 whitespace-pre-wrap break-words rounded-lg bg-muted/60 p-3 text-xs leading-5 text-muted-foreground"><span className="font-medium text-foreground">机评不通过理由：</span>{record.machineFailReason || "评测表未填写"}</p>
            </section>
          </div>

          {!focusRegression && regression}
          {!focusCalibration && calibration}

          <section aria-label="对话记录详情">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-semibold">{language === "中文" ? "对话记录（已翻译）" : "原文对话记录"}</h3>
              <Button type="button" size="sm" variant="outline" disabled={loading}
                onClick={() => language === "中文" ? setLanguage("原文") : void showChineseConversation()}>
                {loading ? <LoaderCircle className="mr-1.5 h-4 w-4 animate-spin motion-reduce:animate-none" /> : <Languages className="mr-1.5 h-4 w-4" />}
                {loading ? "翻译中…" : language === "中文" ? "查看原文" : "一键翻译"}
              </Button>
            </div>
            {language === "原文" && original}
            {language === "中文" && chinese}
            {translationError && language === "原文" && <p role="alert" className="mt-3 text-xs text-destructive">{translationError}</p>}
            {language === "原文" && record.thinking && (
              <details className="mt-4 rounded-lg border border-dashed border-border bg-muted/30 p-3">
                <summary className="cursor-pointer text-xs font-semibold text-muted-foreground">Maimai 思考过程与工具链路</summary>
                <div className="mt-3 whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-muted-foreground">{record.thinking}</div>
              </details>
            )}
          </section>
        </div>
      </DialogContent>
      {reviewed && choosingDataset && <DatasetSelector key={record.id} record={record} onClose={() => setChoosingDataset(false)} />}
      {machineOnly && assigning && <AssignQueueDialog picks={[{ id: record.id, source: "手动添加", signals: [] }]}
        onClose={() => setAssigning(false)} returnFocusTo={detailTitle.current} />}
    </Dialog>
  );
}
