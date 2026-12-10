import { describe, expect, it } from "vitest";
import { completeScores, validateReview, validateDraftScores, calcExecutionScore, initializeExecutionScores } from "@/lib/eval-review";
import { calcWeightedScore, type ReviewDraft } from "@/lib/eval-types";

const draft: ReviewDraft = {
  scores: { intent: 4.5, accuracy: 3, clarity: 4, followup: 3.5, foxRelevance: 4 },
  conclusion: "通过",
  failReason: "",
  materialSufficient: true,
  missingType: "缺FAQ或SOP",
};

describe("人工填写提交", () => {
  it("执行质量五个维度默认不适用且可直接提交", () => {
    const executionScores = initializeExecutionScores();
    expect(executionScores).toEqual({ planning: "不适用", retrieval: "不适用", tools: "不适用", verification: "不适用", efficiency: "不适用" });
    expect(validateReview({ ...draft, executionScores })).toBeUndefined();
    expect(calcExecutionScore(executionScores)).toBeUndefined();
  });
  it("已有评分和待核验项保持不变，仅空缺维度默认不适用", () => {
    expect(initializeExecutionScores({ planning: 0, retrieval: 4, tools: "待核验" })).toEqual({ planning: 0, retrieval: 4, tools: "待核验", verification: "不适用", efficiency: "不适用" });
  });
  it("执行质量五个维度必须完整填写", () => {
    expect(validateReview({ ...draft, executionScores: { planning: 4 } })).toBeDefined();
    expect(validateReview({ ...draft, executionScores: { planning: 4, retrieval: 4, tools: 4, verification: 4, efficiency: 4 } })).toBeUndefined();
  });
  it("历史待核验项补评分或选择不适用后可以提交", () => {
    const pending: ReviewDraft = { ...draft, executionScores: { planning: "待核验", retrieval: 4, tools: 4, verification: 4, efficiency: 4 } };
    expect(validateDraftScores(pending)).toBeUndefined();
    expect(validateReview(pending)).toContain("填写分数或选择「不适用」");
    expect(validateReview({ ...pending, executionScores: { ...pending.executionScores, planning: 4 } })).toBeUndefined();
    expect(validateReview({ ...pending, executionScores: { ...pending.executionScores, planning: "不适用" } })).toBeUndefined();
  });
  it("执行质量不适用项不计入分母", () => {
    expect(calcExecutionScore({ planning: 4, retrieval: 4, tools: "不适用", verification: 4, efficiency: 4 }, 4)).toBe(100);
  });
  it("兼容四分制且不能输入五分", () => {
    expect(completeScores({ intent: 4, accuracy: 4, clarity: 4, followup: 4, foxRelevance: 4 }, 4)).toBeDefined();
    expect(completeScores({ ...draft.scores, intent: 5 }, 4)).toBeUndefined();
    expect(calcExecutionScore({ planning: 4, retrieval: 4, tools: 4, verification: 4, efficiency: 4 }, 4)).toBe(100);
  });
  it("五维分数全部填写后才可提交", () => {
    expect(validateReview({ ...draft, scores: { intent: 4 } })).toBeDefined();
    expect(validateReview(draft)).toBeUndefined();
  });
  it("支持半分并计算人工百分制总分", () => {
    const scores = completeScores(draft.scores);
    if (!scores) throw new Error("Missing scores");
    expect(calcWeightedScore(scores)).toBe(75.5);
  });
  it("分数须在 0 到 5 分内", () => {
    expect(completeScores({ ...draft.scores, intent: 6 })).toBeUndefined();
    expect(completeScores({ ...draft.scores, intent: -0.5 })).toBeUndefined();
    expect(completeScores({ ...draft.scores, intent: 0 })?.intent).toBe(0);
  });
  it("结论不得空白", () => {
    expect(validateReview({ ...draft, conclusion: "" })).toBeDefined();
  });
  it("低于 75 分只能判为不通过，75 分及以上只能判为通过", () => {
    const low = { ...draft, scores: { ...draft.scores, intent: 4 } };
    expect(validateReview(low)).toContain("低于 75 分");
    expect(validateDraftScores(low)).toContain("低于 75 分");
    expect(validateReview({ ...low, conclusion: "不通过", failReason: "证据不足" })).toBeUndefined();

    const threshold = { ...draft, scores: { intent: 4, accuracy: 4, clarity: 3.5, followup: 3.5, foxRelevance: 3 } };
    expect(calcWeightedScore(threshold.scores)).toBe(75);
    expect(validateReview(threshold)).toBeUndefined();
    expect(validateReview({ ...threshold, scoreScale: 4, scores: { intent: 3, accuracy: 3, clarity: 3, followup: 3, foxRelevance: 3 } })).toBeUndefined();
    for (const passingDraft of [threshold, draft]) {
      const invalid = { ...passingDraft, conclusion: "不通过" as const, failReason: "人工理由" };
      expect(validateDraftScores(invalid)).toContain("结论须为通过");
      expect(validateReview(invalid)).toContain("结论须为通过");
    }
  });
  it("不通过必须填写人工理由", () => {
    const failed = { ...draft, scores: { ...draft.scores, intent: 4 }, conclusion: "不通过" as const };
    expect(validateReview({ ...failed, failReason: " " })).toContain("请填写不通过原因");
    expect(validateReview({ ...failed, failReason: "未利用上下文" })).toBeUndefined();
  });
});
