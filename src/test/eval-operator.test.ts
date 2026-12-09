import { describe, expect, it } from "vitest";
import { backfillConfirmedReviewers, CURRENT_OPERATOR, currentReviewerPatch, reviewerName } from "@/lib/eval-operator";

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
  it("仅补齐用户确认的四条已标注会话，保留其他字段和未标注记录", () => {
    const completed = Array.from({ length: 4 }, (_, id) => ({ id, reviewStatus: "已复核" as const, reviewedByName: "历史标注", humanTotal: 85 }));
    const pending = { id: 5, reviewStatus: "待复核" as const, reviewedByName: "", humanTotal: 0 };
    const corrected = backfillConfirmedReviewers([...completed, pending]);
    expect(corrected.slice(0, 4)).toEqual(completed.map((record) => ({ ...record, reviewedByName: "xiaorui" })));
    expect(corrected[4]).toBe(pending);
  });
  it("不是四条已标注时不进行历史归属修正", () => {
    const records = [{ reviewStatus: "已复核" as const, reviewedByName: "其他标注人" }];
    expect(backfillConfirmedReviewers(records)).toBe(records);
  });
});