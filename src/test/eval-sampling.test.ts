import { describe, expect, it } from "vitest";
import { annotationStatus, autoSample, canSelectForQueue, isQueued, prioritySignals, restoreSampleQuota, returnQueueToOverview, sampleSummary, samplingLabels } from "@/lib/eval-sampling";
import type { EvalRecord } from "@/lib/eval-types";

const base: EvalRecord = { id: "s", seq: 1, date: "2026-12-08", isVoice: "否", plantName: "电站A", plantStatus: "正常", country: "中国", toolName: "无", toolSuccess: "-", userFeedback: "未评价", fromRecommendation: false, question: "功率查询", thinking: "", answer: "", context: "", scenario: "知识问答", machineScores: { intent: 5, accuracy: 5, clarity: 5, followup: 5, foxRelevance: 5 }, machineTotal: 75, machineConclusion: "通过", machineFailReason: "", reviewStatus: "待复核" };
const rec = (id: string, patch: Partial<EvalRecord> = {}): EvalRecord => ({ ...base, id, ...patch });
const none = { down: 0, up: 0, low: 0, high: 0 };
const ids = (records: EvalRecord[], quota: Partial<typeof none>, source: string) => autoSample(records, { ...none, ...quota }).filter((pick) => pick.source === source).map((pick) => pick.id);

describe("标注队列范围", () => {
  it("队列整体退回总览，保留机评、已标注结果和草稿，且允许重新勾选入队", () => {
    const records = [rec("queued", { inQueue: true, queueSource: "低分" }), rec("done", { reviewStatus: "已复核", humanTotal: 80, humanConclusion: "通过" }), rec("draft", { reviewDraft: { scores: { intent: 4 }, conclusion: "", failReason: "", materialSufficient: true, missingType: "缺FAQ或SOP" } }), rec("free")];
    const returned = returnQueueToOverview(records);
    expect(returned.filter(isQueued)).toEqual([]);
    expect(returned.filter(canSelectForQueue)).toHaveLength(4);
    expect(returned).toEqual(records.map((record, index) => index < 3 ? { ...record, inQueue: false } : record));
    expect(records[0]?.inQueue).toBe(true);
    const done = returned.find((record) => record.id === "done");
    if (!done) throw new Error("Missing completed record");
    expect(annotationStatus(done)).toBe("已标注");
    expect(isQueued({ ...done, inQueue: true })).toBe(true);
  });
  it("已入队会话不可勾选，即使尚未开始标注", () => {
    expect(canSelectForQueue(rec("queued", { inQueue: true }))).toBe(false);
    expect(canSelectForQueue(rec("done", { reviewStatus: "已复核" }))).toBe(false);
    expect(canSelectForQueue(rec("draft", { reviewDraft: { scores: {}, conclusion: "", failReason: "", materialSufficient: true, missingType: "缺FAQ或SOP" } }))).toBe(false);
  });
  it("全选只选择未入队会话", () => {
    const records = [rec("new"), rec("queued", { inQueue: true }), rec("done", { reviewStatus: "已复核" })];
    expect(records.filter(canSelectForQueue).map((record) => record.id)).toEqual(["new"]);
  });
  it("已完成的会话是已标注，优先于队列标记", () => {
    expect(annotationStatus(rec("done", { reviewStatus: "已复核", inQueue: false }))).toBe("已标注");
    expect(annotationStatus(rec("queued-done", { reviewStatus: "已复核", inQueue: true }))).toBe("已标注");
  });
  it("入队未完成或保存草稿的会话是待标注", () => {
    expect(annotationStatus(rec("pending", { inQueue: true }))).toBe("待标注");
    expect(annotationStatus(rec("draft", { reviewDraft: { scores: {}, conclusion: "", failReason: "", materialSufficient: true, missingType: "缺FAQ或SOP" } }))).toBe("待标注");
  });
  it("未入队且未完成的会话是未标注", () => {
    expect(annotationStatus(rec("new"))).toBe("未标注");
    expect(annotationStatus(rec("removed", { inQueue: false }))).toBe("未标注");
  });
  it("未抽中的会话不在队列，已抽中、已标注或有草稿的在队列", () => {
    expect(isQueued(rec("a"))).toBe(false);
    expect(isQueued(rec("a", { inQueue: true }))).toBe(true);
    expect(isQueued(rec("a", { reviewStatus: "已复核" }))).toBe(true);
    expect(isQueued(rec("a", { inQueue: false }))).toBe(false);
  });
});

describe("自动抽样", () => {
  it("点赞与点踩各自按独立名额抽取，不互相占用", () => {
    const records = [rec("down1", { userFeedback: "点踩" }), rec("down2", { userFeedback: "点踩" }), rec("up1", { userFeedback: "点赞" }), rec("up2", { userFeedback: "点赞" }), rec("plain")];
    const picks = autoSample(records, { ...none, down: 1, up: 2 });
    expect(picks.map((pick) => `${pick.source}:${pick.id}`)).toEqual(["点踩:down1", "点赞:up1", "点赞:up2"]);
    expect(sampleSummary(picks)).toEqual({ 点踩: 1, 点赞: 2, 低分: 0, 高分: 0 });
  });
  it("点踩名额不足不挪给点赞，点踩设零不影响点赞抽样", () => {
    const records = [rec("down", { userFeedback: "点踩" }), rec("up1", { userFeedback: "点赞" }), rec("up2", { userFeedback: "点赞" })];
    expect(autoSample(records, { ...none, down: 4, up: 1 }).map((pick) => pick.id)).toEqual(["down", "up1"]);
    expect(autoSample(records, { ...none, up: 2 }).map((pick) => pick.id)).toEqual(["up1", "up2"]);
  });
  it("旧反馈配额拆分保留总量，新独立配额优先恢复", () => {
    expect(restoreSampleQuota({ priority: 3, low: 0, high: 0 })).toEqual({ down: 2, up: 1, low: 0, high: 0 });
    expect(restoreSampleQuota({ priority: 24, down: 1, up: 3, low: 2, high: 4 })).toEqual({ down: 1, up: 3, low: 2, high: 4 });
  });
  it("设置下发和设备诊断不再产生优先信号", () => {
    expect(prioritySignals(rec("settings", { scenario: "设置下发" }))).toEqual([]);
    expect(prioritySignals(rec("diagnosis", { scenario: "设备诊断" }))).toEqual([]);
  });
  it("隐藏历史高风险场景标签，保留反馈与低分标签", () => {
    expect(samplingLabels(rec("legacy", { scenario: "设备诊断", queueSource: "反馈/高风险", queueSignals: ["高风险场景", "点赞"] }))).toEqual(["点赞"]);
    expect(samplingLabels(rec("low", { queueSource: "低分", machineTotal: 70, queueSignals: ["高风险场景"] }))).toEqual(["低分"]);
  });
  it("标签保留点赞反馈并去重", () => {
    expect(samplingLabels(rec("a", { userFeedback: "点赞", queueSignals: ["点赞"] }))).toEqual(["点赞"]);
  });
  it("标签显示点踩反馈", () => {
    expect(samplingLabels(rec("a", { userFeedback: "点踩" }))).toEqual(["点踩"]);
  });
  it("机器评分80分及以上显示高分，不依赖抽样来源", () => {
    expect(samplingLabels(rec("boundary", { machineTotal: 80 }))).toEqual(["高分"]);
    expect(samplingLabels(rec("above", { machineTotal: 100, queueSource: "低分" }))).toEqual(["高分"]);
    expect(samplingLabels(rec("below", { machineTotal: 79.9, queueSource: "高分" }))).toEqual([]);
  });
  it("机器评分70分及以下显示低分，不依赖抽样来源", () => {
    expect(samplingLabels(rec("boundary", { machineTotal: 70 }))).toEqual(["低分"]);
    expect(samplingLabels(rec("below", { machineTotal: 0, queueSource: "高分" }))).toEqual(["低分"]);
    expect(samplingLabels(rec("above", { machineTotal: 70.1, queueSource: "低分" }))).toEqual([]);
  });
  it("中间分数无分数标签，反馈标签可与分数标签并存", () => {
    expect(samplingLabels(rec("middle", { machineTotal: 75 }))).toEqual([]);
    expect(samplingLabels(rec("up", { machineTotal: 80, userFeedback: "点赞" }))).toEqual(["点赞", "高分"]);
    expect(samplingLabels(rec("down", { machineTotal: 70, userFeedback: "点踩" }))).toEqual(["点踩", "低分"]);
    expect(samplingLabels(rec("invalid", { machineTotal: Number.NaN }))).toEqual([]);
  });
  it("只有点踩和点赞是反馈优先信号", () => {
    expect(prioritySignals(rec("a", { userFeedback: "点踩" }))).toEqual(["点踩"]);
    expect(prioritySignals(rec("a", { userFeedback: "点赞" }))).toEqual(["点赞"]);
    expect(prioritySignals(rec("a", { sourceRow: { 是否用户纠正: "是" } }))).toEqual([]);
    expect(prioritySignals(rec("a", { sourceRow: { 是否转人工: "是" } }))).toEqual([]);
    expect(prioritySignals(rec("a", { toolSuccess: "否" }))).toEqual([]);
    expect(prioritySignals(rec("a", { toolSuccess: "是", sourceRow: { 是否转人工: "否" } }))).toEqual([]);
  });

  it.each([
    ["用户纠正", { sourceRow: { 是否用户纠正: "是" } }],
    ["转人工", { sourceRow: { 是否转人工: "是" } }],
    ["工具调用失败", { toolSuccess: "否" }],
  ] satisfies Array<[string, Partial<EvalRecord>]>)("%s不再优先抽样，历史对应标签也不显示", (label, patch) => {
    const removed = rec("removed", { ...patch, queueSignals: [label] });
    const records = [removed, rec("up", { userFeedback: "点赞" }), rec("down", { userFeedback: "点踩" })];
    expect(ids(records, { down: 5, up: 5 }, "点踩")).toEqual(["down"]);
    expect(samplingLabels(removed)).toEqual([]);
    expect(samplingLabels(rec("low", { ...patch, queueSource: "低分", machineTotal: 70, queueSignals: [label] }))).toEqual(["低分"]);
  });

  it("优先抽样只选有反馈的会话，不因设备诊断场景优先入选", () => {
    const records = [rec("plain", { machineTotal: 10 }), rec("down", { userFeedback: "点踩" }), rec("risk", { scenario: "设备诊断" })];
    expect(ids(records, { down: 5, up: 5 }, "点踩")).toEqual(["down"]);
  });

  it("低分抽样仅选各场景低于60分的会话，60分及无效分数不入选", () => {
    const records = [rec("k59", { machineTotal: 59.9 }), rec("k60", { machineTotal: 60 }), rec("k70", { machineTotal: 70 }), rec("d0", { scenario: "数据查询", machineTotal: 0 }), rec("d60", { scenario: "数据查询", machineTotal: 60 }), rec("nan", { machineTotal: Number.NaN }), rec("negative-infinity", { machineTotal: Number.NEGATIVE_INFINITY })];
    expect(ids(records, { low: 20 }, "低分")).toEqual(["k59", "d0"]);
  });
  it("高分抽样仅选各场景高于80分的会话，80分及无效分数不入选", () => {
    const records = [rec("k81", { machineTotal: 80.1 }), rec("k80", { machineTotal: 80 }), rec("k75", { machineTotal: 75 }), rec("d100", { scenario: "数据查询", machineTotal: 100 }), rec("d80", { scenario: "数据查询", machineTotal: 80 }), rec("nan", { machineTotal: Number.NaN }), rec("infinity", { machineTotal: Number.POSITIVE_INFINITY })];
    expect(ids(records, { high: 20 }, "高分")).toEqual(["k81", "d100"]);
  });
  it("低分题在同类场景内按机评分数从低到高选", () => {
    const records = [rec("k90", { machineTotal: 90 }), rec("k20", { machineTotal: 20 }), rec("k50", { machineTotal: 50 }), rec("d70", { scenario: "数据查询", machineTotal: 70 }), rec("d30", { scenario: "数据查询", machineTotal: 30 })];
    expect(ids(records, { low: 3 }, "低分")).toEqual(["k20", "d30", "k50"]);
  });

  it("高分题在同类场景内按机评分数从高到低选，且不重复低分已选的会话", () => {
    const records = [rec("k90", { machineTotal: 90 }), rec("k20", { machineTotal: 20 }), rec("d85", { scenario: "数据查询", machineTotal: 85 }), rec("d30", { scenario: "数据查询", machineTotal: 30 })];
    const picks = autoSample(records, { ...none, low: 2, high: 2 });
    expect(picks.map((pick) => `${pick.source}:${pick.id}`)).toEqual(["低分:k20", "低分:d30", "高分:k90", "高分:d85"]);
  });

  it("取消分层抽样后，反馈名额不足不再从其余样本补抽", () => {
    const records = [rec("down", { userFeedback: "点踩" }), ...Array.from({ length: 10 }, (_, i) => rec(`n${i}`))];
    const picks = autoSample(records, { down: 4, up: 0, low: 0, high: 0 });
    expect(picks.map((pick) => pick.id)).toEqual(["down"]);
    expect(sampleSummary(picks)).toEqual({ 点踩: 1, 点赞: 0, 低分: 0, 高分: 0 });
  });

  it("历史保存的分层配额不再触发抽样", () => {
    const legacyQuota = { down: 0, up: 0, low: 0, high: 0, stratified: 12 };
    expect(autoSample([rec("plain")], legacyQuota)).toEqual([]);
  });

  it("已在队列中的会话不会被重复抽到", () => {
    const records = [rec("queued", { inQueue: true, userFeedback: "点踩" }), rec("done", { reviewStatus: "已复核", machineTotal: 1 }), rec("free", { machineTotal: 59 })];
    expect(autoSample(records, { down: 5, up: 5, low: 5, high: 5 }).map((pick) => pick.id)).toEqual(["free"]);
  });
});
