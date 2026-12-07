import type { EvalRecord } from "./eval-types";

export function canCurateCase(record: EvalRecord): boolean {
  return record.reviewStatus === "已复核" && record.hasDivergence === true && record.divergenceResolved === true && Boolean(record.finalConclusion);
}

export function buildCaseCuration(record: EvalRecord, why: string, improve: string): Partial<EvalRecord> | string {
  if (!canCurateCase(record)) return "请先完成人机分歧裁定";
  if (record.finalConclusion === "通过") return { casePool: "优秀案例", addedToGolden: true, addedToRegression: false };
  if (!why.trim() || !improve.trim()) return "请填写「为什么差」和「怎样才算好」";
  return { casePool: "差案例库", badCaseWhy: why.trim(), badCaseHowToImprove: improve.trim(), addedToRegression: true, addedToGolden: false };
}