export type EvalConclusion = "通过" | "不通过";

export type ScenarioType =
  "知识问答" | "数据查询" | "设置下发" | "设备诊断" | "推荐策略" | "复杂任务";

export type UserFeedback = "点赞" | "点踩" | "未评价";

export type MissingContentType = "缺硬件资料/APP用户手册" | "缺FAQ或SOP" | "缺工具/进阶能力";

export type DivergenceReason = "人工误判" | "机评误判" | "标准不清" | "资料缺失";

export type IssueStatus = "待处理" | "处理中" | "待复测" | "已闭环";

export type CasePoolType = "优秀案例" | "差案例库";

export interface FiveDimScores {
  intent: number; // 意图识别 30% (0-5)
  accuracy: number; // 准确度 30% (0-5)
  clarity: number; // 易懂性 15% (0-5)
  followup: number; // 问题后续逻辑 15% (0-5)
  foxRelevance: number; // 与FOX平台关联度 10% (0-5)
}

export const DIMENSION_META: Array<{
  key: keyof FiveDimScores;
  label: string;
  weight: number;
  weightLabel: string;
}> = [
  { key: "intent", label: "意图识别", weight: 0.3, weightLabel: "30%" },
  { key: "accuracy", label: "准确度", weight: 0.3, weightLabel: "30%" },
  { key: "clarity", label: "易懂性", weight: 0.15, weightLabel: "15%" },
  { key: "followup", label: "问题后续逻辑", weight: 0.15, weightLabel: "15%" },
  { key: "foxRelevance", label: "与FOX平台关联度", weight: 0.1, weightLabel: "10%" },
];

export function calcWeightedScore(scores: FiveDimScores): number {
  const weighted =
    scores.intent * 0.3 +
    scores.accuracy * 0.3 +
    scores.clarity * 0.15 +
    scores.followup * 0.15 +
    scores.foxRelevance * 0.1;
  return Math.round((weighted / 5) * 100 * 10) / 10;
}

export function hasDivergence(
  humanConclusion: EvalConclusion,
  machineConclusion: EvalConclusion,
  humanScore: number,
  machineScore: number,
): boolean {
  if (humanConclusion !== machineConclusion) return true;
  return Math.abs(humanScore - machineScore) >= 15;
}

export interface EvalRecord {
  id: string;
  seq: number;
  date: string;
  isVoice: string;
  plantName: string;
  plantStatus: string;
  country: string;
  toolName: string;
  toolSuccess: string;
  userFeedback: UserFeedback;
  fromRecommendation: boolean;
  question: string;
  thinking: string;
  answer: string;
  context: string;
  scenario: ScenarioType;
  // 机评记录
  machineScores: FiveDimScores;
  machineTotal: number;
  machineConclusion: EvalConclusion;
  machineFailReason: string;
  // 人工独立评测
  reviewStatus: "待复核" | "已复核";
  humanScores?: FiveDimScores;
  humanTotal?: number;
  humanConclusion?: EvalConclusion;
  humanFailReason?: string;
  reviewDraft?: ReviewDraft;
  sourceRow?: Record<string, unknown>;
  materialSufficient?: boolean;
  missingType?: MissingContentType;
  // 人机分歧处理
  hasDivergence?: boolean;
  divergenceReason?: DivergenceReason;
  divergenceConsultNote?: string;
  finalConclusion?: EvalConclusion;
  finalScore?: number;
  divergenceResolved?: boolean;
  // 案例沉淀
  casePool?: CasePoolType;
  badCaseWhy?: string;
  badCaseHowToImprove?: string;
  addedToRegression?: boolean;
  addedToGolden?: boolean;
}

export interface ReviewDraft {
  scores: Partial<FiveDimScores>;
  conclusion: EvalConclusion | "";
  failReason: string;
  materialSufficient: boolean;
  missingType: MissingContentType;
}

export interface IssueTicket {
  id: string;
  recordId: string;
  date: string;
  originalConclusion: EvalConclusion;
  status: IssueStatus;
  plantName: string;
  country: string;
  scenario: ScenarioType;
  question: string;
  failReason: string;
  missingType?: MissingContentType;
  ownerRole: "AI文档工程师" | "产品" | "研发";
  owner: string;
  actionPlan: string;
  plannedDate: string;
  retestConclusion?: "通过" | "未通过" | "待复测";
  retestDate?: string;
  retestEvidence?: string;
}
