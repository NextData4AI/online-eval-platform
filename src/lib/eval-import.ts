import * as XLSX from "xlsx";
import {
  calcWeightedScore,
  EXECUTION_META,
  type EvalConclusion,
  type EvalRecord,
  type FiveDimScores,
  type ExecutionScores,
  type ScenarioType,
  type UserFeedback,
} from "./eval-types";
import { applySavedReviewScoreRule, completeScores, calcExecutionScore } from "./eval-review";
import { CALIBRATION_NOTE_HEADERS, DATASET_SELECTIONS, isCalibrationStatus, STANDARD_ANSWER_HEADER } from "./eval-dataset";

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
    const originalRow = Object.fromEntries(Object.entries(row).filter(([key]) => !/中文|翻译|译文/.test(key) && key.replace(/\s+/g, "") !== STANDARD_ANSWER_HEADER));
    const originalConversation = toStr(findCell(originalRow, ["原文对话记录", "原文对话", "对话记录", "会话记录"]), "");
    const question = toStr(findCell(originalRow, ["问题", "用户提问"]), originalConversation);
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
    const humanScoreScale: 4 | 5 = Number(row["人工评分满分"]) === 4 || Object.keys(row).some((key) => !/AI|机评/.test(key) && /0[—–-]4/.test(key)) ? 4 : 5;
    const executionScores: Partial<ExecutionScores> = {};
    for (const dim of EXECUTION_META) {
      const value = evaluationCell(row, [`执行-${dim.label}`, `执行质量-${dim.label}`, dim.label], false);
      if (value === "不适用" || value === "待核验") executionScores[dim.key] = value;
      else {
        const score = toScore(value);
        if (score !== undefined) executionScores[dim.key] = score;
      }
    }
    const hasExecution = Object.keys(executionScores).length > 0;
    const executionComplete = !hasExecution || EXECUTION_META.every(({ key }) => executionScores[key] !== undefined && executionScores[key] !== "待核验");
    const executionTotal = calcExecutionScore(executionScores, humanScoreScale);
    const complete = completeScores(humanScores, humanScoreScale);
    const humanConcRaw = toStr(evaluationCell(row, ["人工评分结论"], false), "");
    const humanConclusion =
      humanConcRaw === "通过" || humanConcRaw === "不通过" ? humanConcRaw : "";
    const humanFailReason = toStr(evaluationCell(row, ["不通过原因", "不通过理由"], false), "");
    const reviewed = Boolean(
      complete && executionComplete && humanConclusion && (humanConclusion !== "不通过" || humanFailReason),
    );

    const annotationModeRaw = toStr(findCell(row, ["人工标注模式"]), "");
    const selectionsRaw = toStr(findCell(row, ["人工选择数据集"]), "").split("、");
    const datasetSelections = DATASET_SELECTIONS.filter((selection) => selectionsRaw.includes(selection));
    const standardAnswer = toStr(findCell(row, [STANDARD_ANSWER_HEADER]), "");
    const expectedBehavior = toStr(findCell(row, ["回归预期行为"]), "");
    const passCriteria = toStr(findCell(row, ["回归通过标准"]), "");
    const calibrationStatus = toStr(row["校准状态"], "");
    const calibrationReason = toStr(findCell(row, [CALIBRATION_NOTE_HEADERS.calibrationReason, "疑似漏判原因", "疑似误判原因"]), "");
    const calibrationCriteriaGap = toStr(findCell(row, [CALIBRATION_NOTE_HEADERS.calibrationCriteriaGap]), "");
    const calibrationSuggestion = toStr(findCell(row, [CALIBRATION_NOTE_HEADERS.calibrationSuggestion]), "");
    const regressionRepair = toStr(row["回归修复记录"], "");
    const regressionResult = toStr(row["回归验证结论"], "");
    const regressionEvidence = toStr(row["回归验证记录"], "");
    records.push(applySavedReviewScoreRule({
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
      thinking: toStr(findCell(originalRow, ["思考过程"]), ""),
      answer: toStr(findCell(originalRow, ["答案", "回答"]), ""),
      context: toStr(findCell(originalRow, ["上下文"]), ""),
      originalConversation,
      translatedConversation: toStr(findCell(row, ["中文翻译对话记录", "中文对话记录", "对话记录中文", "对话中文翻译", "会话译文"]), ""),
      translatedQuestion: toStr(findCell(row, ["问题中文翻译", "中文问题", "问题翻译", "问题译文"]), ""),
      translatedAnswer: toStr(findCell(row, ["答案中文翻译", "中文答案", "回答中文翻译", "中文回答", "答案翻译", "回答译文"]), ""),
      translatedContext: toStr(findCell(row, ["上下文中文翻译", "中文上下文", "上下文翻译"]), ""),
      humanScoreScale,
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
      ...(reviewed ? { datasetSelections } : {}),
      ...(reviewed && (annotationModeRaw === "快速模式" || annotationModeRaw === "独立模式") ? { annotationMode: annotationModeRaw } : {}),
      ...(standardAnswer ? { standardAnswer } : {}),
      ...(expectedBehavior ? { expectedBehavior } : {}),
      ...(passCriteria ? { passCriteria } : {}),
      ...(reviewed && isCalibrationStatus(calibrationStatus) ? { calibrationStatus } : {}),
      ...(calibrationReason ? { calibrationReason } : {}),
      ...(calibrationCriteriaGap ? { calibrationCriteriaGap } : {}),
      ...(calibrationSuggestion ? { calibrationSuggestion } : {}),
      ...(reviewed && regressionRepair ? { regressionRepair } : {}),
      ...(reviewed && regressionEvidence && (regressionResult === "通过" || regressionResult === "不通过") ? { regressionResult, regressionEvidence } : {}),
      ...(reviewed && complete && humanConclusion
        ? {
            humanScores: complete,
            humanTotal: calcWeightedScore(complete, humanScoreScale),
            ...(hasExecution ? { humanExecutionScores: executionScores } : {}),
            ...(executionTotal !== undefined ? { humanExecutionTotal: executionTotal } : {}),
            humanConclusion,
            humanFailReason,
          }
        : Object.keys(humanScores).length || humanConclusion || humanFailReason || hasExecution
          ? {
              reviewDraft: {
                scores: humanScores,
                scoreScale: humanScoreScale,
                executionScores,
                conclusion: humanConclusion,
                failReason: humanFailReason,
                materialSufficient: true,
                missingType: "缺硬件资料/APP用户手册" as const,
              },
            }
          : {}),
    }));
  });

  if (records.length === 0) {
    throw new Error("未解析到有效记录，请确认表格包含「问题」列");
  }

  return records;
}
