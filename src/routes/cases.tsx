import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useDemoSession } from "@/components/demo-session";
import { EvaluationResults } from "@/components/evaluation-results";
import { DATASET_VIEWS, inDataset, type DatasetSelection, type DatasetView } from "@/lib/eval-dataset";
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
      { name: "description", content: "管理案例库、回归候选和评测器校准样本。" },
    ],
  }),
  component: EvaluationDatasetPage,
});

const DATASET_GROUPS: Array<{
  id: string;
  title: string;
  items: Array<{ key: DatasetSelection; label: string; hint: string }>;
}> = [
  {
    id: "quality-improvement",
    title: "质量改进",
    items: [
      { key: "回归", label: "回归测试候选集", hint: "补充用例、修复、离线验证" },
      { key: "校准", label: "评测器校准集", hint: "优先处理漏判和误判" },
    ],
  },
  {
    id: "assistant-capability",
    title: "边界能力",
    items: [
      { key: "Goodcase", label: "Goodcase 库", hint: "人工通过 · 按需回归" },
      { key: "Badcase", label: "Badcase 库", hint: "人工不通过 · 优先回归" },
    ],
  },
];
const VIEWS = DATASET_GROUPS.flatMap((group) => group.items);

function EvaluationDatasetPage() {
  const { operator } = useDemoSession();
  const { records } = useEvalStore();
  const { view: requestedView, relation, session } = Route.useSearch();
  const navigate = Route.useNavigate();
  const view = requestedView === "全部" || !requestedView ? "Badcase" : requestedView;
  const activeView = VIEWS.find((item) => item.key === view);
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
                  className={`min-w-0 rounded-lg border p-4 transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring ${view === item.key ? "border-primary bg-accent" : "border-border bg-card hover:bg-muted/50"}`}>
                  <p className="text-sm font-medium">{item.label}</p>
                  <p className="mt-2 font-mono text-2xl font-semibold">{records.filter((record) => inDataset(record, item.key)).length}<span className="ml-1 text-xs font-normal">条</span></p>
                  <p className="mt-1 text-[11px] text-muted-foreground">{item.hint}</p>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </nav>
      <EvaluationResults
        records={records}
        view={view}
        title={activeView?.label ?? "评测数据集"}
        relation={relation}
        session={session}
        emptyMessage={emptyMessage}
        onRelationChange={(value) => void navigate({ search: (previous) => ({ ...previous, view, relation: value }), resetScroll: false })}
        onSessionChange={(id) => void navigate({ search: (previous) => ({ ...previous, session: id }), replace: true, resetScroll: false })}
      />
    </div>
  );
}
