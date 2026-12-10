import { describe, expect, it } from "vitest";
import { backfillConfirmedReviewers, CURRENT_OPERATOR, currentReviewerPatch, DEMO_REVIEWERS, queueAnnotatorName, reviewerName } from "@/lib/eval-operator";

describe("标注人对应当前用户", () => {
  it("提交时记录右上角的 xiaorui", () => {
    expect(CURRENT_OPERATOR.displayName).toBe("xiaorui");
    expect(currentReviewerPatch()).toEqual({ reviewedByName: "xiaorui", reviewedByOperatorId: "admin" });
    expect(reviewerName(currentReviewerPatch())).toBe("xiaorui");
  });
  it("提交时保存当前标注人员的身份和显示名", () => {
    expect(currentReviewerPatch(DEMO_REVIEWERS[0])).toEqual({ reviewedByName: "标注人员 1", reviewedByOperatorId: "operator-1" });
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
  it("待标注按接收人，已标注优先读取实际提交人", () => {
    const assignment = { assignedOperatorId: DEMO_REVIEWERS[0].id };
    const submission = currentReviewerPatch(DEMO_REVIEWERS[1]);
    expect(queueAnnotatorName({ reviewStatus: "待复核", ...assignment, ...submission })).toBe("标注人员 1");
    expect(queueAnnotatorName({ reviewStatus: "已复核", ...assignment, ...submission })).toBe("标注人员 2");
  });
  it("标注人员滤项支持旧记录及缺失的人员信息", () => {
    expect(queueAnnotatorName({ reviewStatus: "已复核", reviewedByName: " 旧标注人 " })).toBe("旧标注人");
    expect(queueAnnotatorName({ reviewStatus: "已复核", reviewedByOperatorId: CURRENT_OPERATOR.id })).toBe("xiaorui");
    expect(queueAnnotatorName({ reviewStatus: "已复核" })).toBe("未记录标注人");
    expect(queueAnnotatorName({ reviewStatus: "待复核" })).toBe("未分配");
  });
});
