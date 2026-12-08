import { machineRelation } from "./eval-dataset";
import { DIMENSION_META, EXECUTION_META, type EvalRecord } from "./eval-types";

export function mean(values: Array<number | undefined>): number | undefined {
  const valid = values.filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  return valid.length ? Math.round(valid.reduce((sum, value) => sum + value, 0) / valid.length * 10) / 10 : undefined;
}

export function overviewStats(records: EvalRecord[]) {
  const reviewed = records.filter((record) => record.reviewStatus === "已复核");
  const scenarios = Array.from(new Set(records.map((record) => record.scenario)));
  const scenarioStats = scenarios.map((name) => {
    const items = reviewed.filter((record) => record.scenario === name);
    const passed = items.filter((record) => record.humanConclusion === "通过").length;
    return { name, count: items.length, passed, failed: items.length - passed, passRate: items.length ? Math.round(passed / items.length * 1000) / 10 : undefined, avgScore: mean(items.map((record) => record.humanTotal)), executionScore: mean(items.map((record) => record.humanExecutionTotal)) };
  });
  const answerDimensions = DIMENSION_META.map((dimension) => ({ name: dimension.label, score: mean(reviewed.map((record) => { const value = record.humanScores?.[dimension.key]; return value === undefined ? undefined : value / (record.humanScoreScale ?? 5) * 5; })) }));
  const executionDimensions = EXECUTION_META.map((dimension) => ({ name: dimension.label, score: mean(reviewed.map((record) => { const value = record.humanExecutionScores?.[dimension.key]; return typeof value === "number" ? value / (record.humanScoreScale ?? 5) * 5 : undefined; })) }));
  const machineStats = scenarios.map((name) => {
    const items = records.filter((record) => record.scenario === name);
    const passed = items.filter((record) => record.machineConclusion === "通过").length;
    return { name, count: items.length, passed, failed: items.length - passed, passRate: Math.round(passed / items.length * 1000) / 10, avgScore: mean(items.map((record) => record.machineTotal)) };
  });
  const machineDimensions = DIMENSION_META.map((dimension) => ({ name: dimension.label, score: mean(records.map((record) => record.machineScores[dimension.key])) }));
  const comparisons = [
    { name: "人工通过 · 机评通过", human: "通过", machine: "通过", tone: "text-success" },
    { name: "人工不通过 · 机评通过", human: "不通过", machine: "通过", tone: "text-destructive" },
    { name: "人工通过 · 机评不通过", human: "通过", machine: "不通过", tone: "text-warning" },
    { name: "人工不通过 · 机评不通过", human: "不通过", machine: "不通过", tone: "text-foreground" },
  ].map((group) => {
    const items = reviewed.filter((record) => record.humanConclusion === group.human && record.machineConclusion === group.machine);
    return { ...group, relation: machineRelation(group.machine as "通过" | "不通过", group.human as "通过" | "不通过"), count: items.length, independent: items.filter((record) => record.annotationMode === "独立模式").length };
  });
  const comparisonsByMode = (["独立模式", "快速模式"] as const).map((mode) => {
    const items = reviewed.filter((record) => record.annotationMode === mode && Boolean(record.humanConclusion));
    const total = items.length;
    const groups = comparisons.map((group) => {
      const count = items.filter((record) => record.humanConclusion === group.human && record.machineConclusion === group.machine).length;
      return { ...group, count, percent: total ? Math.round(count / total * 1000) / 10 : undefined };
    });
    return { mode, total, groups };
  });
  return { comparisonsByMode, machineCount: records.length, reviewed, scenarios, scenarioStats, answerDimensions, executionDimensions, machineStats, machineDimensions, comparisons };
}

export function filterOverview(records: EvalRecord[], query: string, scenario: string, status: string) {
  const search = query.trim().toLocaleLowerCase();
  return records.filter((record) => (scenario === "全部" || record.scenario === scenario) && (status === "全部" || record.reviewStatus === status || record.humanConclusion === status && record.reviewStatus === "已复核") && (!search || [record.question, record.translatedQuestion, record.answer, record.country, record.plantName, record.humanFailReason, record.id].some((value) => value?.toLocaleLowerCase().includes(search))));
}

export function filterMachineOverview(records: EvalRecord[], query: string, scenario: string, conclusion: string) {
  const search = query.trim().toLocaleLowerCase();
  return records.filter((record) =>
    (scenario === "全部" || record.scenario === scenario) &&
    (conclusion === "全部" || record.machineConclusion === conclusion) &&
    (!search || [record.question, record.translatedQuestion].some((value) => value?.toLocaleLowerCase().includes(search))),
  );
}