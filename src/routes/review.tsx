import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Mic,
  ThumbsDown,
  ThumbsUp,
  BookMarked,
  Send,
  Save,
  Download,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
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
import { completeScores, validateReview } from "@/lib/eval-review";
import { downloadReviewWorkbook } from "@/lib/eval-export";
import {
  DIMENSION_META,
  calcWeightedScore,
  hasDivergence,
  type DivergenceReason,
  type EvalConclusion,
  type FiveDimScores,
  type MissingContentType,
} from "@/lib/eval-types";

export const Route = createFileRoute("/review")({
  head: () => ({
    meta: [
      { title: "人工复核工作台 | Maimai 线上问题人工评测运营工作台" },
      {
        name: "description",
        content: "独立五维度人工打分、资料能力缺口分流、人机对照与案例沉淀。",
      },
      { property: "og:title", content: "人工复核工作台 | Maimai 线上问题人工评测运营工作台" },
      {
        property: "og:description",
        content: "独立五维度人工打分、资料能力缺口分流、人机对照与案例沉淀。",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ReviewWorkbenchPage,
});

function ReviewWorkbenchPage() {
  const { records, updateRecord, upsertIssueForRecord } = useEvalStore();
  const [statusFilter, setStatusFilter] = useState<"全部" | "待复核" | "已复核">("全部");
  const [selectedId, setSelectedId] = useState<string>(records[0]?.id ?? "");
  const [showThinking, setShowThinking] = useState(false);

  // Form state for independent human scoring
  const [scores, setScores] = useState<Partial<FiveDimScores>>({});
  const [conclusion, setConclusion] = useState<EvalConclusion | "">("");
  const [materialSufficient, setMaterialSufficient] = useState<boolean>(true);
  const [missingType, setMissingType] = useState<MissingContentType>("缺硬件资料/APP用户手册");
  const [failReason, setFailReason] = useState("");

  // Post-review comparison & case curation state
  const [divReason, setDivReason] = useState<DivergenceReason>("机评误判");
  const [badWhy, setBadWhy] = useState("");
  const [badImprove, setBadImprove] = useState("");

  const filtered = records.filter((r) =>
    statusFilter === "全部" ? true : r.reviewStatus === statusFilter,
  );
  const current = records.find((r) => r.id === selectedId) ?? filtered[0] ?? records[0];

  useEffect(() => {
    if (!current) return;
    setSelectedId(current.id);
    setScores(current.reviewDraft?.scores ?? current.humanScores ?? {});
    setConclusion(current.reviewDraft?.conclusion ?? current.humanConclusion ?? "");
    setMaterialSufficient(
      current.reviewDraft?.materialSufficient ?? current.materialSufficient ?? true,
    );
    setMissingType(
      current.reviewDraft?.missingType ?? current.missingType ?? "缺硬件资料/APP用户手册",
    );
    setFailReason(current.reviewDraft?.failReason ?? current.humanFailReason ?? "");
    setDivReason(current.divergenceReason ?? "机评误判");
    setBadWhy(current.badCaseWhy ?? "");
    setBadImprove(current.badCaseHowToImprove ?? "");
    setShowThinking(false);
  }, [current?.id]);

  if (!current) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center text-center">
        <div className="rounded-xl border border-dashed border-border bg-card p-8">
          <h2 className="text-base font-semibold text-foreground">暂无待人工复核记录</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            请上传每日待人工复核表（支持 .xlsx / .xls /
            .csv），系统将自动解析问题、上下文、思考过程与答案。
          </p>
          <div className="mt-5 flex justify-center">
            <UploadReviewButton size="default" label="上传待复核表 (.xlsx / .csv)" />
          </div>
        </div>
      </div>
    );
  }

  const filledScores = completeScores(scores);
  const liveTotal = filledScores ? calcWeightedScore(filledScores) : undefined;
  const isReviewed = current.reviewStatus === "已复核";

  function handleSaveDraft() {
    if (!current) return;
    if (Object.values(scores).some((value) => !Number.isFinite(value) || value < 0 || value > 5)) {
      toast.error("人工分数须在 0—5 分之间");
      return;
    }
    updateRecord(current.id, {
      reviewStatus: "待复核",
      reviewDraft: {
        scores,
        conclusion,
        failReason: failReason.trim(),
        materialSufficient,
        missingType,
      },
    });
    toast.success("草稿已保存，尚未提交复核");
  }

  function handleSubmitHumanReview() {
    if (!current) return;
    const error = validateReview({
      scores,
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
    const div = hasDivergence(
      conclusion,
      current.machineConclusion,
      liveTotal,
      current.machineTotal,
    );
    const patch = {
      reviewStatus: "已复核" as const,
      humanScores: filledScores,
      humanTotal: liveTotal,
      humanConclusion: conclusion,
      humanFailReason: failReason.trim(),
      materialSufficient,
      ...(materialSufficient ? {} : { missingType }),
      hasDivergence: div,
      finalConclusion: conclusion,
      finalScore: liveTotal,
      divergenceResolved: !div,
    };
    updateRecord(current.id, patch);

    if (!materialSufficient || conclusion === "不通过") {
      upsertIssueForRecord({ ...current, ...patch });
    }

    if (div) {
      toast.warning("已提交独立人工评分，检测到人机分歧，请在下方确认分歧原因");
    } else {
      toast.success("已提交独立人工评分，人机结论一致！");
    }
  }

  function handleSaveDivergence() {
    if (!current) return;
    updateRecord(current.id, {
      divergenceReason: divReason,
      divergenceResolved: true,
    });
    toast.success(`已记录分歧原因：${divReason}`);
  }

  function handleCurateCase(pool: "优秀案例" | "差案例库") {
    if (!current) return;
    if (pool === "差案例库" && (!badWhy.trim() || !badImprove.trim())) {
      toast.error("沉淀至差案例库需填写「为什么差」和「怎样才算好」");
      return;
    }
    updateRecord(current.id, {
      casePool: pool,
      ...(pool === "优秀案例"
        ? { addedToGolden: true }
        : {
            badCaseWhy: badWhy.trim(),
            badCaseHowToImprove: badImprove.trim(),
            addedToRegression: true,
          }),
    });
    toast.success(
      pool === "优秀案例" ? "已沉淀至优秀案例（黄金评测集）" : "已沉淀至差案例库并加入回归测试集",
    );
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm">
          <span className="font-semibold">人工与 AI 评分</span>
          <Badge variant="secondary">
            已复核 {records.filter((record) => record.reviewStatus === "已复核").length} /{" "}
            {records.length}
          </Badge>
        </div>
        <Button variant="outline" size="sm" onClick={() => downloadReviewWorkbook(records)}>
          <Download className="mr-1.5 h-4 w-4" />
          导出已填写表
        </Button>
      </div>
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left Queue */}
        <Card className="flex flex-col lg:col-span-3 lg:h-[calc(100vh-7.5rem)]">
          <CardHeader className="space-y-2.5 border-b border-border p-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-semibold">抽样复核队列</CardTitle>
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
                  className={`rounded px-2 py-1 text-xs font-medium transition-colors ${
                    statusFilter === tab
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {tab}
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
                          {item.reviewStatus}
                        </Badge>
                      </div>
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-xs font-medium text-foreground">
                      {item.question}
                    </p>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
                      <span className="truncate">{item.scenario}</span>
                      <span className="flex items-center gap-1">
                        {item.userFeedback === "点踩" && (
                          <ThumbsDown className="h-3 w-3 text-destructive" />
                        )}
                        {item.userFeedback === "点赞" && (
                          <ThumbsUp className="h-3 w-3 text-success" />
                        )}
                        {item.hasDivergence && <AlertTriangle className="h-3 w-3 text-warning" />}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </ScrollArea>
        </Card>

        {/* Center Conversation Inspector */}
        <Card className="flex flex-col lg:col-span-5 lg:h-[calc(100vh-7.5rem)]">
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
          <ScrollArea className="flex-1 p-4">
            <div className="space-y-4">
              {/* Context */}
              <div>
                <div className="mb-1.5 text-xs font-semibold text-muted-foreground">
                  同会话前文上下文
                </div>
                <div className="rounded-md border border-border bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground whitespace-pre-wrap">
                  {current.context || "无前文上下文"}
                </div>
              </div>

              {/* User Question */}
              <div>
                <div className="mb-1.5 text-xs font-semibold text-foreground">当前用户提问</div>
                <div className="rounded-md border border-primary/25 bg-accent/40 p-3 text-sm font-medium text-foreground">
                  {current.question}
                </div>
              </div>

              {/* Thinking Process */}
              <div>
                <button
                  type="button"
                  onClick={() => setShowThinking((v) => !v)}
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
                  <div className="mt-1.5 rounded-md border border-dashed border-border bg-muted/30 p-3 font-mono text-[11px] leading-relaxed text-muted-foreground whitespace-pre-wrap">
                    {current.thinking}
                  </div>
                )}
              </div>

              {/* AI Answer */}
              <div>
                <div className="mb-1.5 text-xs font-semibold text-foreground">Maimai 最终回答</div>
                <div className="rounded-md border border-border bg-card p-3.5 text-sm leading-relaxed text-foreground whitespace-pre-wrap">
                  {current.answer}
                </div>
              </div>
            </div>
          </ScrollArea>
        </Card>

        {/* Right Scoring & Comparison Panel */}
        <Card className="flex flex-col lg:col-span-4 lg:h-[calc(100vh-7.5rem)]">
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
              <span>回答质量人工评分（100分）</span>
              <span>{current.reviewDraft ? "已保存草稿" : isReviewed ? "已复核" : "待填写"}</span>
            </div>
          </CardHeader>
          <ScrollArea className="flex-1 p-4">
            <div className="space-y-4">
              {/* Machine evaluation imported with the daily review sheet */}
              <section className="space-y-3 rounded-md border border-border bg-muted/30 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-foreground">机评结果</div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">
                      来自本次上传的待复核表
                    </div>
                  </div>
                  <Badge variant={current.machineConclusion === "通过" ? "default" : "destructive"}>
                    {current.machineConclusion}
                  </Badge>
                </div>

                <div className="flex items-baseline gap-1">
                  <span className="font-mono text-2xl font-bold tabular-nums text-foreground">
                    {current.machineTotal}
                  </span>
                  <span className="text-xs text-muted-foreground">/ 100（加权总分）</span>
                </div>

                <div className="grid grid-cols-2 gap-x-3 gap-y-2 border-t border-border pt-3">
                  {DIMENSION_META.map((dim) => (
                    <div
                      key={dim.key}
                      className="flex items-center justify-between gap-2 text-[11px]"
                    >
                      <span className="text-muted-foreground">{dim.label}</span>
                      <span className="shrink-0 font-mono font-semibold tabular-nums text-foreground">
                        {current.machineScores[dim.key]} / 5
                      </span>
                    </div>
                  ))}
                </div>

                <div className="rounded-md bg-card p-2.5 text-[11px] leading-relaxed">
                  <span className="font-medium text-foreground">机评不通过理由：</span>
                  <span className="text-muted-foreground">
                    {current.machineFailReason || "待复核表未填写"}
                  </span>
                </div>
              </section>

              {/* Five Dimensions */}
              <div className="space-y-3 border-t border-border pt-4">
                {DIMENSION_META.map((dim) => (
                  <div key={dim.key} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <Label htmlFor={`human-${dim.key}`} className="font-medium text-foreground">
                        {dim.label}{" "}
                        <span className="font-mono text-muted-foreground">({dim.weightLabel})</span>
                      </Label>
                      <Input
                        id={`human-${dim.key}`}
                        aria-label={`人工${dim.label}`}
                        type="number"
                        min={0}
                        max={5}
                        step={0.5}
                        value={scores[dim.key] ?? ""}
                        placeholder="—"
                        className="h-8 w-20 shrink-0 text-center font-mono text-xs"
                        onChange={(event) => {
                          const value = event.target.value;
                          setScores((previous) => {
                            const next = { ...previous };
                            if (value === "") delete next[dim.key];
                            else next[dim.key] = Number(value);
                            return next;
                          });
                        }}
                      />
                    </div>
                    <div className="grid grid-cols-6 gap-1">
                      {[0, 1, 2, 3, 4, 5].map((val) => (
                        <Button
                          key={val}
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-label={`人工${dim.label} ${val}分`}
                          aria-pressed={scores[dim.key] === val}
                          onClick={() => setScores((prev) => ({ ...prev, [dim.key]: val }))}
                          className={`h-7 px-0 font-mono text-xs ${
                            scores[dim.key] === val
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-card text-foreground hover:bg-muted"
                          }`}
                        >
                          {val}
                        </Button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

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
                  <Label className="text-xs font-semibold">缺失内容分流（自动生成闭环工单）</Label>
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
                  不通过原因 / 复核备注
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
                <Button onClick={handleSubmitHumanReview} size="sm">
                  <Send className="mr-1.5 h-3.5 w-3.5" />
                  {isReviewed ? "更新人工复核" : "提交人工复核"}
                </Button>
              </div>

              {/* Unlocked Machine Comparison */}
              {isReviewed && (
                <div className="space-y-3 border-t border-border pt-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-foreground">人机对照结果</span>
                    {current.hasDivergence ? (
                      <Badge variant="destructive" className="gap-1 text-[11px]">
                        <AlertTriangle className="h-3 w-3" /> 存在分歧
                      </Badge>
                    ) : (
                      <Badge className="gap-1 bg-success text-[11px] text-success-foreground">
                        <CheckCircle2 className="h-3 w-3" /> 人机一致
                      </Badge>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 rounded-md bg-muted/50 p-2.5 text-xs">
                    <div>
                      <div className="text-muted-foreground">人工评分 / 结论</div>
                      <div className="mt-0.5 font-mono font-semibold text-foreground">
                        {current.humanTotal} 分 · {current.humanConclusion}
                      </div>
                    </div>
                    <div>
                      <div className="text-muted-foreground">机评评分 / 结论</div>
                      <div className="mt-0.5 font-mono font-semibold text-foreground">
                        {current.machineTotal} 分 · {current.machineConclusion}
                      </div>
                    </div>
                  </div>

                  {current.machineFailReason && (
                    <p className="text-[11px] text-muted-foreground">
                      机评不通过原因：{current.machineFailReason}
                    </p>
                  )}

                  {current.hasDivergence && (
                    <div className="space-y-2 rounded-md border border-warning/40 bg-warning/10 p-3">
                      <Label className="text-xs font-semibold">记录分歧原因</Label>
                      <div className="flex gap-2">
                        <Select
                          value={divReason}
                          onValueChange={(v) => setDivReason(v as DivergenceReason)}
                        >
                          <SelectTrigger className="h-8 bg-card text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="人工误判">人工误判</SelectItem>
                            <SelectItem value="机评误判">机评误判</SelectItem>
                            <SelectItem value="标准不清">标准不清</SelectItem>
                            <SelectItem value="资料缺失">资料缺失</SelectItem>
                          </SelectContent>
                        </Select>
                        <Button
                          size="sm"
                          variant="secondary"
                          className="h-8 shrink-0"
                          onClick={handleSaveDivergence}
                        >
                          确认归因
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Case Curation */}
                  <div className="space-y-2 rounded-md border border-border p-3">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-xs font-semibold">
                        <BookMarked className="h-3.5 w-3.5 text-primary" /> 沉淀至好坏案例集
                      </span>
                      {current.casePool && (
                        <Badge variant="outline" className="text-[10px]">
                          已入库：{current.casePool}
                        </Badge>
                      )}
                    </div>
                    {conclusion === "不通过" ? (
                      <div className="space-y-2">
                        <Textarea
                          value={badWhy}
                          onChange={(e) => setBadWhy(e.target.value)}
                          placeholder="为什么差？（简述核心缺陷）"
                          rows={2}
                          className="text-xs"
                        />
                        <Textarea
                          value={badImprove}
                          onChange={(e) => setBadImprove(e.target.value)}
                          placeholder="怎样才算好？（期望的理想回答或处理方式）"
                          rows={2}
                          className="text-xs"
                        />
                        <Button
                          size="sm"
                          variant="destructive"
                          className="w-full"
                          onClick={() => handleCurateCase("差案例库")}
                        >
                          <XCircle className="mr-1.5 h-3.5 w-3.5" />
                          收入差案例库并加入回归测试集
                        </Button>
                      </div>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        className="w-full"
                        onClick={() => handleCurateCase("优秀案例")}
                      >
                        <CheckCircle2 className="mr-1.5 h-3.5 w-3.5 text-success" />
                        收入优秀案例（反哺黄金评测集）
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </ScrollArea>
        </Card>
      </div>
    </div>
  );
}
