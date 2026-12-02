import { describe, expect, it } from "vitest";
import { calcWeightedScore, hasDivergence } from "@/lib/eval-types";

describe("Maimai 五维度评分与人机分歧规则", () => {
  it("按 30%/30%/15%/15%/10% 权重计算百分制总分", () => {
    expect(
      calcWeightedScore({ intent: 5, accuracy: 5, clarity: 5, followup: 5, foxRelevance: 5 }),
    ).toBe(100);
    expect(
      calcWeightedScore({ intent: 4, accuracy: 0, clarity: 4, followup: 3, foxRelevance: 4 }),
    ).toBe(53);
  });

  it("结论不一致或分差 >= 15 分判定为人机分歧", () => {
    expect(hasDivergence("不通过", "通过", 70, 75)).toBe(true);
    expect(hasDivergence("通过", "通过", 90, 72)).toBe(true);
    expect(hasDivergence("通过", "通过", 80, 76)).toBe(false);
  });
});