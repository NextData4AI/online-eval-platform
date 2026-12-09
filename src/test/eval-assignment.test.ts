import { describe, expect, it } from "vitest";
import { assignmentPatches, inOperatorQueue } from "@/lib/eval-assignment";
import { autoSample } from "@/lib/eval-sampling";
import type { EvalRecord } from "@/lib/eval-types";

const base: EvalRecord = { id: "one", seq: 1, date: "2026-12-09", isVoice: "否", plantName: "电站", plantStatus: "正常", country: "中国", toolName: "", toolSuccess: "", userFeedback: "点踩", fromRecommendation: false, question: "问题", thinking: "", answer: "回答", context: "", scenario: "知识问答", machineScores: { intent: 3, accuracy: 3, clarity: 3, followup: 3, foxRelevance: 3 }, machineTotal: 50, machineConclusion: "不通过", machineFailReason: "错误", reviewStatus: "待复核" };
describe("Demo 运营派单", () => {
  it("手动勾选派入指定运营的队列，其他运营不可见", () => {
    const patches = assignmentPatches([base], [{ id: "one", source: "手动添加", signals: [] }], "operator-2");
    const record = { ...base, ...patches.get("one") };
    expect(record.assignedOperatorId).toBe("operator-2");
    expect(inOperatorQueue(record, "operator-2")).toBe(true);
    expect(inOperatorQueue(record, "operator-1")).toBe(false);
    expect(record.machineTotal).toBe(50);
  });
  it("自动抽样保留来源并派给所选运营", () => {
    const picks = autoSample([base], { down: 1, up: 0, low: 0, high: 0 });
    const patch = assignmentPatches([base], picks, "operator-1").get("one");
    expect(patch).toEqual({ inQueue: true, assignedOperatorId: "operator-1", queueSource: "点踩", queueSignals: ["点踩"] });
  });
  it("已入队不能重复派发或覆盖已有归属", () => {
    expect(assignmentPatches([{ ...base, inQueue: true, assignedOperatorId: "operator-1" }], [{ id: "one", source: "手动添加", signals: [] }], "operator-2").size).toBe(0);
  });
  it("未选择运营不能派发", () => {
    expect(() => assignmentPatches([base], [], "")).toThrow("请选择运营");
  });
  it("历史未分配会话不进入任何个人队列", () => {
    expect(inOperatorQueue({ ...base, inQueue: true }, "operator-1")).toBe(false);
  });
});