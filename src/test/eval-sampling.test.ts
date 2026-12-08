import { describe, expect, it } from "vitest";
import { autoSample, isQueued, prioritySignals, sampleSummary, samplingLabels } from "@/lib/eval-sampling";
import type { EvalRecord } from "@/lib/eval-types";

const base: EvalRecord = { id: "s", seq: 1, date: "2026-12-08", isVoice: "否", plantName: "电站A", plantStatus: "正常", country: "中国", toolName: "无", toolSuccess: "-", userFeedback: "未评价", fromRecommendation: false, question: "功率查询", thinking: "", answer: "", context: "", scenario: "知识问答", machineScores: { intent: 5, accuracy: 5, clarity: 5, followup: 5, foxRelevance: 5 }, machineTotal: 80, machineConclusion: "通过", machineFailReason: "", reviewStatus: "待复核" };
const rec = (id: string, patch: Partial<EvalRecord> = {}): EvalRecord => ({ ...base, id, ...patch });
const none = { priority: 0, low: 0, high: 0, stratified: 0 };
const ids = (records: EvalRecord[], quota: Partial<typeof none>, source: string) => autoSample(records, { ...none, ...quota }, () => 0).filter((pick) => pick.source === source).map((pick) => pick.id);

describe("标注队列范围", () => {
  it("未抽中的会话不在队列，已抽中、已标注或有草稿的在队列", () => {
    expect(isQueued(rec("a"))).toBe(false);
    expect(isQueued(rec("a", { inQueue: true }))).toBe(true);
    expect(isQueued(rec("a", { reviewStatus: "已复核" }))).toBe(true);
    expect(isQueued(rec("a", { inQueue: false }))).toBe(false);
  });
});

describe("自动抽样", () => {
  it("设置下发和设备诊断不再产生优先信号", () => {
    expect(prioritySignals(rec("settings", { scenario: "设置下发" }))).toEqual([]);
    expect(prioritySignals(rec("diagnosis", { scenario: "设备诊断" }))).toEqual([]);
  });
  it("隐藏历史高风险场景标签，保留反馈与低分标签", () => {
    expect(samplingLabels(rec("legacy", { scenario: "设备诊断", queueSource: "反馈/高风险", queueSignals: ["高风险场景", "点赞"] }))).toEqual(["点赞"]);
    expect(samplingLabels(rec("low", { queueSource: "低分", queueSignals: ["高风险场景"] }))).toEqual(["低分"]);
  });
  it("标签保留点赞反馈并去重", () => {
    expect(samplingLabels(rec("a", { userFeedback: "点赞", queueSignals: ["点赞"] }))).toEqual(["点赞"]);
  });
  it("标签显示点踩反馈", () => {
    expect(samplingLabels(rec("a", { userFeedback: "点踩" }))).toEqual(["点踩"]);
  });
  it("低分标签来自已保存的低分抽样来源，而非固定分数线", () => {
    expect(samplingLabels(rec("a", { queueSource: "低分", machineTotal: 80 }))).toEqual(["低分"]);
    expect(samplingLabels(rec("b", { machineTotal: 10 }))).toEqual([]);
  });
  it("高分标签来自已保存的高分抽样来源", () => {
    expect(samplingLabels(rec("a", { queueSource: "高分" }))).toEqual(["高分"]);
    expect(samplingLabels(rec("b", { machineTotal: 100 }))).toEqual([]);
  });
  it("点踩、点赞、用户纠正、转人工、工具调用失败都算优先信号", () => {
    expect(prioritySignals(rec("a", { userFeedback: "点踩" }))).toEqual(["点踩"]);
    expect(prioritySignals(rec("a", { userFeedback: "点赞" }))).toEqual(["点赞"]);
    expect(prioritySignals(rec("a", { sourceRow: { 是否用户纠正: "是" } }))).toEqual(["用户纠正"]);
    expect(prioritySignals(rec("a", { sourceRow: { 是否转人工: "是" } }))).toEqual(["转人工"]);
    expect(prioritySignals(rec("a", { toolSuccess: "否" }))).toEqual(["工具调用失败"]);
    expect(prioritySignals(rec("a", { toolSuccess: "是", sourceRow: { 是否转人工: "否" } }))).toEqual([]);
  });

  it("优先抽样只选有反馈的会话，不因设备诊断场景优先入选", () => {
    const records = [rec("plain", { machineTotal: 10 }), rec("down", { userFeedback: "点踩" }), rec("risk", { scenario: "设备诊断" })];
    expect(ids(records, { priority: 5 }, "反馈")).toEqual(["down"]);
  });

  it("低分题在同类场景内按机评分数从低到高选", () => {
    const records = [rec("k90", { machineTotal: 90 }), rec("k20", { machineTotal: 20 }), rec("k50", { machineTotal: 50 }), rec("d70", { scenario: "数据查询", machineTotal: 70 }), rec("d30", { scenario: "数据查询", machineTotal: 30 })];
    expect(ids(records, { low: 3 }, "低分")).toEqual(["k20", "d30", "k50"]);
  });

  it("高分题在同类场景内按机评分数从高到低选，且不重复低分已选的会话", () => {
    const records = [rec("k90", { machineTotal: 90 }), rec("k20", { machineTotal: 20 }), rec("d70", { scenario: "数据查询", machineTotal: 70 }), rec("d30", { scenario: "数据查询", machineTotal: 30 })];
    const picks = autoSample(records, { ...none, low: 2, high: 2 }, () => 0);
    expect(picks.map((pick) => `${pick.source}:${pick.id}`)).toEqual(["低分:k20", "低分:d30", "高分:k90", "高分:d70"]);
  });

  it("其余样本按场景与国家比例分层抽样", () => {
    const records = [
      ...Array.from({ length: 6 }, (_, i) => rec(`cn${i}`)),
      ...Array.from({ length: 3 }, (_, i) => rec(`de${i}`, { country: "德国" })),
      ...Array.from({ length: 1 }, (_, i) => rec(`q${i}`, { scenario: "数据查询" })),
    ];
    const picked = ids(records, { stratified: 5 }, "分层抽样");
    expect(picked.filter((id) => id.startsWith("cn"))).toHaveLength(3);
    expect(picked.filter((id) => id.startsWith("de"))).toHaveLength(2);
    expect(picked).toHaveLength(5);
  });

  it("前面没用完的名额并入分层抽样，保持每日入队量稳定", () => {
    const records = [rec("down", { userFeedback: "点踩" }), ...Array.from({ length: 10 }, (_, i) => rec(`n${i}`))];
    const summary = sampleSummary(autoSample(records, { priority: 4, low: 0, high: 0, stratified: 2 }, () => 0));
    expect(summary).toEqual({ "反馈": 1, 低分: 0, 高分: 0, 分层抽样: 5 });
  });

  it("已在队列中的会话不会被重复抽到", () => {
    const records = [rec("queued", { inQueue: true, userFeedback: "点踩" }), rec("done", { reviewStatus: "已复核", machineTotal: 1 }), rec("free")];
    expect(autoSample(records, { priority: 5, low: 5, high: 5, stratified: 5 }, () => 0).map((pick) => pick.id)).toEqual(["free"]);
  });
});
