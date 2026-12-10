import { describe, expect, it } from "vitest";
import { assignmentPatches } from "@/lib/eval-queue";
import { canSeeEvaluation, CURRENT_OPERATOR, DEMO_REVIEWERS, ownsAnnotation } from "@/lib/eval-operator";
import { autoSample, isQueued } from "@/lib/eval-sampling";
import { inDataset } from "@/lib/eval-dataset";
import type { EvalRecord } from "@/lib/eval-types";

const base: EvalRecord = { id: "one", seq: 1, date: "2026-12-09", isVoice: "否", plantName: "电站", plantStatus: "正常", country: "中国", toolName: "", toolSuccess: "", userFeedback: "点踩", fromRecommendation: false, question: "问题", thinking: "", answer: "回答", context: "", scenario: "知识问答", machineScores: { intent: 3, accuracy: 3, clarity: 3, followup: 3, foxRelevance: 3 }, machineTotal: 50, machineConclusion: "不通过", machineFailReason: "错误", reviewStatus: "待复核" };

describe("人工标注分发", () => {
  it("手动分发记录接收人并加入队列", () => {
    expect(assignmentPatches([base], [{ id: "one", source: "手动添加", signals: [] }], "operator-1").get("one"))
      .toEqual({ inQueue: true, assignedOperatorId: "operator-1", queueSource: "手动添加", queueSignals: [] });
  });
  it("分发抽样结果时保留反馈来源", () => {
    expect(assignmentPatches([base], autoSample([base], { down: 1, up: 0, low: 0, high: 0 }), "operator-1").get("one"))
      .toEqual({ inQueue: true, assignedOperatorId: "operator-1", queueSource: "点踩", queueSignals: ["点踩"] });
  });
  it("历史管理员、运营和未分配任务全部属于统一队列", () => {
    const records = ["admin", "operator-1", "operator-2"].map((id) => ({ ...base, id, inQueue: true, assignedOperatorId: id }));
    expect([...records, { ...base, inQueue: true }].filter(isQueued).map((record) => record.id)).toEqual(["admin", "operator-1", "operator-2", "one"]);
  });
  it("已入队记录不能重复添加或覆盖历史身份", () => {
    expect(assignmentPatches([{ ...base, inQueue: true, assignedOperatorId: "operator-1" }], [{ id: "one", source: "手动添加", signals: [] }], "operator-2").size).toBe(0);
  });
  it("历史未分发的排队任务派发后保留抽样和草稿", () => {
    const record: EvalRecord = { ...base, inQueue: true, queueSource: "低分", queueSignals: ["点踩"], reviewDraft: { scores: { intent: 4 }, conclusion: "", failReason: "", materialSufficient: true, missingType: "缺FAQ或SOP" } };
    const patch = assignmentPatches([record], [{ id: record.id, source: "手动添加", signals: [] }], "operator-1").get(record.id);
    expect(patch).toEqual({ inQueue: true, assignedOperatorId: "operator-1", queueSource: "低分", queueSignals: ["点踩"] });
    expect({ ...record, ...patch }.reviewDraft).toBe(record.reviewDraft);
  });
  it("管理员看全量，标注人员只看自己的队列与已标注数据集", () => {
    const [first, second] = DEMO_REVIEWERS;
    const assigned = { ...base, inQueue: true, assignedOperatorId: first.id };
    const completed = { ...assigned, reviewStatus: "已复核" as const, reviewedByOperatorId: first.id };
    expect(canSeeEvaluation(assigned, first)).toBe(true);
    expect(ownsAnnotation(assigned, first)).toBe(true);
    expect(ownsAnnotation(assigned, CURRENT_OPERATOR)).toBe(false);
    expect(canSeeEvaluation(assigned, second)).toBe(false);
    expect(canSeeEvaluation(completed, first)).toBe(true);
    expect(canSeeEvaluation(completed, second)).toBe(false);
    expect(canSeeEvaluation({ ...base, inQueue: true }, first)).toBe(false);
    expect(canSeeEvaluation(assigned, CURRENT_OPERATOR)).toBe(true);
    expect(canSeeEvaluation(completed, CURRENT_OPERATOR)).toBe(true);
  });
  it("所有历史标注人及无归属已标注结果都在已标注会话中", () => {
    const records = ["admin", "operator-1", "operator-2"].map((id) => ({ ...base, id, reviewStatus: "已复核" as const, reviewedByOperatorId: id }));
    expect([...records, { ...base, reviewStatus: "已复核" as const }, base].filter((record) => inDataset(record, "全部")).map((record) => record.id)).toEqual(["admin", "operator-1", "operator-2", "one"]);
  });
});
