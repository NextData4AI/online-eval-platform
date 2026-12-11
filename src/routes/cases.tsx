import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useDemoSession } from "@/components/demo-session";
import { EvaluationResults } from "@/components/evaluation-results";
import { DATASET_LABELS, DATASET_VIEWS, inDataset, type DatasetSelection, type DatasetView } from "@/lib/eval-dataset";
import { useEvalStore } from "@/lib/eval-store";
import { MACHINE_RELATIONS, type MachineRelation } from "@/lib/eval-types";

interface CaseSearch {
  view?: DatasetView | undefined;
  relation?: MachineRelation | undefined;
  session?: string | undefined;
}

export const Route = createFileRoute("/cases")({
  validateSearch: (search: Record<string, unknown>): CaseSearch => ({
    view: DATASET_VIEWS.find((view) => view === search["view"]),
    relation: MACHINE_RELATIONS.find((relation) => relation === search["relation"]),
    session: typeof search["session"] === "string" ? search["session"] : undefined,
  }),
  head: () => ({
    meta: [
      { title: "评测数据集 | Maimai 评测运营平台" },
      { name: "description", content: "管理人工标注案例、AI助手校准集和评测器校准集。" },
    ],
  }),
  component: EvaluationDatasetPage,
});

const DATASET_GROUPS: Array<{
  id: string;
  title: string;
  items: Array<{ key: DatasetSelection; hint?: string }>;
}> = [
  {
    id: "quality-improvement",
    title: "AI助手和评测器质量改进",
    items: [
      { key: "回归", hint: "补充标准答案、离线验证" },
      { key: "校准", hint: "漏判、误判或五维评分分歧" },
    ],
  },
  {
    id: "assistant-capability",
    title: "人工标注案例分类",
    items: [
      { key: "Goodcase" },
      { key: "Badcase" },
    ],
  },
];
function EvaluationDatasetPage() {
  const { operator } = useDemoSession();
  const { records } = useEvalStore();
  const { view: requestedView, relation, session } = Route.useSearch();
  const navigate = Route.useNavigate();
  const view = requestedView === "全部" || !requestedView ? "Badcase" : requestedView;
  const emptyMessage = operator.role === "admin" && !records.length
    ? "暂无评测数据，请先导入机评结果"
    : undefined;

  if (operator.role === "admin" && (requestedView === "全部" || (!requestedView && relation))) {
    return <Navigate to="/" search={{ view: "comparison", relation, session }} replace />;
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <nav className="space-y-5" aria-label="评测数据集分类">
        {DATASET_GROUPS.map((group) => (
          <section key={group.id} aria-labelledby={group.id} className="space-y-3">
            <h2 id={group.id} className="text-sm font-semibold">{group.title}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {group.items.map((item) => (
                <Link key={item.key} to="/cases" search={{ view: item.key, relation: undefined, session: undefined }} resetScroll={false}
                  aria-current={view === item.key ? "page" : undefined}
                  className={`min-w-0 rounded-lg border p-4 transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring ${view === item.key ? "border-primary/60 bg-primary/8 text-accent-foreground" : "border-border bg-card hover:border-primary/35 hover:bg-primary/5"}`}>
                  <p className="text-sm font-medium">{DATASET_LABELS[item.key]}</p>
                  <p className="mt-2 font-mono text-2xl font-semibold">{records.filter((record) => inDataset(record, item.key)).length}<span className="ml-1 text-xs font-normal">条</span></p>
                  {item.hint && <p className="mt-1 text-[11px] text-muted-foreground">{item.hint}</p>}
                </Link>
              ))}
            </div>
          </section>
        ))}
      </nav>
      <EvaluationResults
        records={records}
        view={view}
        title={DATASET_LABELS[view]}
        relation={relation}
        session={session}
        emptyMessage={emptyMessage}
        onRelationChange={(value) => void navigate({ search: (previous) => ({ ...previous, view, relation: value }), resetScroll: false })}
        onSessionChange={(id) => void navigate({ search: (previous) => ({ ...previous, session: id }), replace: true, resetScroll: false })}
      />
    </div>
  );
}
