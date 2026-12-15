import { useMemo, type ReactNode } from "react";
import {
  conversationClock,
  currentLogStamp,
  localizeLogMeta,
  parseLogStamp,
} from "@/lib/conversation-time";
import { conversationHistory } from "@/lib/conversation-text";
import type { EvalRecord } from "@/lib/eval-types";

type Speaker = "user" | "assistant";

interface ConversationMessage {
  speaker: Speaker;
  text: string;
}

interface ConversationSection {
  title: string;
  meta?: string | undefined;
  messages: ConversationMessage[];
}

interface ConversationTranscriptProps {
  record: Pick<EvalRecord, "id" | "country" | "sourceRow"> & { date?: string };
  conversation?: string | undefined;
  context?: string | undefined;
  question?: string | undefined;
  answer?: string | undefined;
  emptyQuestion?: string;
  emptyAnswer?: string;
  thinking?: ReactNode;
}

const ROLE_PATTERN = "用户|User|MaiMai|Maimai|助手|回答|Assistant|AI";

function speakerFor(role: string): Speaker {
  return /^(用户|User)$/i.test(role.trim()) ? "user" : "assistant";
}

function appendMessage(messages: ConversationMessage[], speaker: Speaker, text: string) {
  const content = text.trim();
  if (!content) return;
  const previous = messages.at(-1);
  if (previous?.speaker === speaker) previous.text += `\n\n${content}`;
  else messages.push({ speaker, text: content });
}

/** Parse only the visual structure; message text itself is never rewritten. */
function parseMessages(text: string): ConversationMessage[] {
  const messages: ConversationMessage[] = [];
  const roles = new RegExp(`(^|\\s)(${ROLE_PATTERN})\\s*[:：]`, "gi");
  const matches = [...text.matchAll(roles)];
  if (!matches.length) {
    appendMessage(messages, "assistant", text);
    return messages;
  }

  const firstIndex = matches[0]?.index ?? 0;
  const prefix = text.slice(0, firstIndex).trim();
  if (prefix) appendMessage(messages, "assistant", prefix);

  matches.forEach((match, index) => {
    const role = match[2];
    if (!role) return;
    const contentStart = (match.index ?? 0) + match[0].length;
    const contentEnd = matches[index + 1]?.index ?? text.length;
    appendMessage(messages, speakerFor(role), text.slice(contentStart, contentEnd));
  });
  return messages;
}

function splitSections(text: string): ConversationSection[] {
  const source = text.trim();
  if (!source) return [];
  const marker = /\[(同会话前文|历史对话|当前问答|当前对话)\s*(?:\|([^\]]*))?\]/g;
  const matches = [...source.matchAll(marker)];
  if (!matches.length) {
    const messages = parseMessages(source);
    return messages.length ? [{ title: "对话记录", messages }] : [];
  }

  const sections: ConversationSection[] = [];
  const prefix = conversationHistory(source.slice(0, matches[0]?.index ?? 0));
  if (prefix) {
    const messages = parseMessages(prefix);
    if (messages.length) sections.push({ title: "对话记录", messages });
  }
  matches.forEach((match, index) => {
    const start = (match.index ?? 0) + match[0].length;
    const end = matches[index + 1]?.index ?? source.length;
    const messages = parseMessages(source.slice(start, end));
    if (!messages.length) return;
    sections.push({
      title: match[1]?.startsWith("当前")
        ? "当前对话"
        : `前文 ${sections.filter((section) => section.title.startsWith("前文")).length + 1}`,
      meta: match[2]?.trim().replace(/\s*\|\s*/g, "  |  ") || undefined,
      messages,
    });
  });
  return sections;
}

function MessageCard({ message }: { message: ConversationMessage }) {
  const user = message.speaker === "user";
  return (
    <article
      className={`rounded-lg border px-4 py-3.5 sm:px-5 sm:py-4 ${
        user ? "border-primary/10 bg-accent/55" : "border-border/60 bg-muted/45"
      }`}
      aria-label={user ? "用户消息" : "MaiMai 消息"}
    >
      <div
        className={`mb-2 text-xs font-semibold ${user ? "text-primary" : "text-muted-foreground"}`}
      >
        {user ? "用户" : "MaiMai"}
      </div>
      <div className="whitespace-pre-wrap break-words text-sm leading-7 text-foreground">
        {message.text}
      </div>
    </article>
  );
}

function TurnHeading({
  title,
  meta,
  clock,
}: {
  title: string;
  meta?: string | undefined;
  clock: ReturnType<typeof conversationClock>;
}) {
  const display = meta && localizeLogMeta(meta, clock.format);
  const localized = clock.format && meta && parseLogStamp(meta);
  return (
    <div className="space-y-1">
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      {display && (
        <p className="flex flex-wrap items-center gap-x-2 text-xs leading-5 text-muted-foreground">
          {localized && <span>{clock.estimated ? "电站时间（估算）" : "电站时间"}</span>}
          <span
            className="break-words font-mono tabular-nums"
            title={localized ? `电站时区 ${clock.zone} · 原日志时间 ${meta}` : undefined}
          >
            {display}
          </span>
        </p>
      )}
    </div>
  );
}

export function ConversationTranscript({
  record,
  conversation,
  context,
  question,
  answer,
  emptyQuestion = "未提供用户提问",
  emptyAnswer = "未提供最终回答",
  thinking,
}: ConversationTranscriptProps) {
  const clock = useMemo(() => conversationClock(record), [record]);
  const full = conversationHistory(conversation);
  const currentStamp = currentLogStamp(record);
  const currentMeta =
    currentStamp ?? (record.date ? `${record.date}（仅提供日期）` : "未提供对话时间");
  const sections = splitSections(full || conversationHistory(context));
  if (full && sections.length === 1 && sections[0]?.title === "对话记录") {
    sections[0].title = "当前对话";
  }
  const hasCurrent = sections.some((section) => section.title === "当前对话");

  return (
    <div className="space-y-8">
      {full && currentStamp && !hasCurrent && (
        <TurnHeading title="当前对话时间" meta={currentStamp} clock={clock} />
      )}
      {sections.map((section, index) => (
        <section key={index} className="space-y-3" aria-label={section.title}>
          <TurnHeading
            title={section.title}
            meta={section.meta ?? (section.title === "当前对话" ? currentMeta : undefined)}
            clock={clock}
          />
          <div className="space-y-3">
            {section.messages.map((message, messageIndex) => (
              <MessageCard key={messageIndex} message={message} />
            ))}
          </div>
        </section>
      ))}
      {!full && !hasCurrent && (
        <section className="space-y-3 border-t border-border/70 pt-6" aria-label="当前对话">
          <TurnHeading title="当前对话" meta={currentMeta} clock={clock} />
          <div className="space-y-3">
            <MessageCard message={{ speaker: "user", text: question?.trim() || emptyQuestion }} />
            <MessageCard message={{ speaker: "assistant", text: answer?.trim() || emptyAnswer }} />
          </div>
          {thinking}
        </section>
      )}
    </div>
  );
}
