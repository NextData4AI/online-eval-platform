import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import batch from "@/data/completed-human-reviews.json";
import { mergeCompletedImport } from "@/lib/eval-completed-import";
import { parseReviewFile } from "@/lib/eval-import";
import { overviewStats, filterMachineOverview } from "@/lib/eval-overview";
import { recordRelation, inDataset } from "@/lib/eval-dataset";
import { autoSample, DEFAULT_QUOTA, samplingLabels } from "@/lib/eval-sampling";
import type { EvalRecord } from "@/lib/eval-types";

const imported = batch as EvalRecord[];
const first = imported[0];
if (!first) throw new Error("Missing uploaded batch");
const sample: EvalRecord = first;

describe("上传的历史人工评测结果", () => {
  it("保留165条已评测结果，54条通过、111条不通过以及原表五维总分", () => {
    expect(imported).toHaveLength(165);
    expect(new Set(imported.map((record) => record.id)).size).toBe(165);
    expect(imported.filter((record) => record.reviewStatus === "已复核")).toHaveLength(165);
    expect(imported.filter((record) => record.humanConclusion === "通过")).toHaveLength(54);
    expect(imported.filter((record) => record.humanConclusion === "不通过")).toHaveLength(111);
    for (const record of imported) {
      expect(record.humanTotal).toBe(record.sourceRow?.["回答质量人工评分（100分）"]);
      expect(record.humanFailReason).toBe(record.sourceRow?.["不通过原因"]);
      expect(record.humanScoreScale).toBe(5);
      expect(record.reviewedByName).toBeUndefined();
      expect(record.annotationMode).toBeUndefined();
      expect(record.datasetSelections).toEqual([]);
      expect(inDataset(record, "全部")).toBe(true);
    }
  });
  it("没有机评列不生成机评统计、人机关系或低分抽样", () => {
    const stats = overviewStats(imported);
    expect(stats.machineCount).toBe(0);
    expect(stats.comparisonTotal).toBe(0);
    expect(stats.machineDimensions.every((dim) => dim.score === undefined)).toBe(true);
    expect(filterMachineOverview(imported, "", "全部", "全部")).toEqual([]);
    expect(recordRelation(sample)).toBeUndefined();
    expect(autoSample(imported, DEFAULT_QUOTA)).toEqual([]);
    expect(samplingLabels(sample)).not.toContain("低分");
  });
  it("匹配已有未标注会话时只补人工结果，保留机评与会话数据", () => {
    const saved: EvalRecord = { ...sample, id: "existing", reviewStatus: "待复核", machineEvaluationMissing: false, machineTotal: 89, machineConclusion: "通过", machineFailReason: "原机评理由", answer: "原回答", sourceRow: { AI评分: 89 }, inQueue: true };
    const result = mergeCompletedImport([saved], [sample]);
    expect(result).toHaveLength(1);
    expect(result[0]?.id).toBe("existing");
    expect(result[0]?.humanTotal).toBe(sample.humanTotal);
    expect(result[0]?.reviewStatus).toBe("已复核");
    expect(result[0]?.machineTotal).toBe(89);
    expect(result[0]?.machineConclusion).toBe("通过");
    expect(result[0]?.machineEvaluationMissing).toBe(false);
    expect(result[0]?.machineFailReason).toBe("原机评理由");
    expect(result[0]?.answer).toBe("原回答");
    expect(result[0]?.sourceRow?.["AI评分"]).toBe(89);
  });
  it("保留已有完成标注，不重复追加；新记录不自动入队", () => {
    const saved = { ...sample, id: "existing", humanTotal: 98, reviewedByName: "原标注人" };
    const result = mergeCompletedImport([saved], imported);
    expect(result).toHaveLength(165);
    expect(result[0]).toEqual(saved);
    expect(mergeCompletedImport(result, imported)).toEqual(result);
    expect(result.slice(1).every((record) => record.inQueue === false)).toBe(true);
  });
  it("历史表中2条缺理由保留为空，常规上传仍要求不通过理由", async () => {
    expect(imported.filter((record) => record.humanConclusion === "不通过" && !record.humanFailReason)).toHaveLength(2);
    const rows = imported.map((record) => record.sourceRow ?? {});
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(rows), "人工复核表");
    const buffer = XLSX.write(workbook, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    const file = { arrayBuffer: async () => buffer } as File;
    expect((await parseReviewFile(file)).filter((record) => record.reviewStatus === "已复核")).toHaveLength(163);
    expect((await parseReviewFile(file, 1, { historicalCompleted: true })).filter((record) => record.reviewStatus === "已复核")).toHaveLength(165);
  });
});