import { describe, expect, it } from "vitest";
import { queuePatches } from "@/lib/eval-queue";
import { autoSample, isQueued } from "@/lib/eval-sampling";
import { inDataset } from "@/lib/eval-dataset";
import type { EvalRecord } from "@/lib/eval-types";

const base: EvalRecord = { id: "one", seq: 1, date: "2026-12-09", isVoice: "否", plantName: "电站", plantStatus: "正常", country: "中国", toolName: "", toolSuccess: "", userFeedback: "点踩", fromRecommendation: false, question: "问题", thinking: "", answer: "回答", context: "", scenario: "知识问答", machineScores: { intent: 3, accuracy: 3, clarity: 3, followup: 3, foxRelevance: 3 }, machineTotal: 50, machineConclusion: "不通过", machineFailReason: "错误", reviewStatus: "待复核" };

describe("统一人工标注队列", () => {
  it("手动添加不需要接收人，也不生成派单身份", () => {
    expect(queuePatches([base], [{ id: "one", source: "手动添加", signals: [] }]).get("one"))
      .toEqual({ inQueue: true, queueSource: "手动添加", queueSignals: [] });
  });
  it("自动抽样直接入队，保留反馈来源", () => {
    expect(queuePatches([base], autoSample([base], { down: 1, up: 0, low: 0, high: 0 })).get("one"))
      .toEqual({ inQueue: true, queueSource: "点踩", queueSignals: ["点踩"] });
  });
  it("历史管理员、运营和未分配任务全部属于统一队列", () => {
    const records = ["admin", "operator-1", "operator-2"].map((id) => ({ ...base, id, inQueue: true, assignedOperatorId: id }));
    expect([...records, { ...base, inQueue: true }].filter(isQueued).map((record) => record.id)).toEqual(["admin", "operator-1", "operator-2", "one"]);
  });
  it("已入队记录不能重复添加或覆盖历史身份", () => {
    expect(queuePatches([{ ...base, inQueue: true, assignedOperatorId: "operator-1" }], [{ id: "one", source: "手动添加", signals: [] }]).size).toBe(0);
  });
  it("所有历史标注人及无归属已标注结果都在已标注会话中", () => {
    const records = ["admin", "operator-1", "operator-2"].map((id) => ({ ...base, id, reviewStatus: "已复核" as const, reviewedByOperatorId: id }));
    expect([...records, { ...base, reviewStatus: "已复核" as const }, base].filter((record) => inDataset(record, "全部")).map((record) => record.id)).toEqual(["admin", "operator-1", "operator-2", "one"]);
  });
});