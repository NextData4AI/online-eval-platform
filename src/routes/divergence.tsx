import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { AlertTriangle, BookMarked, CheckCircle2, Target } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useEvalStore } from "@/lib/eval-store";
import { buildCaseCuration, canCurateCase } from "@/lib/eval-curation";
import { CONSISTENCY_TARGET } from "@/lib/eval-seed";
import { DIMENSION_META, EXECUTION_META, type DivergenceReason, type EvalConclusion } from "@/lib/eval-types";

export const Route = createFileRoute("/divergence")({
  head: () => ({
    meta: [
      { title: "人机分歧处理 | Maimai 线上问题人工评测运营工作台" },
      { name: "description", content: "管理人机分歧样本、售后质量咨询记录与一致率追踪。" },
      { property: "og:title", content: "人机分歧处理 | Maimai 线上问题人工评测运营工作台" },
      { property: "og:description", content: "管理人机分歧样本、售后质量咨询记录与一致率追踪。" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DivergencePage,
});

function DivergencePage() {
  const { records, updateRecord } = useEvalStore();
  const reviewed = records.filter((r) => r.reviewStatus === "已复核");
  const divergent = reviewed.filter((r) => r.hasDivergence);
  const consistentCount = reviewed.length - divergent.length;
  const consistencyRate =
    reviewed.length > 0 ? Math.round((consistentCount / reviewed.length) * 1000) / 10 : 0;

  const [notes, setNotes] = useState<Record<string, string>>({});
  const [curationId, setCurationId] = useState<string | null>(null);
  const [badWhy, setBadWhy] = useState("");
  const [badImprove, setBadImprove] = useState("");
  const curationRecord = records.find((record) => record.id === curationId);

  function openCuration(id: string) {
    const record = records.find((record) => record.id === id);
    if (!record) return;
    setBadWhy(record.badCaseWhy ?? record.humanFailReason ?? "");
    setBadImprove(record.badCaseHowToImprove ?? "");
    setCurationId(id);
  }

  function saveCuration() {
    if (!curationRecord) return;
    const patch = buildCaseCuration(curationRecord, badWhy, badImprove);
    if (typeof patch === "string") {
      toast.error(patch);
      return;
    }
    updateRecord(curationRecord.id, patch);
    setCurationId(null);
    toast.success(patch.casePool === "优秀案例" ? "已收入优秀案例并加入黄金评测集" : "已收入差案例库并加入回归测试集");
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Target className="h-4 w-4 text-primary" />
                人工/机评一致率进度
              </CardTitle>
              <CardDescription className="mt-1">
                一致率 = 无分歧数 / 总已复核案例数，达到 {CONSISTENCY_TARGET}% 后推进全量机评
              </CardDescription>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-3xl font-bold tabular-nums text-foreground">
                {consistencyRate}%
              </span>
              <span className="text-xs text-muted-foreground">
                （无分歧 {consistentCount} / 已复核 {reviewed.length}）
              </span>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <Progress value={Math.min(consistencyRate, 100)} className="h-2" />
        </CardContent>
      </Card>

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground">
            分歧案例列表（{divergent.length} 条）
          </h2>
        </div>

        {divergent.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center text-sm text-muted-foreground">
              当前已复核样本中暂无人机分歧记录。
            </CardContent>
          </Card>
        ) : (
          divergent.map((item) => {
            const noteVal = notes[item.id] ?? item.divergenceConsultNote ?? "";
            return (
              <Card key={item.id}>
                <CardHeader className="border-b border-border pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-primary">{item.id}</span>
                      <Badge variant="secondary">{item.scenario}</Badge>
                      <Badge variant="outline">{item.country}</Badge>
                    </div>
                    {item.divergenceResolved ? (
                      <Badge className="gap-1 bg-success text-success-foreground">
                        <CheckCircle2 className="h-3 w-3" /> 已裁定
                      </Badge>
                    ) : (
                      <Badge variant="destructive" className="gap-1">
                        <AlertTriangle className="h-3 w-3" /> 待售后/质量仲裁
                      </Badge>
                    )}
                  </div>
                  <p className="mt-2 text-sm font-medium text-foreground">{item.question}</p>
                </CardHeader>
                <CardContent className="space-y-4 pt-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-md bg-muted/50 p-3 text-xs">
                      <div className="font-medium text-muted-foreground">人工评分</div>
                      <div className="mt-1 font-mono text-sm font-semibold text-foreground">
                        {item.humanTotal} 分 · {item.humanConclusion}
                      </div>
                      <div className="mt-3 grid grid-cols-1 gap-2 border-t border-border pt-3 sm:grid-cols-2">
                        {DIMENSION_META.map((dimension) => (
                          <div key={dimension.key} className="flex items-center justify-between gap-2">
                            <span className="text-muted-foreground">{dimension.label}</span>
                            <span className="shrink-0 font-mono font-semibold text-foreground">
                              {item.humanScores?.[dimension.key] ?? "—"} / {item.humanScoreScale ?? 5}
                            </span>
                          </div>
                        ))}
                      </div>
                      {item.humanExecutionScores && (
                        <div className="mt-3 space-y-2 border-t border-border pt-3">
                          <div className="flex items-center justify-between gap-2 font-medium">
                            <span>执行质量</span>
                            <span className="font-mono">{item.humanExecutionTotal ?? "—"} / 100</span>
                          </div>
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {EXECUTION_META.map((dimension) => {
                              const score = item.humanExecutionScores?.[dimension.key];
                              return (
                                <div key={dimension.key} className="flex items-center justify-between gap-2">
                                  <span className="text-muted-foreground">{dimension.label}</span>
                                  <span className="shrink-0 font-mono font-semibold text-foreground">
                                    {typeof score === "number" ? `${score} / ${item.humanScoreScale ?? 5}` : score ?? "—"}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                      <p className="mt-3 whitespace-pre-wrap break-words text-muted-foreground">
                        <span className="font-medium text-foreground">人工不通过理由：</span>
                        {item.humanFailReason || "无备注"}
                      </p>
                    </div>
                    <div className="rounded-md bg-muted/50 p-3 text-xs">
                      <div className="font-medium text-muted-foreground">机评评分</div>
                      <div className="mt-1 font-mono text-sm font-semibold text-foreground">
                        {item.machineTotal} 分 · {item.machineConclusion}
                      </div>
                      <div className="mt-3 grid grid-cols-1 gap-2 border-t border-border pt-3 sm:grid-cols-2">
                        {DIMENSION_META.map((dimension) => (
                          <div key={dimension.key} className="flex items-center justify-between gap-2">
                            <span className="text-muted-foreground">{dimension.label}</span>
                            <span className="shrink-0 font-mono font-semibold text-foreground">
                              {item.machineScores[dimension.key]} / 5
                            </span>
                          </div>
                        ))}
                      </div>
                      <p className="mt-3 whitespace-pre-wrap break-words text-muted-foreground">
                        <span className="font-medium text-foreground">机评不通过理由：</span>
                        {item.machineFailReason || "待复核表未填写"}
                      </p>
                    </div>
                  </div>

                  <div className="grid gap-3 md:grid-cols-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-foreground">分歧归因</label>
                      <Select
                        value={item.divergenceReason ?? "机评误判"}
                        onValueChange={(v) =>
                          updateRecord(item.id, { divergenceReason: v as DivergenceReason })
                        }
                      >
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="人工误判">人工误判</SelectItem>
                          <SelectItem value="机评误判">机评误判</SelectItem>
                          <SelectItem value="标准不清">标准不清</SelectItem>
                          <SelectItem value="资料缺失">资料缺失</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-foreground">最终裁定结论</label>
                      <Select
                        value={item.finalConclusion ?? item.humanConclusion ?? "不通过"}
                        onValueChange={(v) =>
                          updateRecord(item.id, { finalConclusion: v as EvalConclusion })
                        }
                      >
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="通过">通过</SelectItem>
                          <SelectItem value="不通过">不通过</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="flex items-end">
                      <Button
                        size="sm"
                        className="h-8 w-full"
                        onClick={() => {
                          updateRecord(item.id, {
                            divergenceReason: item.divergenceReason ?? "机评误判",
                            finalConclusion: item.finalConclusion ?? item.humanConclusion ?? "不通过",
                            divergenceConsultNote: noteVal,
                            divergenceResolved: true,
                          });
                          toast.success(`已保存 ${item.id} 的分歧裁定`);
                          if (!item.casePool) openCuration(item.id);
                        }}
                      >
                        保存并确认最终裁定
                      </Button>
                    </div>
                  </div>

                  <Textarea
                    value={noteVal}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [item.id]: e.target.value }))}
                    placeholder="录入售后/质量团队咨询意见与评测标准对齐说明..."
                    rows={2}
                    className="text-xs"
                  />
                  {canCurateCase(item) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                      <span className="text-xs text-muted-foreground">{item.casePool ? `已入库：${item.casePool}` : "尚未沉淀至案例集"}</span>
                      {!item.casePool && <Button variant="outline" size="sm" onClick={() => openCuration(item.id)}><BookMarked className="mr-1.5 h-3.5 w-3.5" />沉淀至好坏案例集</Button>}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })
        )}
      </div>
      <Dialog open={Boolean(curationRecord && canCurateCase(curationRecord))} onOpenChange={(open) => { if (!open) setCurationId(null); }}>
        <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-lg">
          <DialogHeader>
            <DialogTitle className="pr-6">是否沉淀至好坏案例集？</DialogTitle>
            <DialogDescription>已完成分歧裁定 · {curationRecord?.id} · 最终结论：{curationRecord?.finalConclusion}</DialogDescription>
          </DialogHeader>
          <p className="break-words text-sm text-foreground">{curationRecord?.question}</p>
          {curationRecord?.finalConclusion === "不通过" && (
            <div className="space-y-3">
              <div className="space-y-1.5"><Label htmlFor="case-why">为什么差</Label><Textarea id="case-why" value={badWhy} onChange={(event) => setBadWhy(event.target.value)} rows={3} /></div>
              <div className="space-y-1.5"><Label htmlFor="case-improve">怎样才算好</Label><Textarea id="case-improve" value={badImprove} onChange={(event) => setBadImprove(event.target.value)} rows={3} /></div>
            </div>
          )}
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setCurationId(null)}>暂不沉淀</Button>
            <Button variant={curationRecord?.finalConclusion === "不通过" ? "destructive" : "default"} onClick={saveCuration} className="h-auto min-h-9 whitespace-normal"><BookMarked className="mr-1.5 h-4 w-4 shrink-0" />{curationRecord?.finalConclusion === "不通过" ? "收入差案例库并加入回归测试集" : "收入优秀案例并加入黄金评测集"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}