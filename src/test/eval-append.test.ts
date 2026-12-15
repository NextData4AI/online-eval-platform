import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { parseReviewFile } from "@/lib/eval-import";
import { useEvalStore } from "@/lib/eval-store";
import { isQueued } from "@/lib/eval-sampling";
import { createReviewWorkbook } from "@/lib/eval-export";

const row = {
  序号: 1,
  对话日期: "2026-12-15",
  问题: "昨天发电量是多少？",
  答案: "18 kWh",
  "机器-回答-意图识别（30%；0—5分）": 5,
  "回答-准确度（30%；0—5分）": 2,
  "回答质量机器评分（100分）": 66,
  "机器评分结论（通过/不通过）": "不通过",
  不通过原因: "查询日期错误",
};

async function parse(...rows: (typeof row)[]) {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(rows), "机评明细");
  const buffer = XLSX.write(workbook, { type: "array", bookType: "xlsx" });
  return parseReviewFile({ arrayBuffer: async () => buffer } as File);
}

afterEach(() => window.localStorage.clear());

describe("追加机评明细", () => {
  it("保留机器评分列，纯机评表不产生人工草稿或自动入队", async () => {
    const records = await parse(row);
    const record = records[0]!;
    expect(record).toMatchObject({
      machineTotal: 66,
      machineConclusion: "不通过",
      machineScores: { intent: 5, accuracy: 2 },
      machineFailReason: "查询日期错误",
    });
    expect(record.reviewDraft).toBeUndefined();
    expect(isQueued(record)).toBe(false);
    const book = createReviewWorkbook(records);
    expect(XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]!]!)[0]).toMatchObject(row);
  });

  it("同日追加、跨日重用序号、重复上传和刷新均保留原分配及已提交结果", async () => {
    const initial = await parse(row, { ...row, 序号: 2 });
    const hook = renderHook(() => useEvalStore());
    act(() => {
      expect(hook.result.current.importRecords(initial)).toEqual({ added: 2, skipped: 0 });
      hook.result.current.assignRecords(
        [{ id: initial[0]!.id, source: "手动添加", signals: [] }],
        "operator-1",
      );
      hook.result.current.updateRecord(initial[1]!.id, {
        reviewStatus: "已复核",
        humanConclusion: "不通过",
        standardAnswer: "应查询昨天的数据",
        calibrationReason: "日期错误",
      });
    });
    const before = hook.result.current.records;
    const extra = { ...row, 问题: "今天发电量是多少？" };
    const daily = await parse(row, extra, extra, { ...row, 对话日期: "2026-12-16" });
    act(() => {
      expect(hook.result.current.importRecords(daily)).toEqual({ added: 2, skipped: 2 });
      expect(hook.result.current.importRecords(daily)).toEqual({ added: 0, skipped: 4 });
    });
    hook.unmount();
    const restored = renderHook(() => useEvalStore());
    const records = restored.result.current.records;
    expect(records).toHaveLength(4);
    expect(records.slice(2)).toEqual(before);
    expect(records[0]?.sourceRow?.["序号"]).toBe(1);
    expect(records.map((record) => record.seq)).toEqual([3, 4, 1, 2]);
    expect(new Set(records.map((record) => record.id)).size).toBe(4);
    expect(records.slice(0, 2).some(isQueued)).toBe(false);
    restored.unmount();
  });
});
