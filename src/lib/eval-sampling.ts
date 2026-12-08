import type { EvalRecord, QueueSource, ScenarioType } from "./eval-types";

export const HIGH_RISK_SCENARIOS: ScenarioType[] = ["设置下发", "设备诊断"];

export interface SampleQuota {
  priority: number;
  low: number;
  high: number;
  stratified: number;
}

export const DEFAULT_QUOTA: SampleQuota = { priority: 24, low: 12, high: 12, stratified: 12 };

export interface SamplePick {
  id: string;
  source: Exclude<QueueSource, "手动添加">;
  signals: string[];
}

/** 已抽中的、已标注的或有草稿的会话都算在标注队列里，历史标注不会因为抽样规则而消失。 */
export function isQueued(record: EvalRecord): boolean {
  return record.inQueue === true || record.reviewStatus === "已复核" || Boolean(record.reviewDraft);
}

function sourceFlag(record: EvalRecord, keyword: string): boolean {
  const row = record.sourceRow ?? {};
  return Object.entries(row).some(([key, value]) => {
    const name = key.replace(/\s+/g, "");
    const text = String(value ?? "").trim();
    if (name.includes(keyword)) return /^(是|true|1|y|yes)$/i.test(text);
    return name.includes("用户反馈") && text.includes(keyword);
  });
}

function toolFailed(record: EvalRecord): boolean {
  const text = record.toolSuccess.trim();
  return /^(否|false|0|no|n)$/i.test(text) || text.includes("失败");
}

// 越靠前越优先：负反馈和异常先于正反馈，最后才是仅因场景高风险入选的会话。
const SIGNALS: Array<{ label: string; test: (record: EvalRecord) => boolean }> = [
  { label: "点踩", test: (record) => record.userFeedback === "点踩" },
  { label: "用户纠正", test: (record) => sourceFlag(record, "用户纠正") },
  { label: "转人工", test: (record) => sourceFlag(record, "转人工") },
  { label: "工具调用失败", test: toolFailed },
  { label: "点赞", test: (record) => record.userFeedback === "点赞" },
  { label: "高风险场景", test: (record) => HIGH_RISK_SCENARIOS.includes(record.scenario) },
];

/** 一条会话命中的反馈与高风险信号，按优先级排列。 */
export function prioritySignals(record: EvalRecord): string[] {
  return SIGNALS.filter((signal) => signal.test(record)).map((signal) => signal.label);
}

/** 总览标签使用真实反馈和已保存的抽样来源，不按分数阈值猜测低分/高分。 */
export function samplingLabels(record: EvalRecord): string[] {
  const labels = [...prioritySignals(record), ...(record.queueSignals ?? [])];
  if (record.queueSource === "低分" || record.queueSource === "高分") labels.push(record.queueSource);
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

/** 按「场景 × 国家」在总体中的占比分配名额（最大余数法），层内随机抽取。 */
function takeStratified(records: EvalRecord[], quota: number, random: () => number): EvalRecord[] {
  const total = Math.min(quota, records.length);
  if (total <= 0) return [];
  const strata = groupBy(records, (record) => `${record.scenario}|${record.country}`).map((items) => {
    const exact = (items.length / records.length) * total;
    return { items, count: Math.floor(exact), remainder: exact - Math.floor(exact) };
  });
  let left = total - strata.reduce((sum, stratum) => sum + stratum.count, 0);
  for (const stratum of [...strata].sort((a, b) => b.remainder - a.remainder)) {
    if (left <= 0) break;
    if (stratum.count < stratum.items.length) {
      stratum.count += 1;
      left -= 1;
    }
  }
  return strata.flatMap((stratum) => {
    const pool = [...stratum.items];
    const picked: EvalRecord[] = [];
    while (picked.length < stratum.count && pool.length) {
      const [record] = pool.splice(Math.floor(random() * pool.length), 1);
      if (record) picked.push(record);
    }
    return picked;
  });
}

/**
 * 自动抽样：反馈/高风险 → 同场景低分 → 同场景高分 → 按场景与国家分层。
 * 前三步用不完的名额并入分层抽样，让每日入队量保持稳定。
 */
export function autoSample(records: EvalRecord[], quota: SampleQuota, random: () => number = Math.random): SamplePick[] {
  let pool = records.filter((record) => !isQueued(record));
  const picks: SamplePick[] = [];
  const take = (items: EvalRecord[], source: SamplePick["source"]) => {
    const ids = new Set(items.map((record) => record.id));
    for (const record of items) picks.push({ id: record.id, source, signals: prioritySignals(record) });
    pool = pool.filter((record) => !ids.has(record.id));
  };
  const count = (value: number) => Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));

  const rank = (record: EvalRecord) => SIGNALS.findIndex((signal) => signal.test(record));
  const flagged = pool.filter((record) => rank(record) >= 0).sort((a, b) => rank(a) - rank(b) || a.machineTotal - b.machineTotal);
  take(flagged.slice(0, count(quota.priority)), "反馈/高风险");
  take(takeAcrossScenarios(pool, count(quota.low), (a, b) => a.machineTotal - b.machineTotal), "低分");
  take(takeAcrossScenarios(pool, count(quota.high), (a, b) => b.machineTotal - a.machineTotal), "高分");

  const target = count(quota.priority) + count(quota.low) + count(quota.high) + count(quota.stratified);
  take(takeStratified(pool, target - picks.length, random), "分层抽样");
  return picks;
}

export function sampleSummary(picks: SamplePick[]): Record<SamplePick["source"], number> {
  const summary = { "反馈/高风险": 0, 低分: 0, 高分: 0, 分层抽样: 0 };
  for (const pick of picks) summary[pick.source] += 1;
  return summary;
}
