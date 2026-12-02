import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { CheckCircle2, XCircle, Sparkles, RotateCcw } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useEvalStore } from "@/lib/eval-store";

export const Route = createFileRoute("/cases")({
  head: () => ({
    meta: [
      { title: "好坏案例集 | Maimai 线上问题人工评测运营工作台" },
      { name: "description", content: "沉淀优秀案例反哺黄金评测集，整理差案例库加入回归测试集。" },
      { property: "og:title", content: "好坏案例集 | Maimai 线上问题人工评测运营工作台" },
      { property: "og:description", content: "沉淀优秀案例反哺黄金评测集，整理差案例库加入回归测试集。" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CasesPage,
});

function CasesPage() {
  const { records, updateRecord } = useEvalStore();
  const [tab, setTab] = useState<"bad" | "good">("bad");

  const badCases = records.filter((r) => r.casePool === "差案例库");
  const goodCases = records.filter((r) => r.casePool === "优秀案例");

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <Tabs value={tab} onValueChange={(v) => setTab(v as "bad" | "good")}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="bad" className="gap-1.5">
              <XCircle className="h-3.5 w-3.5 text-destructive" />
              差案例库 / Bad Case（{badCases.length}）
            </TabsTrigger>
            <TabsTrigger value="good" className="gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-success" />
              优秀案例 / Good Case（{goodCases.length}）
            </TabsTrigger>
          </TabsList>
          <p className="text-xs text-muted-foreground">
            优秀案例反哺黄金评测集 · 差案例明确「为什么差 / 怎样才算好」并加入回归测试集
          </p>
        </div>

        <TabsContent value="bad" className="mt-4 space-y-4">
          {badCases.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center text-sm text-muted-foreground">
                暂无差案例，请在「人工复核工作台」中将不通过样本沉淀入库。
              </CardContent>
            </Card>
          ) : (
            badCases.map((item) => (
              <Card key={item.id}>
                <CardHeader className="border-b border-border pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-primary">{item.id}</span>
                      <Badge variant="secondary">{item.scenario}</Badge>
                      <Badge variant="outline">{item.country}</Badge>
                      <Badge variant="destructive" className="font-mono text-[11px]">
                        人工 {item.humanTotal ?? "-"} 分
                      </Badge>
                    </div>
                    <Button
                      size="sm"
                      variant={item.addedToRegression ? "secondary" : "default"}
                      onClick={() => {
                        const next = !item.addedToRegression;
                        updateRecord(item.id, { addedToRegression: next });
                        toast.success(next ? "已加入回归测试集" : "已移出回归测试集");
                      }}
                    >
                      <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                      {item.addedToRegression ? "已在回归测试集" : "加入回归测试集"}
                    </Button>
                  </div>
                  <CardTitle className="mt-2 text-sm font-semibold">{item.question}</CardTitle>
                  <CardDescription className="line-clamp-2 text-xs">{item.answer}</CardDescription>
                </CardHeader>
                <CardContent className="grid gap-4 pt-4 md:grid-cols-2">
                  <div className="rounded-md border border-destructive/25 bg-destructive/5 p-3">
                    <div className="text-xs font-semibold text-destructive">为什么差</div>
                    <p className="mt-1.5 text-xs leading-relaxed text-foreground">
                      {item.badCaseWhy || item.humanFailReason || "未填写"}
                    </p>
                  </div>
                  <div className="rounded-md border border-success/25 bg-success/5 p-3">
                    <div className="text-xs font-semibold text-success">怎样才算好</div>
                    <p className="mt-1.5 text-xs leading-relaxed text-foreground">
                      {item.badCaseHowToImprove || "未填写"}
                    </p>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </TabsContent>

        <TabsContent value="good" className="mt-4 space-y-4">
          {goodCases.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center text-sm text-muted-foreground">
                暂无优秀案例，请在「人工复核工作台」中将通过且高分的样本收入黄金评测集。
              </CardContent>
            </Card>
          ) : (
            goodCases.map((item) => (
              <Card key={item.id}>
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-primary">{item.id}</span>
                      <Badge variant="secondary">{item.scenario}</Badge>
                      <Badge variant="outline">{item.country}</Badge>
                      <Badge className="bg-success font-mono text-[11px] text-success-foreground">
                        人工 {item.humanTotal ?? "-"} 分
                      </Badge>
                    </div>
                    <Badge variant="outline" className="gap-1 text-xs text-primary">
                      <Sparkles className="h-3 w-3" />
                      {item.addedToGolden ? "已入黄金评测集" : "待入黄金评测集"}
                    </Badge>
                  </div>
                  <CardTitle className="mt-2 text-sm font-semibold">{item.question}</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="rounded-md border border-border bg-muted/30 p-3 text-xs leading-relaxed text-foreground whitespace-pre-wrap">
                    {item.answer}
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}