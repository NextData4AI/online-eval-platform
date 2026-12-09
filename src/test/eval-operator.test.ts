import { describe, expect, it } from "vitest";
import { CURRENT_OPERATOR, currentReviewerPatch, reviewerName } from "@/lib/eval-operator";

describe("标注人对应当前用户", () => {
  it("提交时记录右上角的 xiaorui", () => {
    expect(CURRENT_OPERATOR.displayName).toBe("xiaorui");
    expect(currentReviewerPatch()).toEqual({ reviewedByName: "xiaorui" });
    expect(reviewerName(currentReviewerPatch())).toBe("xiaorui");
  });
  it("读取已保存标注人而非当前用户", () => {
    expect(reviewerName({ reviewedByName: "其他标注人" })).toBe("其他标注人");
  });
  it("不把历史或缺失归属改成 xiaorui", () => {
    expect(reviewerName({ reviewedByOperatorId: "operator-1" })).toBe("历史标注");
    expect(reviewerName({})).toBe("—");
  });
});