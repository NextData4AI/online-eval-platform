import { describe, expect, it } from "vitest";
import { filterMachineOverview, filterOverview, mean, overviewStats } from "@/lib/eval-overview";
import type { EvalRecord } from "@/lib/eval-types";

const base: EvalRecord = { id: "sample-1", seq: 1, date: "2026-12-07", isVoice: "否", plantName: "电站A", plantStatus: "正常", country: "中国", toolName: "无", toolSuccess: "无", userFeedback: "未评价", fromRecommendation: false, question: "功率查询", thinking: "", answer: "", context: "", scenario: "数据查询", machineScores: { intent: 5, accuracy: 5, clarity: 5, followup: 5, foxRelevance: 5 }, machineTotal: 100, machineConclusion: "通过", machineFailReason: "", reviewStatus: "待复核" };

describe("总览统计", () => {
  it("独立模式对照只统计该模式已完成且有人工结论的会话，占比用本模式总量", () => {
    const records: EvalRecord[] = [
      { ...base, id: "ind-pass", annotationMode: "独立模式", reviewStatus: "已复核", humanConclusion: "通过" },
      { ...base, id: "ind-miss", annotationMode: "独立模式", reviewStatus: "已复核", humanConclusion: "不通过" },
      { ...base, id: "fast", annotationMode: "快速模式", reviewStatus: "已复核", humanConclusion: "不通过" },
      { ...base, id: "draft", annotationMode: "独立模式", humanConclusion: "通过" },
      { ...base, id: "missing", annotationMode: "独立模式", reviewStatus: "已复核" },
      { ...base, id: "legacy", reviewStatus: "已复核", humanConclusion: "通过" },
    ];
    const independent = overviewStats(records).comparisonsByMode.find((item) => item.mode === "独立模式");
    expect(independent?.total).toBe(2);
    expect(independent?.groups.map((group) => [group.count, group.percent])).toEqual([[1, 50], [1, 50], [0, 0], [0, 0]]);
  });
  it("快速模式对照独立计算四类关系数量和占比，空模式无占比", () => {
    const records: EvalRecord[] = [
      { ...base, id: "fast-wrong", annotationMode: "快速模式", reviewStatus: "已复核", machineConclusion: "不通过", humanConclusion: "通过" },
      { ...base, id: "fast-correct", annotationMode: "快速模式", reviewStatus: "已复核", machineConclusion: "不通过", humanConclusion: "不通过" },
      { ...base, id: "ind", annotationMode: "独立模式", reviewStatus: "已复核", humanConclusion: "通过" },
    ];
    const fast = overviewStats(records).comparisonsByMode.find((item) => item.mode === "快速模式");
    expect(fast?.total).toBe(2);
    expect(fast?.groups.map((group) => [group.count, group.percent])).toEqual([[0, 0], [0, 0], [1, 50], [1, 50]]);
    expect(overviewStats([]).comparisonsByMode.every((item) => item.total === 0 && item.groups.every((group) => group.percent === undefined))).toBe(true);
  });
  it("机评数量包含未入队、待标注和已标注的全部机评会话", () => {
    const records: EvalRecord[] = [base, { ...base, id: "queued", inQueue: true }, { ...base, id: "completed", inQueue: true, reviewStatus: "已复核", humanConclusion: "通过" }];
    expect(overviewStats(records).machineCount).toBe(3);
    expect(overviewStats([]).machineCount).toBe(0);
  });
  it("机评统计包含待复核记录，人机对照仅统计已复核记录", () => {
    const stats = overviewStats([base, { ...base, id: "sample-2", reviewStatus: "已复核", humanConclusion: "不通过" }]);
    expect(stats.machineStats[0]?.avgScore).toBe(100);
    expect(stats.machineDimensions[0]?.score).toBe(5);
    expect(stats.comparisons[1]?.count).toBe(1);
    expect(stats.comparisons.reduce((sum, group) => sum + group.count, 0)).toBe(1);
  });
  it("空值不当作零分，待复核与草稿不计入人工均分", () => {
    expect(mean([undefined, 0, 80])).toBe(40);
    expect(overviewStats([base]).scenarioStats[0]?.avgScore).toBeUndefined();
    expect(overviewStats([{ ...base, humanTotal: 90 }]).reviewed).toHaveLength(0);
  });
  it("四分制维度归一至五分制，执行不适用不当作零分", () => {
    const result = overviewStats([{ ...base, reviewStatus: "已复核", humanScoreScale: 4, humanScores: { intent: 4, accuracy: 4, clarity: 4, followup: 4, foxRelevance: 4 }, humanExecutionScores: { tools: "不适用" }, humanTotal: 100 }]);
    expect(result.answerDimensions[0]?.score).toBe(5);
    expect(result.executionDimensions[2]?.score).toBeUndefined();
  });
  it("待审核仅显示待复核会话", () => {
    const completed: EvalRecord = { ...base, id: "completed", reviewStatus: "已复核" };
    expect(filterOverview([base, completed], "", "全部", "待复核")).toEqual([base]);
  });
  it("已审核仅显示已复核会话，不按通过结论区分", () => {
    const passed: EvalRecord = { ...base, id: "passed", reviewStatus: "已复核", humanConclusion: "通过" };
    const failed: EvalRecord = { ...base, id: "failed", reviewStatus: "已复核", humanConclusion: "不通过" };
    expect(filterOverview([base, passed, failed], "", "全部", "已复核")).toEqual([passed, failed]);
  });
  it("全部状态同时显示待审核与已审核会话", () => {
    const completed: EvalRecord = { ...base, id: "completed", reviewStatus: "已复核" };
    expect(filterOverview([base, completed], "", "全部", "全部")).toEqual([base, completed]);
  });
  it("搜索与场景、人工结论筛选组合生效", () => {
    const completed = { ...base, reviewStatus: "已复核" as const, humanConclusion: "不通过" as const };
    expect(filterOverview([base, completed], "电站A", "数据查询", "不通过")).toEqual([completed]);
    expect(filterOverview([completed], "其他电站", "全部", "全部")).toHaveLength(0);
  });
  it("全量机评明细包含待标注记录，并按机评结论筛选", () => {
    const failed: EvalRecord = { ...base, id: "failed", machineConclusion: "不通过", machineFailReason: "答案错误", reviewStatus: "已复核" };
    expect(filterMachineOverview([base, failed], "", "全部", "通过")).toEqual([base]);
    expect(filterMachineOverview([base, failed], "", "全部", "不通过")).toEqual([failed]);
  });
  it("全量机评明细搜索只匹配问题及中文译文", () => {
    const translated = { ...base, translatedQuestion: "查询电站功率" };
    expect(filterMachineOverview([base], "电站A", "全部", "全部")).toHaveLength(0);
    expect(filterMachineOverview([translated], "中文译文", "全部", "全部")).toHaveLength(0);
    expect(filterMachineOverview([translated], "查询电站", "全部", "全部")).toEqual([translated]);
  });
});