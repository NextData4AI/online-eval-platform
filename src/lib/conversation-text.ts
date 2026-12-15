import type { EvalRecord } from "./eval-types";

// Export notes describe missing history. They are never assistant messages.
export function conversationHistory(context?: string) {
  const text = context?.trim().replace(/^同会话前文上下文[：:]\s*/, "") ?? "";
  if (/^(?:-|—|无前文上下文|暂无历史对话|无上下文|无历史对话)$/.test(text)) return "";
  return text.replace(/^本次导出没有更早的同用户同会话记录[^\n[]*/, "").trim();
}

export function conversationForTranslation(record: EvalRecord) {
  return (
    conversationHistory(record.originalConversation) ||
    [
      conversationHistory(record.context),
      `[当前对话]\n用户：\n${record.question}`,
      record.thinking ? `思考过程与工具链路：\n${record.thinking}` : "",
      `助手：\n${record.answer}`,
    ]
      .filter(Boolean)
      .join("\n\n")
  );
}
