import * as XLSX from "xlsx";
import {
  calcWeightedScore,
  type EvalConclusion,
  type EvalRecord,
  type FiveDimScores,
  type ScenarioType,
  type UserFeedback,
} from "./eval-types";
import { completeScores } from "./eval-review";

const VALID_SCENARIOS: ScenarioType[] = [
  "知识问答",
  "数据查询",
  "设置下发",
  "设备诊断",
  "推荐策略",
  "复杂任务",
];

function formatDateCell(val: unknown): string {
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, "0");
    const d = String(val.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  const s = String(val ?? "").trim();
  if (!s) return new Date().toISOString().slice(0, 10);
  const match = s.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (match) {
    const [, year, month, day] = match;
    if (year && month && day) return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }
  return s.slice(0, 10);
}

function toStr(val: unknown, fallback = "-"): string {
  if (val === null || val === undefined) return fallback;
  const s = String(val).trim();
  return s || fallback;
}

function toScore(val: unknown): number | undefined {
  if (val === null || val === undefined || val === "") return undefined;
  const n = Number(val);
  if (!Number.isFinite(n)) return undefined;
  return Math.max(0, Math.min(5, n));
}

function findCell(row: Record<string, unknown>, keywords: string[]): unknown {
  for (const keyword of keywords) {
    const exact = Object.keys(row).find((key) => key.replace(/\s+/g, "") === keyword);
    if (exact) return row[exact];
  }
  for (const key of Object.keys(row)) {
    const norm = key.replace(/\s+/g, "");
    if (keywords.some((kw) => norm.includes(kw))) {
      return row[key];
    }
  }
  return undefined;
}

function evaluationCell(
  row: Record<string, unknown>,
  keywords: string[],
  machine: boolean,
): unknown {
  const entries = Object.entries(row).filter(([key]) => /AI|机评/i.test(key) === machine);
  return findCell(Object.fromEntries(entries), keywords);
}

function parseScenario(val: unknown): ScenarioType {
  const s = toStr(val, "");
  const found = VALID_SCENARIOS.find((sc) => s.includes(sc));
  return found ?? "知识问答";
}

function parseFeedback(val: unknown): UserFeedback {
  const s = toStr(val, "");
  if (s.includes("点赞")) return "点赞";
  if (s.includes("点踩")) return "点踩";
  return "未评价";
}

export async function parseReviewFile(file: File, startSeq = 1): Promise<EvalRecord[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array", cellDates: true });
  const sheetName =
    workbook.SheetNames.find((n) => n.includes("人工复核")) ?? workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error("未在文件中找到有效工作表");
  }

  const sheet = workbook.Sheets[sheetName];
  if (!sheet) {
    throw new Error("无法读取工作表内容");
  }

  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
  const batchPrefix = Date.now().toString(36);
  const records: EvalRecord[] = [];

  rows.forEach((row, idx) => {
    const question = toStr(findCell(row, ["问题"]), "");
    if (!question) return;

    const seqRaw = Number(findCell(row, ["序号"]));
    const seq = Number.isFinite(seqRaw) && seqRaw > 0 ? seqRaw : startSeq + records.length;
    const date = formatDateCell(findCell(row, ["对话日期", "日期"]));

    const mIntent = toScore(evaluationCell(row, ["意图识别", "机评-意图", "机评意图"], true)) ?? 0;
    const mAcc = toScore(evaluationCell(row, ["准确度", "机评-准确", "机评准确"], true)) ?? 0;
    const mClarity = toScore(evaluationCell(row, ["易懂性", "机评-易懂", "机评易懂"], true)) ?? 0;
    const mFollow = toScore(evaluationCell(row, ["后续逻辑", "机评-后续", "机评后续"], true)) ?? 0;
    const mFox = toScore(evaluationCell(row, ["FOX平台关联", "机评-FOX", "机评关联"], true)) ?? 0;

    const machineScores: FiveDimScores = {
      intent: mIntent,
      accuracy: mAcc,
      clarity: mClarity,
      followup: mFollow,
      foxRelevance: mFox,
    };
    const importedTotal = evaluationCell(
      row,
      ["回答质量AI评分", "机评总分", "机评评分", "加权总分"],
      true,
    );
    const machineTotal =
      importedTotal !== undefined && importedTotal !== "" && Number.isFinite(Number(importedTotal))
        ? Number(importedTotal)
        : calcWeightedScore(machineScores);
    const machineConcRaw = toStr(
      evaluationCell(row, ["AI评分结论", "机评结论", "评分结论"], true),
      "",
    );
    const machineConclusion: EvalConclusion =
      machineConcRaw === "通过"
        ? "通过"
        : machineConcRaw === "不通过"
          ? "不通过"
          : machineTotal >= 75
            ? "通过"
            : "不通过";

    const fromRecRaw = toStr(findCell(row, ["是否来自推荐", "推荐问题"]), "否");
    const humanScores: Partial<FiveDimScores> = {};
    const humanDimensions = [
      ["intent", "意图识别"],
      ["accuracy", "准确度"],
      ["clarity", "易懂性"],
      ["followup", "后续逻辑"],
      ["foxRelevance", "FOX平台关联"],
    ] as const;
    for (const [key, keyword] of humanDimensions) {
      const score = toScore(evaluationCell(row, [keyword], false));
      if (score !== undefined) humanScores[key] = score;
    }
    const complete = completeScores(humanScores);
    const humanConcRaw = toStr(evaluationCell(row, ["人工评分结论"], false), "");
    const humanConclusion =
      humanConcRaw === "通过" || humanConcRaw === "不通过" ? humanConcRaw : "";
    const humanFailReason = toStr(evaluationCell(row, ["不通过原因", "不通过理由"], false), "");
    const reviewed = Boolean(
      complete && humanConclusion && (humanConclusion !== "不通过" || humanFailReason),
    );

    records.push({
      id: `REC-${batchPrefix}-${idx + 1}`,
      seq,
      date,
      isVoice: toStr(findCell(row, ["是否语音", "语音输入"]), "否"),
      plantName: toStr(findCell(row, ["电站名称", "电站"]), "-"),
      plantStatus: toStr(findCell(row, ["电站状态"]), "正常"),
      country: toStr(findCell(row, ["电站国家", "国家"]), "-"),
      toolName: toStr(findCell(row, ["具体工具", "工具名称"]), "-"),
      toolSuccess: toStr(findCell(row, ["工具成功"]), "-"),
      userFeedback: parseFeedback(findCell(row, ["用户反馈"])),
      fromRecommendation: fromRecRaw === "是" || fromRecRaw.toLowerCase() === "true",
      question,
      thinking: toStr(findCell(row, ["思考过程"]), ""),
      answer: toStr(findCell(row, ["答案", "回答"]), ""),
      context: toStr(findCell(row, ["上下文"]), ""),
      scenario: parseScenario(findCell(row, ["场景"])),
      machineScores,
      machineTotal,
      machineConclusion,
      machineFailReason: toStr(
        evaluationCell(row, ["AI不通过原因", "机评不通过原因", "不通过原因", "不通过理由"], true),
        "",
      ),
      sourceRow: row,
      reviewStatus: reviewed ? "已复核" : "待复核",
      ...(reviewed && complete && humanConclusion
        ? {
            humanScores: complete,
            humanTotal: calcWeightedScore(complete),
            humanConclusion,
            humanFailReason,
          }
        : Object.keys(humanScores).length || humanConclusion || humanFailReason
          ? {
              reviewDraft: {
                scores: humanScores,
                conclusion: humanConclusion,
                failReason: humanFailReason,
                materialSufficient: true,
                missingType: "缺硬件资料/APP用户手册" as const,
              },
            }
          : {}),
    });
  });

  if (records.length === 0) {
    throw new Error("未解析到有效记录，请确认表格包含「问题」列");
  }

  return records;
}
