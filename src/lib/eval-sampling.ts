import type { EvalRecord } from "./eval-types";

export interface SampleQuota {
  down: number;
  up: number;
  low: number;
  high: number;
}

export interface QuestionDateRange {
  startDate: string;
  endDate: string;
}

export interface SampleFilters extends QuestionDateRange {
  scenarios: readonly EvalRecord["scenario"][];
}

export const DEFAULT_QUOTA: SampleQuota = { down: 5, up: 5, low: 5, high: 5 };
export const SAMPLE_QUOTA_VERSION = 2;
export const SAMPLE_RULES = ["点赞", "点踩", "低分", "高分"] as const;
export type SampleRule = (typeof SAMPLE_RULES)[number];

export interface SamplePick {
  id: string;
  source: SampleRule;
  signals: string[];
}

/** 显式队列标记优先；只有未设置标记的历史记录才从标注或草稿推断入队。 */
export function isQueued(record: EvalRecord): boolean {
  if (typeof record.inQueue === "boolean") return record.inQueue;
  return record.reviewStatus === "已复核" || Boolean(record.reviewDraft);
}

/** 仅退回队列成员，不删除会话、机评、人工评分、草稿或抽样历史。 */
export function returnQueueToOverview(records: EvalRecord[]): EvalRecord[] {
  return records.map((record) => isQueued(record) ? { ...record, inQueue: false } : record);
}

/** 总览单选、全选和批量入队只接受未入队会话。 */
export function canSelectForQueue(record: EvalRecord): boolean {
  return !isQueued(record);
}

export function sampleDateKey(value: string): string | undefined {
  const match = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?=$|[T\s])/.exec(value.trim());
  if (!match) return undefined;
  const [, year, month = "", day = ""] = match;
  const key = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  // Compare calendar dates without shifting a timestamp to a different time zone.
  const date = new Date(`${key}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(key) ? key : undefined;
}

export function matchesQuestionDate(value: string, { startDate, endDate }: QuestionDateRange) {
  if (!startDate && !endDate) return true;
  const date = sampleDateKey(value);
  return date !== undefined && (!startDate || date >= startDate) && (!endDate || date <= endDate);
}

export function filterSampleCandidates(records: EvalRecord[], { scenarios, startDate, endDate }: SampleFilters): EvalRecord[] {
  const selected = new Set(scenarios);
  return records.filter((record) => !isQueued(record)
    && (!selected.size || selected.has(record.scenario))
    && matchesQuestionDate(record.date, { startDate, endDate }));
}

/** 已完成优先；入队或有草稿为待标注，其余为未标注。 */
export function annotationStatus(record: EvalRecord): "已标注" | "待标注" | "未标注" {
  if (record.reviewStatus === "已复核") return "已标注";
  return isQueued(record) ? "待标注" : "未标注";
}

// 点踩优先于点赞。
const SIGNALS: Array<{ label: string; test: (record: EvalRecord) => boolean }> = [
  { label: "点踩", test: (record) => record.userFeedback === "点踩" },
  { label: "点赞", test: (record) => record.userFeedback === "点赞" },
];

/** 一条会话命中的反馈信号，按优先级排列。 */
export function prioritySignals(record: EvalRecord): string[] {
  return SIGNALS.filter((signal) => signal.test(record)).map((signal) => signal.label);
}

export function matchesSampleRule(record: EvalRecord, rule: SampleRule): boolean {
  if (rule === "点赞" || rule === "点踩") return record.userFeedback === rule;
  if (!Number.isFinite(record.machineTotal)) return false;
  return rule === "低分" ? record.machineTotal < 60 : record.machineTotal > 80;
}

/** 总览反馈标签保留有效反馈信号，分数标签按当前机器评分计算，与抽样来源无关。 */
export function samplingLabels(record: EvalRecord): string[] {
  const labels = [...prioritySignals(record), ...(record.queueSignals ?? []).filter((label) => label === "点踩" || label === "点赞")];
  if (Number.isFinite(record.machineTotal)) {
    if (record.machineTotal >= 80) labels.push("高分");
    else if (record.machineTotal <= 70) labels.push("低分");
  }
  return [...new Set(labels)];
}

function groupBy(records: EvalRecord[], key: (record: EvalRecord) => string): EvalRecord[][] {
  const groups = new Map<string, EvalRecord[]>();
  for (const record of records) {
    const name = key(record);
    groups.set(name, [...(groups.get(name) ?? []), record]);
  }
  return Array.from(groups.values());
}

/** 各场景轮流取，每个场景内按给定顺序取，避免名额被单一场景占满。 */
function takeAcrossScenarios(records: EvalRecord[], quota: number, compare: (a: EvalRecord, b: EvalRecord) => number): EvalRecord[] {
  const groups = groupBy(records, (record) => record.scenario).map((group) => [...group].sort(compare));
  const picked: EvalRecord[] = [];
  for (let round = 0; picked.length < quota; round += 1) {
    let took = false;
    for (const group of groups) {
      const record = group[round];
      if (!record || picked.length >= quota) continue;
      picked.push(record);
      took = true;
    }
    if (!took) break;
  }
  return picked;
}

/** 旧版四步默认值更新为每步 5 条，已调整的名额继续使用。 */
export function restoreSampleQuota(saved: (Partial<SampleQuota> & { priority?: number; version?: number }) | null): SampleQuota {
  if (!saved) return DEFAULT_QUOTA;
  const legacy = saved.priority;
  const validLegacy = typeof legacy === "number" && Number.isFinite(legacy) && legacy >= 0;
  const down = saved.down ?? (validLegacy ? Math.ceil(legacy / 2) : undefined);
  const up = saved.up ?? (validLegacy ? Math.floor(legacy / 2) : undefined);
  const { low, high } = saved;
  if (saved.version === undefined && [down, up, low, high].every((value) => value === 12)) return DEFAULT_QUOTA;
  return {
    down: down ?? DEFAULT_QUOTA.down,
    up: up ?? DEFAULT_QUOTA.up,
    low: low ?? DEFAULT_QUOTA.low,
    high: high ?? DEFAULT_QUOTA.high,
  };
}

/** 自动抽样：点踩 → 点赞 → 同场景低分 → 同场景高分；各规则独立名额，不补抽。 */
export function autoSample(records: EvalRecord[], quota: SampleQuota): SamplePick[] {
  let pool = records.filter((record) => !isQueued(record));
  const picks: SamplePick[] = [];
  const take = (items: EvalRecord[], source: SamplePick["source"]) => {
    const ids = new Set(items.map((record) => record.id));
    for (const record of items) picks.push({ id: record.id, source, signals: prioritySignals(record) });
    pool = pool.filter((record) => !ids.has(record.id));
  };
  const count = (value: number) => Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));

  for (const [feedback, limit] of [["点踩", quota.down], ["点赞", quota.up]] as const) {
    const matches = pool.filter((record) => matchesSampleRule(record, feedback)).sort((a, b) => a.machineTotal - b.machineTotal);
    take(matches.slice(0, count(limit)), feedback);
  }
  take(takeAcrossScenarios(pool.filter((record) => matchesSampleRule(record, "低分")), count(quota.low), (a, b) => a.machineTotal - b.machineTotal), "低分");
  take(takeAcrossScenarios(pool.filter((record) => matchesSampleRule(record, "高分")), count(quota.high), (a, b) => b.machineTotal - a.machineTotal), "高分");

  return picks;
}

export function sampleSummary(picks: SamplePick[]): Record<SamplePick["source"], number> {
  const summary = { 点踩: 0, 点赞: 0, 低分: 0, 高分: 0 };
  for (const pick of picks) summary[pick.source] += 1;
  return summary;
}
