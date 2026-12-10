import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { parseReviewFile } from "@/lib/eval-import";
import { createReviewWorkbook } from "@/lib/eval-export";

const row = {
  序号: 1,
  对话日期: "2026/11/23",
  是否来自推荐问题: "否",
  问题: "Ich möchte eine FOX ESS Wallbox A011KS1-E-B-WO Einbauen",
  "回答-意图识别（30%；0—5分）": "",
  "回答-准确度（30%；0—5分）": "",
  "回答-易懂性（15%；0—5分）": "",
  "回答-问题后续逻辑（15%；0—5分）": "",
  "回答-与FOX平台关联度（10%；0—5分）": "",
  "回答质量人工评分（100分）": "",
  "人工评分结论（通过/不通过）": "",
  不通过原因: "",
  "AI-回答-意图识别（30%；0—5分）": 4,
  "AI-回答-准确度（30%；0—5分）": 3.5,
  "AI-回答-易懂性（15%；0—5分）": 4.5,
  "AI-回答-问题后续逻辑（15%；0—5分）": 3.5,
  "AI-回答-与FOX平台关联度（10%；0—5分）": 4,
  "回答质量AI评分（100分）": 77,
  "AI评分结论（通过/不通过）": "通过",
  AI不通过原因: "AI 专有理由",
};

async function parse(source: Record<string, unknown> = row) {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet([source]), "人工与AI评分");
  const buffer = XLSX.write(workbook, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  return parseReviewFile({ arrayBuffer: async () => buffer } as File);
}

describe("真实待复核表结构", () => {
  it("原文和中文对话分开导入", async () => {
    const record = (await parse({ ...row, 中文问题: "安装充电桩", 原文对话记录: "User: Hello", 中文翻译对话记录: "用户：你好" }))[0];
    expect(record?.question).toBe(row.问题);
    expect(record?.originalConversation).toBe("User: Hello");
    expect(record?.translatedConversation).toBe("用户：你好");
  });
  it("执行质量和满分导出后能够回读", async () => {
    const record = (await parse())[0];
    if (!record) throw new Error("Missing record");
    const wb = createReviewWorkbook([{ ...record, humanExecutionScores: { planning: 4, retrieval: 3, tools: "不适用", verification: 4, efficiency: 2 }, humanScoreScale: 4 }]);
    const buffer = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    const restored = (await parseReviewFile({ arrayBuffer: async () => buffer } as File))[0];
    expect(restored?.humanScoreScale).toBe(4);
    expect(restored?.reviewDraft?.executionScores).toEqual({ planning: 4, retrieval: 3, tools: "不适用", verification: 4, efficiency: 2 });
    expect(restored?.machineScores).toEqual(record.machineScores);
  });
  it("读取问题而不是是否来自推荐问题", async () => {
    expect((await parse())[0]?.question).toBe(row.问题);
  });
  it("从 AI 栏读取五维分数，人工空白栏不生成默认评分", async () => {
    const record = (await parse())[0];
    expect(record?.machineScores).toEqual({
      intent: 4,
      accuracy: 3.5,
      clarity: 4.5,
      followup: 3.5,
      foxRelevance: 4,
    });
    expect(record?.humanScores).toBeUndefined();
    expect(record?.reviewStatus).toBe("待复核");
  });
  it("保留表中的 AI 总分和结论", async () => {
    const record = (
      await parse({ ...row, "回答质量AI评分（100分）": 70, "AI评分结论（通过/不通过）": "不通过" })
    )[0];
    expect(record?.machineTotal).toBe(70);
    expect(record?.machineConclusion).toBe("不通过");
  });
  it("人工和 AI 不通过原因不串列", async () => {
    const record = (await parse({ ...row, 不通过原因: "人工专有理由" }))[0];
    expect(record?.machineFailReason).toBe("AI 专有理由");
    expect(record?.reviewDraft?.failReason).toBe("人工专有理由");
  });
  it("低分的历史通过结论补正为不通过，案例库及导出结论同步", async () => {
    const [record] = await parse({
      ...row,
      "回答-意图识别（30%；0—5分）": 2,
      "回答-准确度（30%；0—5分）": 2,
      "回答-易懂性（15%；0—5分）": 1,
      "回答-问题后续逻辑（15%；0—5分）": 0,
      "回答-与FOX平台关联度（10%；0—5分）": 1,
      "人工评分结论（通过/不通过）": "通过",
      人工选择数据集: "Goodcase",
    });
    if (!record) throw new Error("Missing imported record");
    expect(record).toMatchObject({ humanTotal: 29, humanConclusion: "不通过", datasetSelections: ["Badcase"], reviewStatus: "已复核", machineConclusion: "通过" });
    const workbook = createReviewWorkbook([record]);
    const buffer = XLSX.write(workbook, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    const [restored] = await parseReviewFile({ arrayBuffer: async () => buffer } as File);
    expect(restored).toMatchObject({ humanTotal: 29, humanConclusion: "不通过", datasetSelections: ["Badcase"], reviewStatus: "已复核", machineConclusion: "通过" });
  });
  it("导出填写结果只更新人工栏且保留原始 AI 栏", async () => {
    const record = (await parse())[0];
    if (!record) throw new Error("Missing imported record");
    const workbook = createReviewWorkbook([
      {
        ...record,
        reviewDraft: {
          scores: { intent: 4.5, accuracy: 3, clarity: 4, followup: 3.5, foxRelevance: 4 },
          conclusion: "不通过",
          failReason: "人工理由",
          materialSufficient: true,
          missingType: "缺FAQ或SOP",
        },
      },
    ]);
    const sheet = workbook.Sheets["人工与AI评分"];
    if (!sheet) throw new Error("Missing export sheet");
    const exported = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet)[0];
    expect(exported?.["回答-意图识别（30%；0—5分）"]).toBe(4.5);
    expect(exported?.["回答质量人工评分（100分）"]).toBe(75.5);
    expect(exported?.["人工评分结论（通过/不通过）"]).toBe("不通过");
    expect(exported?.["不通过原因"]).toBe("人工理由");
    for (const [key, value] of Object.entries(row).filter(([key]) => key.includes("AI")))
      expect(exported?.[key]).toBe(value);
  });
});
