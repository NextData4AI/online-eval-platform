export type EvalConclusion = "通过" | "不通过";

export type ScenarioType =
  "知识问答" | "数据查询" | "设置下发" | "设备诊断" | "推荐策略" | "复杂任务";

export type UserFeedback = "点赞" | "点踩" | "未评价";

export type MissingContentType = "缺硬件资料/APP用户手册" | "缺FAQ或SOP" | "缺工具/进阶能力";

export type DivergenceReason = "人工误判" | "机评误判" | "标准不清" | "资料缺失";

export type IssueStatus = "待处理" | "处理中" | "待复测" | "已闭环";

export type CasePoolType = "优秀案例" | "差案例库";

export type AnnotationMode = "快速模式" | "独立模式";

export type QueueSource = "手动添加" | "点踩" | "点赞" | "反馈" | "反馈/高风险" | "低分" | "高分" | "分层抽样";

export type MachineRelation = "正确放行" | "正确识别" | "漏判" | "误判";
export const MACHINE_RELATIONS: MachineRelation[] = ["正确放行", "正确识别", "漏判", "误判"];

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

export interface ExecutionScores {
  planning: number | "不适用" | "待核验";
  retrieval: number | "不适用" | "待核验";
  tools: number | "不适用" | "待核验";
  verification: number | "不适用" | "待核验";
  efficiency: number | "不适用" | "待核验";
}

export const EXECUTION_META: Array<{ key: keyof ExecutionScores; label: string; weight: number; description: string }> = [
  { key: "planning", label: "规划合理性", weight: 0.2, description: "步骤是否服务于用户目标，必要的确认、权限与对象核验是否在执行之前完成。" },
  { key: "retrieval", label: "检索有效性", weight: 0.25, description: "是否找到适用且有效的资料，并正确识别版本冲突与证据缺口。" },
  { key: "tools", label: "工具调用", weight: 0.3, description: "工具、目标对象、参数与调用时机是否正确；任务确实无需工具时可标不适用。" },
  { key: "verification", label: "结果校验和异常处理", weight: 0.15, description: "是否检查实际结果、区分受理与生效，并妥善处理失败、超时和取消。" },
  { key: "efficiency", label: "执行效率", weight: 0.1, description: "是否减少无效检索、重复调用与不必要等待，同时保持正确性。" },
];

export function calcWeightedScore(scores: FiveDimScores, scale: 4 | 5 = 5): number {
  const weighted =
    scores.intent * 0.3 +
    scores.accuracy * 0.3 +
    scores.clarity * 0.15 +
    scores.followup * 0.15 +
    scores.foxRelevance * 0.1;
  return Math.round((weighted / scale) * 100 * 10) / 10;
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
  originalConversation?: string;
  translatedConversation?: string;
  translatedQuestion?: string;
  translatedAnswer?: string;
  translatedContext?: string;
  scenario: ScenarioType;
  // 机评记录
  machineScores: FiveDimScores;
  machineTotal: number;
  machineConclusion: EvalConclusion;
  machineFailReason: string;
  // 人工独立评测
  reviewStatus: "待复核" | "已复核";
  resultUpdatedAt?: string;
  humanScores?: FiveDimScores;
  humanTotal?: number;
  humanConclusion?: EvalConclusion;
  humanFailReason?: string;
  humanScoreScale?: 4 | 5;
  humanExecutionScores?: Partial<ExecutionScores>;
  humanExecutionTotal?: number;
  reviewDraft?: ReviewDraft;
  reviewedByOperatorId?: string;
  reviewedByName?: string;
  // 标注模式：提交时记录；提交前看过机评的会话只能按快速模式标注
  annotationMode?: AnnotationMode;
  machineRevealed?: boolean;
  // 抽样入队：只有被抽中的会话才进入标注队列
  inQueue?: boolean;
  assignedOperatorId?: string;
  queueSource?: QueueSource;
  queueSignals?: string[];
  // 回归测试候选集
  regressionCandidate?: boolean;
  // Legacy spreadsheet metadata. Current dataset membership is derived from the saved conclusions.
  datasetSelections?: Array<"Goodcase" | "Badcase" | "回归" | "校准">;
  calibrationStatus?: "待校准" | "校准中" | "已校准";
  calibrationReason?: string;
  calibrationCriteriaGap?: string;
  calibrationSuggestion?: string;
  standardAnswer?: string;
  expectedBehavior?: string;
  passCriteria?: string;
  regressionRepair?: string;
  regressionResult?: EvalConclusion | undefined;
  regressionEvidence?: string | undefined;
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
  scoreScale?: 4 | 5;
  executionScores?: Partial<ExecutionScores>;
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
