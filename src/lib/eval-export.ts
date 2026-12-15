import { machineColumnMatcher } from "./eval-sheet";
import * as XLSX from "xlsx";
import { calcWeightedScore, EXECUTION_META, type EvalRecord } from "./eval-types";
import { applySavedReviewScoreRule, completeScores, calcExecutionScore } from "./eval-review";
import { CALIBRATION_NOTE_HEADERS, datasetPlacement, recordCalibrationStatus, recordStandardAnswer, regressionWorkflow, STANDARD_ANSWER_HEADER } from "./eval-dataset";

const HEADERS = [
  "序号",
  "对话日期",
  "是否语音输入",
  "电站名称",
  "电站状态",
  "电站国家",
  "具体工具",
  "工具成功",
  "用户反馈",
  "是否来自推荐问题",
  "问题",
  "思考过程",
  "答案",
  "上下文",
  "场景",
  "回答-意图识别（30%；0—5分）",
  "回答-准确度（30%；0—5分）",
  "回答-易懂性（15%；0—5分）",
  "回答-问题后续逻辑（15%；0—5分）",
  "回答-与FOX平台关联度（10%；0—5分）",
  "回答质量人工评分（100分）",
  "人工评分结论（通过/不通过）",
  "不通过原因",
  "AI-回答-意图识别（30%；0—5分）",
  "AI-回答-准确度（30%；0—5分）",
  "AI-回答-易懂性（15%；0—5分）",
  "AI-回答-问题后续逻辑（15%；0—5分）",
  "AI-回答-与FOX平台关联度（10%；0—5分）",
  "回答质量AI评分（100分）",
  "AI评分结论（通过/不通过）",
  "AI不通过原因",
];

export function createReviewWorkbook(records: EvalRecord[]): XLSX.WorkBook {
  const headers = [...new Set(records.flatMap((record) => Object.keys(record.sourceRow ?? {})))];
  if (!headers.length) headers.push(...HEADERS);
  if (records.some((record) => record.translatedConversation) && !headers.includes("中文翻译对话记录"))
    headers.push("中文翻译对话记录");
  const hasExecution = records.some((record) => record.reviewDraft?.executionScores || record.humanExecutionScores);
  if ((hasExecution || records.some((record) => (record.reviewDraft?.scoreScale ?? record.humanScoreScale) === 4)) && !headers.includes("人工评分满分"))
    headers.push("人工评分满分");
  if (hasExecution) {
    for (const header of [...EXECUTION_META.map((dim) => `执行-${dim.label}`), "执行质量人工评分（100分）"])
      if (!headers.includes(header)) headers.push(header);
  }
  for (const header of ["人工标注模式", "人机评测关系", "数据集去向", "人工选择数据集", "校准状态", ...Object.values(CALIBRATION_NOTE_HEADERS), "回归进度", STANDARD_ANSWER_HEADER, "回归预期行为", "回归通过标准", "回归修复记录", "回归验证结论", "回归验证记录"])
    if (!headers.includes(header)) headers.push(header);
  const rows = records.map((savedRecord) => {
    const record = applySavedReviewScoreRule(savedRecord);
    const scores = record.reviewDraft?.scores ?? record.humanScores ?? {};
    const scale = record.reviewDraft?.scoreScale ?? record.humanScoreScale ?? 5;
    const complete = completeScores(scores, scale);
    const executionScores = record.reviewDraft?.executionScores ?? record.humanExecutionScores ?? {};
    const values = [
      record.seq,
      record.date,
      record.isVoice,
      record.plantName,
      record.plantStatus,
      record.country,
      record.toolName,
      record.toolSuccess,
      record.userFeedback,
      record.fromRecommendation ? "是" : "否",
      record.question,
      record.thinking,
      record.answer,
      record.context,
      record.scenario,
      scores.intent ?? "",
      scores.accuracy ?? "",
      scores.clarity ?? "",
      scores.followup ?? "",
      scores.foxRelevance ?? "",
      complete ? calcWeightedScore(complete, scale) : "",
      record.reviewDraft?.conclusion ?? record.humanConclusion ?? "",
      record.reviewDraft?.failReason ?? record.humanFailReason ?? "",
      record.machineScores.intent,
      record.machineScores.accuracy,
      record.machineScores.clarity,
      record.machineScores.followup,
      record.machineScores.foxRelevance,
      record.machineTotal,
      record.machineConclusion,
      record.machineFailReason,
    ];
    const row: Record<string, unknown> = record.sourceRow
      ? { ...record.sourceRow }
      : Object.fromEntries(HEADERS.map((key, index) => [key, values[index]]));
    // Replace only human columns; retain source context and AI values verbatim.
    const isMachine = machineColumnMatcher(Object.keys(row));
    for (const header of headers) {
      if (isMachine(header)) continue;
      if (header.includes("意图识别")) row[header] = scores.intent ?? "";
      else if (header.includes("准确度")) row[header] = scores.accuracy ?? "";
      else if (header.includes("易懂性")) row[header] = scores.clarity ?? "";
      else if (header.includes("后续逻辑")) row[header] = scores.followup ?? "";
      else if (header.includes("FOX平台关联")) row[header] = scores.foxRelevance ?? "";
      else if (header.includes("人工评分结论"))
        row[header] = record.reviewDraft?.conclusion ?? record.humanConclusion ?? "";
      else if (header.includes("回答质量人工评分"))
        row[header] = complete ? calcWeightedScore(complete, scale) : "";
      else if (header === "不通过原因" || header === "不通过理由")
        row[header] = record.reviewDraft?.failReason ?? record.humanFailReason ?? "";
    }
    if (headers.includes("人工评分满分")) row["人工评分满分"] = scale;
    if (hasExecution) {
      for (const dim of EXECUTION_META) row[`执行-${dim.label}`] = executionScores[dim.key] ?? "";
      row["执行质量人工评分（100分）"] = calcExecutionScore(executionScores, scale) ?? "";
    }
    const placement = datasetPlacement(record);
    row["人工标注模式"] = placement ? record.annotationMode ?? "" : "";
    row["人机评测关系"] = placement?.relation ?? "";
    row["数据集去向"] = placement
      ? [`${placement.pool} 库`, placement.regression === "已入回归集" ? "回归 Dataset" : placement.candidate ? "回归测试候选集" : "", placement.calibration ? "评测器校准集" : ""].filter(Boolean).join("、")
      : "";
    row["人工选择数据集"] = (record.datasetSelections ?? []).join("、");
    row["校准状态"] = recordCalibrationStatus(record) ?? (placement?.calibration ? "待校准" : "");
    row[CALIBRATION_NOTE_HEADERS.calibrationReason] = record.calibrationReason ?? "";
    row[CALIBRATION_NOTE_HEADERS.calibrationCriteriaGap] = record.calibrationCriteriaGap ?? "";
    row[CALIBRATION_NOTE_HEADERS.calibrationSuggestion] = record.calibrationSuggestion ?? "";
    row["回归进度"] = regressionWorkflow(record)?.status ?? "";
    row[STANDARD_ANSWER_HEADER] = recordStandardAnswer(record);
    row["回归预期行为"] = record.expectedBehavior ?? "";
    row["回归通过标准"] = record.passCriteria ?? "";
    row["回归修复记录"] = record.regressionRepair ?? "";
    row["回归验证结论"] = record.regressionResult ?? "";
    row["回归验证记录"] = record.regressionEvidence ?? "";
    if (record.translatedConversation) row["中文翻译对话记录"] = record.translatedConversation;
    return headers.map((header) => row[header] ?? "");
  });
  const sheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  const isMachine = machineColumnMatcher(headers);
  const scoreColumns = headers
    .map((header, index) =>
      !isMachine(header) && /意图识别|准确度|易懂性|后续逻辑|FOX平台关联/.test(header)
        ? index
        : -1,
    )
    .filter((index) => index >= 0);
  const totalColumn = headers.findIndex((header) => header.includes("回答质量人工评分"));
  if (scoreColumns.length === 5 && totalColumn >= 0) {
    const weights = [0.3, 0.3, 0.15, 0.15, 0.1];
    rows.forEach((_, index) => {
      const row = index + 1;
      const refs = scoreColumns.map((column) => XLSX.utils.encode_cell({ r: row, c: column }));
      const address = XLSX.utils.encode_cell({ r: row, c: totalColumn });
      const existing = sheet[address];
      sheet[address] = {
        t: existing?.t ?? "s",
        v: existing?.v ?? "",
        f: `IF(COUNT(${refs.join(",")})=5,ROUND((${refs.map((ref, i) => `${ref}*${weights[i]}`).join("+")})*${100 / (records[index]?.reviewDraft?.scoreScale ?? records[index]?.humanScoreScale ?? 5)},1),"")`,
      };
    });
  }
  sheet["!cols"] = headers.map((header) => ({
    wch: /问题$|答案|上下文|思考|原因|评测标准遗漏|评测器优化建议/.test(header) ? 48 : 20,
  }));
  sheet["!autofilter"] = { ref: sheet["!ref"] ?? "A1" };
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "人工与AI评分");
  return workbook;
}

export function downloadReviewWorkbook(records: EvalRecord[]) {
  XLSX.writeFile(
    createReviewWorkbook(records),
    `待复核表_人工填写_${new Date().toISOString().slice(0, 10)}.xlsx`,
  );
}
