import { useEffect, useLayoutEffect, useRef, useState } from "react";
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
  Languages,
  LoaderCircle,
  ArrowRight,
  Search,
} from "lucide-react";
import { AnnotationStatusBadge, ConclusionBadge, PlacementChips, RelationBadge, StatusBadge } from "@/components/annotation-badges";
import { AnnotationStatusFilter, type AnnotationStatusFilterValue } from "@/components/annotation-status-filter";
import { AssignQueueDialog } from "@/components/assign-queue-dialog";
import { useDemoSession } from "@/components/demo-session";
import { ALL_QUESTION_DATES, QuestionDateRangePicker } from "@/components/question-date-range";
import { SessionDetailDialog } from "@/components/session-detail-dialog";
import { canAnnotateIndependently, datasetPlacement, recordRelation } from "@/lib/eval-dataset";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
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
import { annotationStatus, isQueued, matchesQuestionDate, matchesSampleRule, SAMPLE_RULES, type SampleRule } from "@/lib/eval-sampling";
import { assigneeName, currentReviewerPatch, ownsAnnotation, queueAnnotatorName } from "@/lib/eval-operator";
import { canAssignAnnotation } from "@/lib/eval-queue";
import { HUMAN_PASS_SCORE, completeScores, validateReview, validateDraftScores, calcExecutionScore, initializeExecutionScores, humanConclusionFromScore } from "@/lib/eval-review";
import {
  DIMENSION_META,
  EXECUTION_META,
  calcWeightedScore,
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
        content: "人工标注会话：填写回答质量、执行质量、人工结论，提交后自动比对人机结果。",
      },
      { property: "og:title", content: "标注队列 | Maimai 评测运营平台" },
      {
        property: "og:description",
        content: "人工标注会话，提交后自动比对人机结果并沉淀到评测数据集。",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ReviewWorkbenchPage,
});

const countryNames = new Intl.DisplayNames("zh-CN", { type: "region", fallback: "none" });
const comparisonActionHover = "hover:bg-primary hover:text-primary-foreground";

function formatCountryName(country: string) {
  const code = country.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(code) ? countryNames.of(code) ?? country : country;
}

function ReviewWorkbenchPage() {
  const translate = useServerFn(translateConversation);
  const navigate = Route.useNavigate();
  const { operator } = useDemoSession();
  const isAdmin = operator.role === "admin";
  const [translatingId, setTranslatingId] = useState("");
  const [translationError, setTranslationError] = useState("");
  const { records: allRecords, updateRecord } = useEvalStore();
  const records = allRecords.filter(isQueued);
  const [statusFilter, setStatusFilter] = useState<AnnotationStatusFilterValue>("全部");
  const [annotatorFilter, setAnnotatorFilter] = useState<string | null>(null);
  const [ruleFilter, setRuleFilter] = useState<SampleRule | "全部">("全部");
  const [scenarioFilter, setScenarioFilter] = useState("全部");
  const [dateFilter, setDateFilter] = useState(ALL_QUESTION_DATES);
  const [questionQuery, setQuestionQuery] = useState("");
  const [workbenchOpen, setWorkbenchOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string>(records[0]?.id ?? "");
  const [showThinking, setShowThinking] = useState(false);
  const [conversationLanguage, setConversationLanguage] = useState<"原文" | "中文翻译">("原文");
  const [executionScores, setExecutionScores] = useState<Partial<ExecutionScores>>(() => initializeExecutionScores());

  // Form state for independent human scoring
  const [scores, setScores] = useState<Partial<FiveDimScores>>({});
  const [chosenConclusion, setConclusion] = useState<EvalConclusion | "">("");
  const [materialSufficient, setMaterialSufficient] = useState<boolean>(true);
  const [missingType, setMissingType] = useState<MissingContentType>("缺硬件资料/APP用户手册");
  const [failReason, setFailReason] = useState("");
  const [assignmentId, setAssignmentId] = useState<string | null>(null);
  const [detail, setDetail] = useState<{ recordId: string; section: "回归" | "校准"; trigger?: HTMLButtonElement } | null>(null);
  const comparisonRef = useRef<HTMLElement>(null);
  const submittedId = useRef<string | null>(null);
  const queueItemTrigger = useRef<HTMLButtonElement>(null);
  const queueSearchRef = useRef<HTMLInputElement>(null);
  const workbenchTitleRef = useRef<HTMLHeadingElement>(null);

  const questionKeyword = questionQuery.trim().toLocaleLowerCase();
  const matchingQuestions = questionKeyword
    ? records.filter((record) => record.question.toLocaleLowerCase().includes(questionKeyword))
    : records;
  const annotators = new Set(isAdmin ? records.map(queueAnnotatorName) : []);
  if (annotatorFilter !== null) annotators.add(annotatorFilter);
  const scenarios = new Set<string>(isAdmin ? records.map((record) => record.scenario) : []);
  if (scenarioFilter !== "全部") scenarios.add(scenarioFilter);
  const filtered = matchingQuestions.filter((record) => (statusFilter === "全部" || annotationStatus(record) === statusFilter)
    && matchesQuestionDate(record.date, dateFilter)
    && (!isAdmin || (
      (annotatorFilter === null || queueAnnotatorName(record) === annotatorFilter)
      && (ruleFilter === "全部" || matchesSampleRule(record, ruleFilter))
      && (scenarioFilter === "全部" || record.scenario === scenarioFilter)
    )));
  const current = records.find((r) => r.id === selectedId) ?? filtered[0] ?? records[0];

  useEffect(() => {
    if (!current || current.id !== submittedId.current || current.reviewStatus !== "已复核") return;
    submittedId.current = null;
    const placement = datasetPlacement(current);
    if (!placement) return;

    toast.success(`已提交 · ${placement.relation}`);
    if (placement.candidate || placement.calibration) {
      // Keep the assistant workflow first when the record needs both.
      setDetail({ recordId: current.id, section: placement.candidate ? "回归" : "校准" });
      return;
    }
    void navigate({ to: "/cases", search: { view: placement.pool, session: current.id } });
  }, [current, navigate]);

  useLayoutEffect(() => {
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
    setConversationLanguage("原文");
    setTranslationError("");
  }, [current?.id]);

  const queue = (
      <Card role="region" aria-label="标注队列" className="flex h-[min(70dvh,48rem)] w-full min-h-0 min-w-0 flex-col">
        <CardHeader className="border-b border-border p-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground" aria-live="polite">显示 {filtered.length} 条</p>
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              <div className="relative min-w-[min(100%,11rem)] flex-1 sm:w-64">
                <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input type="search" ref={queueSearchRef} aria-label="搜索当前问题" placeholder="搜索当前问题"
                  value={questionQuery} onChange={(event) => setQuestionQuery(event.target.value)} className="pl-8" />
              </div>
              <AnnotationStatusFilter value={statusFilter} onChange={setStatusFilter} />
              {isAdmin && (
                <Select value={annotatorFilter === null ? "all" : `person:${annotatorFilter}`}
                  onValueChange={(value) => setAnnotatorFilter(value === "all" ? null : value.slice("person:".length))}>
                  <SelectTrigger aria-label="标注人员筛选" className="w-36">
                    <SelectValue>{annotatorFilter ?? "标注人员"}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部人员</SelectItem>
                    {[...annotators].sort((first, second) => first.localeCompare(second, "zh-CN")).map((name) => (
                      <SelectItem key={name} value={`person:${name}`}>{name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              {isAdmin && (
                <>
                  <Select value={ruleFilter} onValueChange={(value) => setRuleFilter(SAMPLE_RULES.find((rule) => rule === value) ?? "全部")}>
                    <SelectTrigger aria-label="筛选规则" className="w-32">
                      <SelectValue>{ruleFilter === "全部" ? "筛选规则" : ruleFilter}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="全部">全部规则</SelectItem>
                      {SAMPLE_RULES.map((rule) => <SelectItem key={rule} value={rule}>{rule}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Select value={scenarioFilter} onValueChange={setScenarioFilter}>
                    <SelectTrigger aria-label="场景筛选" className="w-36">
                      <SelectValue>{scenarioFilter === "全部" ? "场景" : scenarioFilter}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="全部">全部场景</SelectItem>
                      {[...scenarios].map((scenario) => <SelectItem key={scenario} value={scenario}>{scenario}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </>
              )}
              <QuestionDateRangePicker records={records} range={dateFilter} onChange={setDateFilter} size="default" />
            </div>
          </div>
        </CardHeader>
        <ScrollArea className="min-h-0 flex-1">
          <div className="divide-y divide-border">
            {!filtered.length && (
              <div className="space-y-3 p-6 text-center text-xs text-muted-foreground">
                {records.length ? <p>没有符合筛选条件的问答</p> : operator.role === "user" ? <p>暂无分配给你的标注任务</p> : (
                  <>
                    <p>{allRecords.length ? "暂无标注任务，可先在总览选取问答并分发。" : "暂无机评记录，请先上传全量机评明细数据。"}</p>
                    {allRecords.length ? <Button asChild size="sm"><Link to="/">去全量机评明细</Link></Button> : <UploadReviewButton />}
                  </>
                )}
              </div>
            )}
            {filtered.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-haspopup="dialog"
                  onClick={(event) => {
                    setSelectedId(item.id);
                    queueItemTrigger.current = event.currentTarget;
                    setWorkbenchOpen(true);
                  }}
                  className="w-full p-3 text-left transition-colors hover:bg-primary/5 focus-visible:bg-primary/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-muted-foreground">
                      #{item.seq}
                    </span>
                    <div className="flex flex-wrap items-center justify-end gap-1">
                      <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                        {item.country}
                      </Badge>
                      <AnnotationStatusBadge record={item} />
                    </div>
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-xs font-medium text-foreground">
                    {item.question}
                  </p>
                  <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span className="flex min-w-0 items-center gap-1"><span className="truncate">{item.scenario}</span>{item.reviewStatus === "已复核" && <RelationBadge relation={recordRelation(item)} />}</span>
                    <span className="flex shrink-0 items-center gap-2 whitespace-nowrap">
                      {item.userFeedback === "点踩" && (
                        <ThumbsDown className="h-3 w-3 text-destructive" />
                      )}
                      {item.userFeedback === "点赞" && (
                        <ThumbsUp className="h-3 w-3 text-success" />
                      )}
                      {operator.role === "admin" && (
                        <span>{queueAnnotatorName(item)}</span>
                      )}
                      <span>{item.date}</span>
                    </span>
                  </div>
                </button>
            ))}
          </div>
        </ScrollArea>
      </Card>
  );

  if (!current) return queue;

  const scoreScale = current.reviewDraft?.scoreScale ?? current.humanScoreScale ?? 5;
  const filledScores = completeScores(scores, scoreScale);
  const liveTotal = filledScores ? calcWeightedScore(filledScores, scoreScale) : undefined;
  const executionTotal = calcExecutionScore(executionScores, scoreScale);
  const chinese = conversationLanguage === "中文翻译" && Boolean(current.translatedConversation || (current.translatedQuestion && current.translatedAnswer));
  const fullConversation = chinese ? current.translatedConversation : current.originalConversation;
  const shownContext = chinese ? current.translatedContext : current.context;
  const shownQuestion = chinese ? current.translatedQuestion : current.question;
  const shownAnswer = chinese ? current.translatedAnswer : current.answer;
  const isReviewed = current.reviewStatus === "已复核";
  const machineVisible = isReviewed;
  const canAnnotate = canAnnotateIndependently(current) && ownsAnnotation(current, operator);
  const scoreConclusion = canAnnotate ? humanConclusionFromScore(liveTotal) : undefined;
  const conclusion = isReviewed ? current.humanConclusion ?? "" : scoreConclusion ?? chosenConclusion;
  const relation = recordRelation(current);
  const placement = datasetPlacement(current);

  function goToNextPending() {
    const index = records.findIndex((record) => record.id === current?.id);
    const ordered = [...records.slice(index + 1), ...records.slice(0, index)];
    const next = ordered.find((record) => canAnnotateIndependently(record) && ownsAnnotation(record, operator));
    if (next) setSelectedId(next.id);
  }

  function handleSaveDraft() {
    if (!current || !canAnnotate) return;
    const error = validateDraftScores({ scores, scoreScale, executionScores, conclusion, failReason, materialSufficient, missingType });
    if (error) {
      toast.error(error);
      return;
    }
    const saved = updateRecord(current.id, {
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
    if (saved) toast.success("草稿已保存，尚未提交标注");
    else toast.error("会话归属已更新，请重新打开后再试");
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

  function handleSubmitHumanReview() {
    if (!current || !canAnnotate) return;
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
    const patch = {
      ...currentReviewerPatch(operator),
      annotationMode: "独立模式" as const,
      reviewStatus: "已复核" as const,
      humanScores: filledScores,
      humanScoreScale: scoreScale,
      humanExecutionScores: executionScores,
      ...(executionTotal !== undefined ? { humanExecutionTotal: executionTotal } : {}),
      humanTotal: liveTotal,
      humanConclusion: conclusion,
      humanFailReason: conclusion === "不通过" ? failReason.trim() : "",
      materialSufficient,
      ...(materialSufficient ? {} : { missingType }),
    };
    submittedId.current = current.id;
    if (!updateRecord(current.id, patch)) {
      submittedId.current = null;
      toast.error("会话归属已更新，请重新打开后再试");
    }
  }


  return (
    <div className="w-full">
      {queue}
      <Dialog open={workbenchOpen} onOpenChange={(open) => {
        setWorkbenchOpen(open);
        if (!open) {
          setDetail(null);
          setAssignmentId(null);
        }
      }}>
        <DialogContent
          className="h-[94dvh] w-[calc(100%-1.5rem)] max-w-[1440px] grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden rounded-xl p-0 sm:max-w-[1440px]"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            workbenchTitleRef.current?.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const target = queueItemTrigger.current?.isConnected ? queueItemTrigger.current : queueSearchRef.current;
            target?.focus({ preventScroll: true });
          }}
        >
          <DialogHeader className="border-b border-border px-4 py-3 pr-12 sm:text-left">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <DialogTitle ref={workbenchTitleRef} tabIndex={-1} className="text-base outline-none">人工标注工作台</DialogTitle>
              {operator.role === "admin" && canAssignAnnotation(current) && (
                <Button size="sm" variant="outline" aria-haspopup="dialog" onClick={() => setAssignmentId(current.id)}>分发标注任务</Button>
              )}
            </div>
            <DialogDescription className="sr-only">查看当前会话的对话详情并填写人工标注。</DialogDescription>
          </DialogHeader>
          <div className="min-h-0 overflow-y-auto p-3 sm:p-4">
            <div className="grid gap-4 lg:h-full lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)]">
              <Card role="region" aria-label="对话详情" className="flex h-[min(68dvh,44rem)] min-h-0 min-w-0 flex-col lg:h-auto">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
                  <span className="text-sm font-semibold">{chinese ? "对话记录（已翻译）" : "原文对话记录"}</span>
                  <Button variant="outline" size="sm" disabled={Boolean(translatingId)}
                    onClick={() => chinese ? setConversationLanguage("原文") : void showChineseConversation()}>
                    {translatingId === current.id ? <LoaderCircle className="mr-1.5 h-4 w-4 animate-spin motion-reduce:animate-none" /> : <Languages className="mr-1.5 h-4 w-4" />}
                    {translatingId === current.id ? "翻译中…" : chinese ? "查看原文" : "一键翻译"}
                  </Button>
                </div>
                <CardHeader className="border-b border-border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-primary">{current.id}</span>
                      <Badge variant="secondary">{current.scenario}</Badge>
                      <Badge variant="outline">{formatCountryName(current.country)}</Badge>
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
                <ScrollArea className="min-h-0 flex-1 p-4">
                  <div className="space-y-4 break-words">
                    {translatingId === current.id && <div role="status" className="text-sm text-muted-foreground">正在翻译为中文…</div>}
                    {translationError && !chinese && <p role="alert" className="text-xs text-destructive">{translationError}</p>}
                    <ConversationTranscript
                      record={current}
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

              <Card role="region" aria-label="人工填写" className="flex h-[min(68dvh,44rem)] min-h-0 min-w-0 flex-col lg:h-auto">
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
                    <span>回答质量 · 执行质量</span>
                    <StatusBadge label={current.reviewDraft ? "已保存草稿" : isReviewed ? "已标注" : "待填写"} tone={current.reviewDraft ? "warning" : isReviewed ? "success" : "info"} />
                  </div>
                </CardHeader>
                <ScrollArea className="min-h-0 flex-1 p-4">
                  <div className="space-y-4">
                    {isReviewed && relation && (
                      <section ref={comparisonRef} tabIndex={-1} className="space-y-2.5 rounded-lg border border-border bg-muted/40 p-3" aria-label="人机比对结果">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs"><span className="font-semibold">人机比对</span><RelationBadge relation={relation} /></div>
                          {records.some((record) => canAnnotateIndependently(record) && ownsAnnotation(record, operator)) && <Button size="sm" variant="outline" className={`h-7 ${comparisonActionHover}`} onClick={goToNextPending}>下一条待标注<ArrowRight className="ml-1 h-3.5 w-3.5" /></Button>}
                        </div>
                        <p className="text-[11px] text-muted-foreground">人工 {current.humanConclusion} · 机评 {current.machineConclusion}</p>
                        <PlacementChips record={current} />
                        <div className="flex flex-wrap gap-2">
                          {placement?.candidate ? (
                            <Button size="sm" variant="outline" className={comparisonActionHover} aria-haspopup="dialog" onClick={(event) => setDetail({ recordId: current.id, section: "回归", trigger: event.currentTarget })}>AI助手处理</Button>
                          ) : relation !== "误判" && (
                            <Button asChild size="sm" variant="outline" className={comparisonActionHover}><Link to="/cases" search={{ view: placement?.pool, session: current.id }}>查看数据集会话</Link></Button>
                          )}
                          {placement?.calibration && <Button size="sm" variant="outline" className={comparisonActionHover} aria-haspopup="dialog" onClick={(event) => setDetail({ recordId: current.id, section: "校准", trigger: event.currentTarget })}>评测器校准</Button>}
                        </div>
                      </section>
                    )}
                    {machineVisible && (
                      <section className="space-y-2.5 rounded-lg border border-border bg-card p-3" aria-label="机器评测结果">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-semibold">机器评测</span>
                            <ConclusionBadge conclusion={current.machineConclusion} />
                            <span className="font-mono text-muted-foreground">{current.machineTotal} / 100</span>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[11px] text-muted-foreground">
                          {DIMENSION_META.map((dimension) => <span key={dimension.key}>{dimension.label} {current.machineScores[dimension.key]}/5</span>)}
                        </div>
                        <p className="whitespace-pre-wrap break-words text-[11px] leading-5 text-muted-foreground"><span className="font-medium text-foreground">机评理由：</span>{current.machineFailReason || "评测表未填写"}</p>
                      </section>
                    )}
                    {!canAnnotate && <p className="text-xs text-muted-foreground">{isReviewed ? "已提交的标注仅供查看。" : !ownsAnnotation(current, operator) ? `已分配给 ${assigneeName(current.assignedOperatorId)} 填写。` : "此会话此前已看过机评，本期暂不支持继续标注，原有草稿已保留。"}</p>}
                    <fieldset disabled={!canAnnotate} className="min-w-0 space-y-4">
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

                    {/* Conclusion */}
                    <div className="pt-1">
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
                              disabled={scoreConclusion !== undefined && c !== scoreConclusion}
                              onClick={scoreConclusion ? undefined : () => setConclusion(c)}
                              data-eval-tone={c === "通过" ? "success" : "danger"}
                              className="eval-choice h-8 px-1 text-xs font-medium"
                            >
                              {c}
                            </Button>
                          ))}
                        </div>
                        {canAnnotate && <p className="text-xs text-muted-foreground">人工评分达到 {HUMAN_PASS_SCORE} 分自动判为通过，低于 {HUMAN_PASS_SCORE} 分自动判为不通过。</p>}
                      </div>

                    </div>

                    {!materialSufficient && (
                      <div className="space-y-1.5 rounded-md border border-warning/40 bg-warning/10 p-3">
                        <Label className="text-xs font-semibold">缺失内容类型</Label>
                        <Select
                          value={missingType}
                          onValueChange={(v) => setMissingType(v as MissingContentType)}
                        >
                          <SelectTrigger className="h-8 text-xs">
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

                    {conclusion === "不通过" && (
                      <div className="space-y-1.5">
                        <Label htmlFor="human-fail-reason" className="text-xs">
                          不通过原因
                        </Label>
                        <Textarea
                          id="human-fail-reason"
                          value={failReason}
                          onChange={(e) => setFailReason(e.target.value)}
                          placeholder="请说明具体问题（如上下文断层、缺型号手册、工具调用失败）"
                          rows={2}
                          className="text-xs"
                        />
                      </div>
                    )}

                    {canAnnotate && <p className="text-xs text-muted-foreground">提交后，系统按人机比对结果自动进入对应的后续流程。</p>}
                    <div className="grid grid-cols-2 gap-2">
                      <Button onClick={handleSaveDraft} variant="outline" size="sm">
                        <Save className="mr-1.5 h-3.5 w-3.5" />
                        保存草稿
                      </Button>
                      <Button onClick={() => handleSubmitHumanReview()} size="sm">
                        <Send className="mr-1.5 h-3.5 w-3.5" />
                        {isReviewed ? "已提交人工标注" : "提交人工标注"}
                      </Button>
                    </div>
                    </fieldset>

                  </div>
                </ScrollArea>
              </Card>
            </div>
          </div>
          {assignmentId === current.id && <AssignQueueDialog picks={[{ id: current.id, source: "手动添加", signals: [] }]}
            onClose={() => setAssignmentId(null)} returnFocusTo={workbenchTitleRef.current} />}
          {detail && (
            <SessionDetailDialog
              record={allRecords.find((record) => record.id === detail.recordId) ?? null}
              focusCalibration={detail.section === "校准"}
              onOpenChange={(open) => { if (!open) setDetail(null); }}
              onCloseAutoFocus={(event) => {
                const trigger = detail.trigger?.isConnected ? detail.trigger : undefined;
                const returnTarget = trigger ?? comparisonRef.current;
                if (!returnTarget) return;
                event.preventDefault();
                returnTarget.focus({ preventScroll: Boolean(trigger) });
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
