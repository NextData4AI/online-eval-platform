import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { translateConversation } from "@/lib/eval-translation.functions";
import { toast } from "sonner";
import {
  ChevronDown,
  ChevronUp,
  Mic,
  ThumbsDown,
  ThumbsUp,
  Send,
  Save,
  Download,
  Languages,
  LoaderCircle,
  EyeOff,
  ArrowRight,
  Wand2,
} from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ModeBadge, PlacementChips, RelationBadge } from "@/components/annotation-badges";
import { pendingMode, recordRelation } from "@/lib/eval-dataset";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { ReviewScoreFields } from "@/components/review-score-fields";
import { ConversationTranscript } from "@/components/conversation-transcript";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { UploadReviewButton } from "@/components/upload-review-button";
import { useEvalStore } from "@/lib/eval-store";
import { isQueued } from "@/lib/eval-sampling";
import { completeScores, validateReview, validateDraftScores, calcExecutionScore, initializeExecutionScores } from "@/lib/eval-review";
import { downloadReviewWorkbook } from "@/lib/eval-export";
import {
  DIMENSION_META,
  EXECUTION_META,
  calcWeightedScore,
  type AnnotationMode,
  type EvalConclusion,
  type FiveDimScores,
  type ExecutionScores,
  type MissingContentType,
} from "@/lib/eval-types";

export const Route = createFileRoute("/review")({
  head: () => ({
    meta: [
      { title: "标注队列 | Maimai 评测运营平台" },
      {
        name: "description",
        content: "按快速模式或独立模式标注会话：填写回答质量、执行质量、人工结论，提交后自动比对人机结果。",
      },
      { property: "og:title", content: "标注队列 | Maimai 评测运营平台" },
      {
        property: "og:description",
        content: "按快速模式或独立模式标注会话，提交后自动比对人机结果并沉淀到评测数据集。",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ReviewWorkbenchPage,
});

const MODE_KEY = "maimai_eval_annotation_mode";

function ReviewWorkbenchPage() {
  const translate = useServerFn(translateConversation);
  const [translatingId, setTranslatingId] = useState("");
  const [translationError, setTranslationError] = useState("");
  const { records: allRecords, updateRecord } = useEvalStore();
  const records = allRecords.filter(isQueued);
  const [statusFilter, setStatusFilter] = useState<"全部" | "待复核" | "已复核">("全部");
  const [selectedId, setSelectedId] = useState<string>(records[0]?.id ?? "");
  const [showThinking, setShowThinking] = useState(false);
  const [conversationLanguage, setConversationLanguage] = useState<"原文" | "中文翻译">("原文");
  const [executionScores, setExecutionScores] = useState<Partial<ExecutionScores>>(() => initializeExecutionScores());

  // Form state for independent human scoring
  const [scores, setScores] = useState<Partial<FiveDimScores>>({});
  const [conclusion, setConclusion] = useState<EvalConclusion | "">("");
  const [materialSufficient, setMaterialSufficient] = useState<boolean>(true);
  const [missingType, setMissingType] = useState<MissingContentType>("缺硬件资料/APP用户手册");
  const [failReason, setFailReason] = useState("");
  const [queueMode, setQueueMode] = useState<AnnotationMode>("独立模式");
  const [confirmEdit, setConfirmEdit] = useState(false);

  useEffect(() => {
    if (window.localStorage.getItem(MODE_KEY) === "快速模式") setQueueMode("快速模式");
  }, []);

  const filtered = records.filter((r) =>
    statusFilter === "全部" ? true : r.reviewStatus === statusFilter,
  );
  const current = records.find((r) => r.id === selectedId) ?? filtered[0] ?? records[0];

  useEffect(() => {
    if (!current) return;
    setSelectedId(current.id);
    setScores(current.reviewDraft?.scores ?? current.humanScores ?? {});
    setExecutionScores(initializeExecutionScores(current.reviewDraft?.executionScores ?? current.humanExecutionScores));
    setConclusion(current.reviewDraft?.conclusion ?? current.humanConclusion ?? "");
    setMaterialSufficient(
      current.reviewDraft?.materialSufficient ?? current.materialSufficient ?? true,
    );
    setMissingType(
      current.reviewDraft?.missingType ?? current.missingType ?? "缺硬件资料/APP用户手册",
    );
    setFailReason(current.reviewDraft?.failReason ?? current.humanFailReason ?? "");
    setShowThinking(false);
  }, [current?.id]);

  // 快速模式下机评对标注人可见：记下来，这条会话之后不能再算作独立标注。
  const revealId = current && current.reviewStatus !== "已复核" && queueMode === "快速模式" && !current.machineRevealed ? current.id : "";
  useEffect(() => {
    if (revealId) updateRecord(revealId, { machineRevealed: true });
  }, [revealId, updateRecord]);

  if (!current) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center text-center">
        <div className="rounded-xl border border-dashed border-border bg-card p-8">
          <h2 className="text-base font-semibold text-foreground">暂无待标注会话</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {allRecords.length
              ? "标注队列只放抽样选中的会话。请到评测运营总览的「全量机评明细」手动勾选，或使用自动抽样加入队列。"
              : "请上传评测表（支持 .xlsx / .xls / .csv），再从全量机评明细中抽样加入标注队列。"}
          </p>
          <div className="mt-5 flex justify-center">
            {allRecords.length ? (
              <Button asChild><Link to="/">去全量机评明细抽样</Link></Button>
            ) : (
              <UploadReviewButton size="default" label="上传评测表 (.xlsx / .csv)" />
            )}
          </div>
        </div>
      </div>
    );
  }

  const scoreScale = current.reviewDraft?.scoreScale ?? current.humanScoreScale ?? 5;
  const filledScores = completeScores(scores, scoreScale);
  const liveTotal = filledScores ? calcWeightedScore(filledScores, scoreScale) : undefined;
  const executionTotal = calcExecutionScore(executionScores, scoreScale);
  const chinese = conversationLanguage === "中文翻译";
  const fullConversation = chinese ? current.translatedConversation : current.originalConversation;
  const shownContext = chinese ? current.translatedContext : current.context;
  const shownQuestion = chinese ? current.translatedQuestion : current.question;
  const shownAnswer = chinese ? current.translatedAnswer : current.answer;
  const isReviewed = current.reviewStatus === "已复核";
  const recordMode = isReviewed ? current.annotationMode : pendingMode(current, queueMode);
  const machineVisible = isReviewed || recordMode === "快速模式";
  const lockedToFast = !isReviewed && queueMode === "独立模式" && Boolean(current.machineRevealed);
  const relation = recordRelation(current);
  const pendingCount = records.filter((record) => record.reviewStatus !== "已复核").length;

  function changeQueueMode(next: AnnotationMode) {
    setQueueMode(next);
    window.localStorage.setItem(MODE_KEY, next);
  }

  function goToNextPending() {
    const index = records.findIndex((record) => record.id === current?.id);
    const ordered = [...records.slice(index + 1), ...records.slice(0, index)];
    const next = ordered.find((record) => record.reviewStatus !== "已复核");
    if (next) setSelectedId(next.id);
  }

  function prefillFromMachine() {
    if (!current) return;
    const toScale = (value: number) => Math.round((value / 5) * scoreScale * 2) / 2;
    setScores({
      intent: toScale(current.machineScores.intent),
      accuracy: toScale(current.machineScores.accuracy),
      clarity: toScale(current.machineScores.clarity),
      followup: toScale(current.machineScores.followup),
      foxRelevance: toScale(current.machineScores.foxRelevance),
    });
    setConclusion(current.machineConclusion);
    if (current.machineConclusion === "不通过" && !failReason.trim()) setFailReason(current.machineFailReason);
    toast.success("已按机评结果预填，请逐项确认或修正");
  }

  function handleSaveDraft() {
    if (!current) return;
    const error = validateDraftScores({ scores, scoreScale, executionScores, conclusion, failReason, materialSufficient, missingType });
    if (error) {
      toast.error(error);
      return;
    }
    updateRecord(current.id, {
      reviewStatus: "待复核",
      reviewDraft: {
        scores,
        scoreScale,
        executionScores,
        conclusion,
        failReason: failReason.trim(),
        materialSufficient,
        missingType,
      },
    });
    toast.success("草稿已保存，尚未提交标注");
  }

  async function showChineseConversation() {
    setConversationLanguage("中文翻译");
    if (!current || translatingId || current.translatedConversation || (current.translatedQuestion && current.translatedAnswer)) return;
    const id = current.id;
    const text = current.originalConversation || [
      current.context ? `同会话前文上下文：\n${current.context}` : "",
      `用户：\n${current.question}`,
      current.thinking ? `思考过程与工具链路：\n${current.thinking}` : "",
      `助手：\n${current.answer}`,
    ].filter(Boolean).join("\n\n");
    setTranslatingId(id);
    setTranslationError("");
    try {
      const result = await translate({ data: { text } });
      if (result.error) setTranslationError(result.error);
      else updateRecord(id, { translatedConversation: result.text });
    } catch {
      setTranslationError("翻译暂时未完成，请稍后重试，原文和评分已保留。");
    } finally {
      setTranslatingId("");
    }
  }

  function handleSubmitHumanReview(confirmed = false) {
    if (!current) return;
    const error = validateReview({
      scores,
      scoreScale,
      executionScores,
      conclusion,
      failReason,
      materialSufficient,
      missingType,
    });
    if (error) {
      toast.error(error);
      return;
    }
    if (!filledScores || liveTotal === undefined || !conclusion) return;
    // 独立标注提交后机评已可见，再修改就不再是独立判断。
    if (isReviewed && current.annotationMode === "独立模式" && !confirmed) {
      setConfirmEdit(true);
      return;
    }
    const patch = {
      annotationMode: isReviewed ? ("快速模式" as const) : (recordMode ?? "独立模式"),
      reviewStatus: "已复核" as const,
      humanScores: filledScores,
      humanScoreScale: scoreScale,
      humanExecutionScores: executionScores,
      ...(executionTotal !== undefined ? { humanExecutionTotal: executionTotal } : {}),
      humanTotal: liveTotal,
      humanConclusion: conclusion,
      humanFailReason: failReason.trim(),
      materialSufficient,
      ...(materialSufficient ? {} : { missingType }),
    };
    updateRecord(current.id, patch);

    toast.success(`已提交 · 人机关系：${conclusion === current.machineConclusion ? (conclusion === "通过" ? "正确放行" : "正确识别") : conclusion === "通过" ? "误判" : "漏判"}`);
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm">
          <span className="font-semibold">会话人工标注</span>
          <Badge variant="secondary">
            已标注 {records.length - pendingCount} / {records.length}
          </Badge>
        </div>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 sm:justify-center">
          <div className="flex rounded-lg bg-muted p-1" role="group" aria-label="人工标注模式">
            {(["独立模式", "快速模式"] as const).map((item) => (
              <Button key={item} type="button" size="sm" variant={queueMode === item ? "secondary" : "ghost"} className="h-7 px-3 text-xs" aria-pressed={queueMode === item} onClick={() => changeQueueMode(item)}>{item}</Button>
            ))}
          </div>
          <span className="text-[11px] text-muted-foreground">
            {queueMode === "独立模式" ? "提交前隐藏机评，结果用于校准评测器" : "可见机评并可预填，用于快速沉淀好坏案例"}
          </span>
        </div>
        <Button variant="outline" size="sm" onClick={() => downloadReviewWorkbook(records)}>
          <Download className="mr-1.5 h-4 w-4" />
          导出已填写表
        </Button>
      </div>
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left Queue */}
        <Card className="flex max-h-64 min-w-0 flex-col lg:col-span-12 xl:col-span-2 xl:max-h-none xl:h-[calc(100vh-7.5rem)]">
          <CardHeader className="space-y-2.5 border-b border-border p-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-semibold">标注队列</CardTitle>
              <Badge variant="secondary" className="font-mono text-xs">
                {filtered.length} 条
              </Badge>
            </div>
            <div className="grid grid-cols-3 gap-1 rounded-md bg-muted p-1">
              {(["全部", "待复核", "已复核"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`whitespace-nowrap rounded px-1 py-1 text-[11px] font-medium transition-colors ${
                    statusFilter === tab
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {tab === "全部" ? "全部" : tab === "待复核" ? "待标注" : "已标注"}
                </button>
              ))}
            </div>
          </CardHeader>
          <ScrollArea className="flex-1">
            <div className="divide-y divide-border">
              {filtered.map((item) => {
                const active = item.id === current.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={`w-full p-3 text-left transition-colors ${
                      active ? "bg-accent/70" : "hover:bg-muted/50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-muted-foreground">
                        #{item.seq}
                      </span>
                      <div className="flex items-center gap-1">
                        <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                          {item.country}
                        </Badge>
                        <Badge
                          variant={item.reviewStatus === "已复核" ? "default" : "secondary"}
                          className="px-1.5 py-0 text-[10px]"
                        >
                          {item.reviewStatus === "已复核" ? "已标注" : "待标注"}
                        </Badge>
                      </div>
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-xs font-medium text-foreground">
                      {item.question}
                    </p>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
                      <span className="flex min-w-0 items-center gap-1"><span className="truncate">{item.scenario}</span>{item.reviewStatus === "已复核" && <RelationBadge relation={recordRelation(item)} />}</span>
                      <span className="flex items-center gap-1">
                        {item.userFeedback === "点踩" && (
                          <ThumbsDown className="h-3 w-3 text-destructive" />
                        )}
                        {item.userFeedback === "点赞" && (
                          <ThumbsUp className="h-3 w-3 text-success" />
                        )}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </ScrollArea>
        </Card>

        {/* Center Conversation Inspector */}
        <Card className="flex min-w-0 flex-col lg:col-span-6 xl:col-span-5 lg:h-[calc(100vh-7.5rem)]">
          <CardHeader className="border-b border-border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-semibold text-primary">{current.id}</span>
                <Badge variant="secondary">{current.scenario}</Badge>
                <Badge variant="outline">{current.country}</Badge>
                {current.isVoice !== "否" && (
                  <Badge variant="outline" className="gap-1">
                    <Mic className="h-3 w-3" /> 语音
                  </Badge>
                )}
              </div>
              <span className="font-mono text-xs text-muted-foreground">{current.date}</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span>电站：{current.plantName}</span>
              <span>
                工具：{current.toolName} ({current.toolSuccess})
              </span>
              <span>用户反馈：{current.userFeedback}</span>
            </div>
          </CardHeader>
          <div className="flex gap-2 border-b border-border px-4 py-3" aria-label="会话语言">
            {(["原文", "中文翻译"] as const).map((language) => (
              <Button key={language} variant={conversationLanguage === language ? "secondary" : "ghost"} size="sm"
                aria-pressed={conversationLanguage === language} onClick={() => language === "中文翻译" ? void showChineseConversation() : setConversationLanguage(language)}>
                {language === "原文" ? "原文对话记录" : "中文翻译对话记录"}
              </Button>
            ))}
          </div>
          <ScrollArea className="flex-1 p-4">
            <div className="space-y-4 break-words">
              {chinese && translatingId === current.id && <div role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="h-4 w-4 animate-spin motion-reduce:animate-none" />正在翻译为中文…</div>}
              {chinese && !fullConversation && translatingId !== current.id && !(current.translatedQuestion && current.translatedAnswer) && (
                <div className="space-y-2">
                  {translationError && <p role="alert" className="text-xs text-destructive">{translationError}</p>}
                  <Button size="sm" variant="outline" onClick={() => void showChineseConversation()} disabled={Boolean(translatingId)}><Languages className="h-4 w-4" />翻译为中文</Button>
                </div>
              )}
              <ConversationTranscript
                conversation={fullConversation}
                context={shownContext}
                question={shownQuestion}
                answer={shownAnswer}
                emptyContext={chinese ? "未提供上下文中文译文" : "无前文上下文"}
                emptyQuestion={chinese ? "未提供问题中文译文" : "未提供用户提问"}
                emptyAnswer={chinese ? "未提供回答中文译文" : "未提供最终回答"}
                thinking={
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => setShowThinking((value) => !value)}
                      aria-expanded={showThinking}
                      className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
                    >
                      Maimai 思考过程与工具链路
                      {showThinking ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                    {showThinking && (
                      <div className="mt-2 whitespace-pre-wrap rounded-lg border border-dashed border-border bg-muted/30 p-3 font-mono text-[11px] leading-relaxed text-muted-foreground">
                        {current.thinking || "未提供思考过程与工具链路"}
                      </div>
                    )}
                  </div>
                }
              />
            </div>
          </ScrollArea>
        </Card>

        {/* Right Scoring & Comparison Panel */}
        <Card className="flex min-w-0 flex-col lg:col-span-6 xl:col-span-5 lg:h-[calc(100vh-7.5rem)]">
          <CardHeader className="border-b border-border p-4">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-semibold">人工填写</CardTitle>
              <div className="flex items-baseline gap-1">
                <span className="font-mono text-xl font-bold tabular-nums text-primary">
                  {liveTotal ?? "—"}
                </span>
                <span className="text-xs text-muted-foreground">/ 100</span>
              </div>
            </div>
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span className="flex items-center gap-1.5">回答质量 · 执行质量 <ModeBadge mode={recordMode} /></span>
              <span>{current.reviewDraft ? "已保存草稿" : isReviewed ? "已标注" : "待填写"}</span>
            </div>
          </CardHeader>
          <ScrollArea className="flex-1 p-4">
            <div className="space-y-4">
              {isReviewed && relation && (
                <section className="space-y-2.5 rounded-lg border border-border bg-muted/40 p-3" aria-label="人机比对结果">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs"><span className="font-semibold">人机比对</span><RelationBadge relation={relation} /></div>
                    {pendingCount > 0 && <Button size="sm" variant="outline" className="h-7 text-xs" onClick={goToNextPending}>下一条待标注<ArrowRight className="ml-1 h-3.5 w-3.5" /></Button>}
                  </div>
                  <p className="text-[11px] text-muted-foreground">人工 {current.humanConclusion} · 机评 {current.machineConclusion}。已自动归入：</p>
                  <PlacementChips record={current} />
                </section>
              )}
              {!machineVisible && (
                <div className="flex items-start gap-2 rounded-lg border border-dashed border-border p-3 text-[11px] text-muted-foreground" role="note">
                  <EyeOff className="mt-0.5 h-3.5 w-3.5 shrink-0" />独立模式：提交前不显示机评结论和理由，提交后自动比对。
                </div>
              )}
              {machineVisible && (
                <section className="space-y-2.5 rounded-lg border border-border bg-card p-3" aria-label="机器评测结果">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold">机器评测</span>
                      <Badge variant="secondary" className={current.machineConclusion === "通过" ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"}>{current.machineConclusion}</Badge>
                      <span className="font-mono text-muted-foreground">{current.machineTotal} / 100</span>
                    </div>
                    {!isReviewed && <Button size="sm" variant="outline" className="h-7 text-xs" onClick={prefillFromMachine}><Wand2 className="mr-1 h-3.5 w-3.5" />按机评预填</Button>}
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[11px] text-muted-foreground">
                    {DIMENSION_META.map((dimension) => <span key={dimension.key}>{dimension.label} {current.machineScores[dimension.key]}/5</span>)}
                  </div>
                  <p className="whitespace-pre-wrap break-words text-[11px] leading-5 text-muted-foreground"><span className="font-medium text-foreground">机评理由：</span>{current.machineFailReason || "评测表未填写"}</p>
                  {lockedToFast && <p className="text-[11px] text-warning-foreground">这条会话已在快速模式下看过机评，只能按快速模式提交，不进入评测器校准集。</p>}
                </section>
              )}
              <ReviewScoreFields title="回答质量" dimensions={DIMENSION_META} scores={scores} scale={scoreScale} total={liveTotal}
                onChange={(key, value) => setScores((previous) => {
                  const next = { ...previous };
                  if (typeof value === "number") next[key] = value;
                  else delete next[key];
                  return next;
                })} />
              <ReviewScoreFields title="执行质量" dimensions={EXECUTION_META} scores={executionScores} scale={scoreScale} total={executionTotal} execution
                onChange={(key, value) => setExecutionScores((previous) => {
                  const next = { ...previous };
                  if (value === undefined) delete next[key];
                  else next[key] = value;
                  return next;
                })} />

              {/* Conclusion & Material Check */}
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="space-y-1.5">
                  <Label className="text-xs">人工评分结论</Label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(["通过", "不通过"] as const).map((c) => (
                      <Button
                        key={c}
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`人工结论${c}`}
                        aria-pressed={conclusion === c}
                        onClick={() => setConclusion(c)}
                        className={`h-8 px-1 text-xs font-medium ${
                          conclusion === c
                            ? c === "通过"
                              ? "border-success bg-success text-success-foreground"
                              : "border-destructive bg-destructive text-destructive-foreground"
                            : "border-border bg-card text-foreground hover:bg-muted"
                        }`}
                      >
                        {c}
                      </Button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">资料/能力是否足够？</Label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { label: "足够", val: true },
                      { label: "不足", val: false },
                    ].map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setMaterialSufficient(opt.val)}
                        className={`rounded-md border py-1.5 text-xs font-medium transition-colors ${
                          materialSufficient === opt.val
                            ? "border-primary bg-accent text-accent-foreground"
                            : "border-border bg-card text-foreground hover:bg-muted"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {!materialSufficient && (
                <div className="space-y-1.5 rounded-md border border-warning/40 bg-warning/10 p-3">
                  <Label className="text-xs font-semibold">缺失内容类型</Label>
                  <Select
                    value={missingType}
                    onValueChange={(v) => setMissingType(v as MissingContentType)}
                  >
                    <SelectTrigger className="h-8 bg-card text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="缺硬件资料/APP用户手册">
                        缺硬件资料/APP用户手册 → AI文档工程师
                      </SelectItem>
                      <SelectItem value="缺FAQ或SOP">缺FAQ或SOP → AI文档工程师</SelectItem>
                      <SelectItem value="缺工具/进阶能力">缺工具/进阶能力 → 产品</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="human-fail-reason" className="text-xs">
                  不通过原因 / 标注备注
                </Label>
                <Textarea
                  id="human-fail-reason"
                  value={failReason}
                  onChange={(e) => setFailReason(e.target.value)}
                  placeholder="若不通过，请说明具体问题（如上下文断层、缺型号手册、工具调用失败）"
                  rows={2}
                  className="text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Button onClick={handleSaveDraft} variant="outline" size="sm">
                  <Save className="mr-1.5 h-3.5 w-3.5" />
                  保存草稿
                </Button>
                <Button onClick={() => handleSubmitHumanReview()} size="sm">
                  <Send className="mr-1.5 h-3.5 w-3.5" />
                  {isReviewed ? "更新人工标注" : "提交人工标注"}
                </Button>
              </div>


            </div>
          </ScrollArea>
        </Card>
      </div>
      <AlertDialog open={confirmEdit} onOpenChange={setConfirmEdit}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>修改独立标注？</AlertDialogTitle>
            <AlertDialogDescription>提交后你已经看到机评结果。修改后这条会话将改记为快速模式，并移出评测器校准集。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>保持不变</AlertDialogCancel>
            <AlertDialogAction onClick={() => handleSubmitHumanReview(true)}>确认修改</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
