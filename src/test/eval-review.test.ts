import { describe, expect, it } from "vitest";
import { completeScores, validateReview } from "@/lib/eval-review";
import { calcWeightedScore, type ReviewDraft } from "@/lib/eval-types";

const draft: ReviewDraft = {
  scores: { intent: 4.5, accuracy: 3, clarity: 4, followup: 3.5, foxRelevance: 4 },
  conclusion: "通过",
  failReason: "",
  materialSufficient: true,
  missingType: "缺FAQ或SOP",
};

describe("人工填写提交", () => {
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
  it("不通过必须填写人工理由", () => {
    expect(validateReview({ ...draft, conclusion: "不通过", failReason: " " })).toBeDefined();
    expect(
      validateReview({ ...draft, conclusion: "不通过", failReason: "未利用上下文" }),
    ).toBeUndefined();
  });
});
