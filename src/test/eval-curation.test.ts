import { describe, expect, it } from "vitest";
import { buildCaseCuration, canCurateCase } from "@/lib/eval-curation";
import type { EvalRecord } from "@/lib/eval-types";

const record: EvalRecord = {
  id: "curation-1", seq: 1, date: "2026-12-07", isVoice: "否", plantName: "测试电站", plantStatus: "正常", country: "中国", toolName: "无", toolSuccess: "不适用", userFeedback: "未评价", fromRecommendation: false,
  question: "当前功率是多少？", thinking: "", answer: "未查询便声称成功", context: "", scenario: "数据查询",
  machineScores: { intent: 5, accuracy: 5, clarity: 5, followup: 5, foxRelevance: 5 }, machineTotal: 100, machineConclusion: "通过", machineFailReason: "",
  reviewStatus: "已复核", humanConclusion: "不通过", hasDivergence: true, divergenceResolved: false, finalConclusion: "不通过",
};

describe("分歧裁定后案例沉淀", () => {
  it("裁定完成前不能沉淀，完成后才允许", () => {
    expect(canCurateCase(record)).toBe(false);
    expect(typeof buildCaseCuration(record, "错误", "修正")).toBe("string");
    expect(canCurateCase({ ...record, divergenceResolved: true })).toBe(true);
  });
  it("按最终通过裁定收入优秀案例，而不是原人工结论", () => {
    expect(buildCaseCuration({ ...record, divergenceResolved: true, finalConclusion: "通过" }, "", "")).toEqual({ casePool: "优秀案例", addedToGolden: true, addedToRegression: false });
  });
  it("最终不通过须填写差案例依据与改进目标", () => {
    const resolved = { ...record, divergenceResolved: true };
    expect(typeof buildCaseCuration(resolved, " ", "实际查询")).toBe("string");
    expect(typeof buildCaseCuration(resolved, "虚报成功", " ")).toBe("string");
    expect(buildCaseCuration(resolved, " 虚报成功 ", " 实际查询 ")).toEqual({ casePool: "差案例库", badCaseWhy: "虚报成功", badCaseHowToImprove: "实际查询", addedToRegression: true, addedToGolden: false });
  });
});