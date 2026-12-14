import { useMemo, useState, type ReactNode } from "react";
import { conversationClock, localizeLogMeta } from "@/lib/conversation-time";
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
  record: Pick<EvalRecord, "id" | "country" | "sourceRow">;
  conversation?: string | undefined;
  context?: string | undefined;
  question?: string | undefined;
  answer?: string | undefined;
  emptyContext?: string;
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
  const marker = /\[同会话前文\s*(?:\|([^\]]*))?\]/g;
  const matches = [...source.matchAll(marker)];
  if (!matches.length) {
    const messages = parseMessages(source);
    return messages.length ? [{ title: "对话记录", messages }] : [];
  }

  const sections: ConversationSection[] = [];
  const prefix = source.slice(0, matches[0]?.index ?? 0).trim();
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
      title: `前文 ${sections.filter((section) => section.title.startsWith("前文")).length + 1}`,
      meta: match[1]?.trim().replace(/\s*\|\s*/g, "  |  ") || undefined,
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

function ConversationSectionView({
  section,
  clock,
}: {
  section: ConversationSection;
  clock: ReturnType<typeof conversationClock>;
}) {
  const meta = section.meta && localizeLogMeta(section.meta, clock.format);
  return (
    <section className="space-y-3" aria-label={section.title}>
      <div className="space-y-1.5">
        <h3 className="text-sm font-semibold text-foreground">{section.title}</h3>
        {section.meta && (
          <p
            className="break-words font-mono text-[11px] leading-5 text-muted-foreground"
            title={
              clock.format && meta !== section.meta
                ? `${clock.zone} · 原日志时间 ${section.meta}`
                : undefined
            }
          >
            {meta}
          </p>
        )}
      </div>
      <div className="space-y-3">
        {section.messages.map((message, index) => (
          <MessageCard key={`${message.speaker}-${index}`} message={message} />
        ))}
      </div>
    </section>
  );
}

export function ConversationTranscript({
  record,
  conversation,
  context,
  question,
  answer,
  emptyContext = "无前文上下文",
  emptyQuestion = "未提供用户提问",
  emptyAnswer = "未提供最终回答",
  thinking,
}: ConversationTranscriptProps) {
  const [override, setOverride] = useState<{ id: string; zone: string }>();
  const zone = override?.id === record.id ? override.zone : "";
  const clock = useMemo(() => conversationClock(record, zone), [record, zone]);
  const full = conversation?.trim();
  const sections = splitSections(full || context || "");
  const hasTimestamp = sections.some(
    ({ meta }) => meta && localizeLogMeta(meta, undefined) !== meta,
  );

  return (
    <div className="space-y-8">
      {hasTimestamp && clock.choices.length > 0 && (
        <label className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          用户时区
          <select
            className="rounded-md border border-input bg-card px-2 py-1.5 text-foreground"
            value={zone}
            onChange={(event) => setOverride({ id: record.id, zone: event.target.value })}
          >
            <option value="">未指定，显示原日志时间</option>
            {clock.choices.map((choice) => (
              <option key={choice} value={choice}>
                {choice}
              </option>
            ))}
          </select>
        </label>
      )}
      {sections.map((section, index) => (
        <ConversationSectionView
          key={`${section.title}-${index}`}
          section={section}
          clock={clock}
        />
      ))}
      {!full && !sections.length && (
        <section className="space-y-3" aria-label="同会话前文">
          <h3 className="text-sm font-semibold text-foreground">同会话前文</h3>
          <p className="rounded-lg border border-dashed border-border bg-muted/30 px-4 py-3 text-xs text-muted-foreground">
            {emptyContext}
          </p>
        </section>
      )}

      {!full && (
        <section className="space-y-3 border-t border-border/70 pt-6" aria-label="当前问答">
          <h3 className="text-sm font-semibold text-foreground">当前问答</h3>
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
