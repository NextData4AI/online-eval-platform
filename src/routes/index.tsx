import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  ClipboardCheck,
  BookMarked,
  ListChecks,
  Target,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { UploadReviewButton } from "@/components/upload-review-button";
import { useEvalStore } from "@/lib/eval-store";
import { CONSISTENCY_TARGET, DAILY_SAMPLE_TARGET } from "@/lib/eval-seed";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "评测运营总览 | Maimai 线上问题人工评测运营工作台" },
      { name: "description", content: "查看人机一致率、每日抽样复核进度、场景质量分布与评测闭环状态。" },
      { property: "og:title", content: "评测运营总览 | Maimai 线上问题人工评测运营工作台" },
      { property: "og:description", content: "查看人机一致率、每日抽样复核进度、场景质量分布与评测闭环状态。" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: OverviewPage,
});

function OverviewPage() {
  const { records, issues } = useEvalStore();

  const reviewed = records.filter((r) => r.reviewStatus === "已复核");
  const pendingCount = records.length - reviewed.length;
  const consistentCount = reviewed.filter((r) => !r.hasDivergence).length;
  const consistencyRate =
    reviewed.length > 0 ? Math.round((consistentCount / reviewed.length) * 1000) / 10 : 0;

  const humanPassCount = reviewed.filter((r) => (r.finalConclusion ?? r.humanConclusion) === "通过").length;
  const humanPassRate =
    reviewed.length > 0 ? Math.round((humanPassCount / reviewed.length) * 1000) / 10 : 0;

  const goodCases = records.filter((r) => r.casePool === "优秀案例").length;
  const badCases = records.filter((r) => r.casePool === "差案例库").length;
  const openIssues = issues.filter((i) => i.status !== "已闭环").length;

  const divergenceReasons = ["人工误判", "机评误判", "标准不清", "资料缺失"].map((reason) => ({
    name: reason,
    count: reviewed.filter((r) => r.hasDivergence && r.divergenceReason === reason).length,
  }));

  const scenarioStats = Array.from(
    records.reduce((map, r) => {
      const entry = map.get(r.scenario) ?? { sum: 0, count: 0 };
      entry.sum += r.humanTotal ?? r.machineTotal;
      entry.count += 1;
      map.set(r.scenario, entry);
      return map;
    }, new Map<string, { sum: number; count: number }>()),
  ).map(([name, { sum, count }]) => ({
    name,
    avgScore: Math.round((sum / count) * 10) / 10,
    count,
  }));

  const avgMachineScore =
    records.length > 0
      ? Math.round((records.reduce((acc, r) => acc + r.machineTotal, 0) / records.length) * 10) / 10
      : 0;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Header band */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-foreground">
            线上问题评测运营总览
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {records.length > 0 ? (
              <>
                当前已导入 {records.length} 条记录 · 待复核 {pendingCount} 条 · 机评均分{" "}
                <span className="font-mono font-medium text-foreground">{avgMachineScore}</span>
              </>
            ) : (
              "暂无评测数据，请点击右上角上传今日待人工复核表（支持 .xlsx / .xls / .csv）"
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {records.length === 0 && <UploadReviewButton variant="outline" />}
          <Button asChild size="sm">
            <Link to="/review">
              进入人工复核（待复核 {pendingCount}）
              <ArrowRight className="ml-1.5 h-4 w-4" />
            </Link>
          </Button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              人工/机评一致率
            </CardTitle>
            <Target className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-2xl font-bold tabular-nums text-foreground">
                {consistencyRate}%
              </span>
              <Badge
                variant={consistencyRate >= CONSISTENCY_TARGET ? "default" : "secondary"}
                className="text-[11px]"
              >
                目标 ≥ {CONSISTENCY_TARGET}%
              </Badge>
            </div>
            <Progress value={Math.min(consistencyRate, 100)} className="mt-3 h-1.5" />
            <p className="mt-2 text-xs text-muted-foreground">
              无分歧 {consistentCount} / 已复核 {reviewed.length} 条
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              今日抽样复核进度
            </CardTitle>
            <ClipboardCheck className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-2xl font-bold tabular-nums text-foreground">
                {reviewed.length}
              </span>
              <span className="font-mono text-sm text-muted-foreground">
                / {DAILY_SAMPLE_TARGET} 条
              </span>
            </div>
            <Progress
              value={Math.min((reviewed.length / DAILY_SAMPLE_TARGET) * 100, 100)}
              className="mt-3 h-1.5"
            />
            <p className="mt-2 text-xs text-muted-foreground">
              当前批次待复核 {pendingCount} 条 · 人工通过率 {humanPassRate}%
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              好坏案例沉淀
            </CardTitle>
            <BookMarked className="h-4 w-4 text-success" />
          </CardHeader>
          <CardContent>
            <div className="flex items-baseline gap-3">
              <div>
                <span className="font-mono text-2xl font-bold tabular-nums text-success">
                  {goodCases}
                </span>
                <span className="ml-1 text-xs text-muted-foreground">优秀</span>
              </div>
              <span className="text-muted-foreground">/</span>
              <div>
                <span className="font-mono text-2xl font-bold tabular-nums text-destructive">
                  {badCases}
                </span>
                <span className="ml-1 text-xs text-muted-foreground">差案例</span>
              </div>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              优秀案例反哺黄金评测集 · 差案例进入回归测试集
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              问题闭环跟踪
            </CardTitle>
            <ListChecks className="h-4 w-4 text-warning" />
          </CardHeader>
          <CardContent>
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-2xl font-bold tabular-nums text-foreground">
                {openIssues}
              </span>
              <span className="text-xs text-muted-foreground">条待闭环</span>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              总问题 {issues.length} 条 · 已闭环 {issues.length - openIssues} 条
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Charts Row */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-sm font-semibold">各场景质量得分分布</CardTitle>
            <CardDescription>
              基于当前已上传记录按场景自动统计平均分（优先取人工评分，未复核取机评分）
            </CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            {scenarioStats.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
                <p className="text-sm text-muted-foreground">暂无场景统计数据，上传待复核表后自动生成</p>
                <UploadReviewButton variant="outline" />
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={scenarioStats} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-border)" />
                  <XAxis dataKey="name" tick={{ fontSize: 12 }} stroke="var(--color-muted-foreground)" />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} stroke="var(--color-muted-foreground)" />
                  <Tooltip
                    formatter={(value: number) => [`${value} 分`, "平均分"]}
                    contentStyle={{
                      backgroundColor: "var(--color-card)",
                      borderColor: "var(--color-border)",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="avgScore" radius={[4, 4, 0, 0]} maxBarSize={44}>
                    {scenarioStats.map((entry) => (
                      <Cell
                        key={entry.name}
                        fill={entry.avgScore >= 75 ? "var(--color-chart-1)" : "var(--color-chart-3)"}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-semibold">人机分歧归因分布</CardTitle>
            <CardDescription>按四类标准原因归类，定位评测器优化方向</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {divergenceReasons.map((item) => {
              const totalDiv = divergenceReasons.reduce((acc, cur) => acc + cur.count, 0);
              const pct = totalDiv > 0 ? Math.round((item.count / totalDiv) * 100) : 0;
              return (
                <div key={item.name} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-foreground">{item.name}</span>
                    <span className="font-mono text-muted-foreground">
                      {item.count} 条 ({pct}%)
                    </span>
                  </div>
                  <Progress value={pct} className="h-1.5" />
                </div>
              );
            })}
            <div className="pt-2">
              <Button asChild variant="outline" size="sm" className="w-full">
                <Link to="/divergence">查看人机分歧处理表</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Workflow Pipeline Summary */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold">评测运营闭环流转</CardTitle>
          <CardDescription>严格对齐团队评测运营框架：独立打分 → 缺口分流 → 人机对照 → 案例沉淀 → 回归闭环</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 md:grid-cols-5">
            {[
              { step: "01", title: "抽样与独立人工评测", desc: "按五维度独立打分，先不看机评结论", link: "/review" as const, status: `${reviewed.length}/${records.length}` },
              { step: "02", title: "资料/能力缺口分流", desc: "缺文档/FAQ交文档工程师，缺能力交产品", link: "/issues" as const, status: `${issues.filter((i) => i.missingType).length} 项缺口` },
              { step: "03", title: "人机对照与分歧仲裁", desc: "对照机评五维，分歧项咨询售后/质量", link: "/divergence" as const, status: `一致率 ${consistencyRate}%` },
              { step: "04", title: "好坏案例沉淀", desc: "高分入黄金评测集，差案例入回归集", link: "/cases" as const, status: `${goodCases + badCases} 案例` },
              { step: "05", title: "问题修复与复测闭环", desc: "跟踪负责人、措施、计划日与复测证据", link: "/issues" as const, status: `${issues.filter((i) => i.status === "已闭环").length} 已闭环` },
            ].map((node) => (
              <Link
                key={node.step}
                to={node.link}
                className="group rounded-lg border border-border bg-muted/30 p-3 transition-colors hover:border-primary/40 hover:bg-accent/40"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-primary">{node.step}</span>
                  <Badge variant="outline" className="font-mono text-[10px]">
                    {node.status}
                  </Badge>
                </div>
                <div className="mt-2 text-xs font-semibold text-foreground group-hover:text-primary">
                  {node.title}
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{node.desc}</p>
              </Link>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
