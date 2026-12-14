import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ConversationTranscript } from "@/components/conversation-transcript";
import { conversationClock, localizeLogMeta } from "@/lib/conversation-time";

const stamp = "2026-11-25 02:24:58 UTC+8";
const context = `[同会话前文 | ${stamp} | 原日志第1302行] 用户：1:00 PM 回答：${stamp}`;
afterEach(cleanup);

describe("conversation timestamps", () => {
  it("shows Belgian local time on the preceding day without editing the transcript or log reference", () => {
    render(<ConversationTranscript record={{ id: "a", country: "BE" }} context={context} />);
    const meta = screen.getByText("2026-11-24 19:24:58 UTC+1 | 原日志第1302行");
    expect(meta.title).toContain(stamp);
    expect(screen.getByText("1:00 PM")).toBeInTheDocument();
    expect(screen.getByText(stamp)).toBeInTheDocument();
  });

  it("uses the historical offset for each turn across the daylight saving change", () => {
    const conversation =
      "[同会话前文 | 2026-03-29 08:59:59 UTC+8] 用户：A [同会话前文 | 2026-03-29 09:00:00 UTC+8] 用户：B";
    render(
      <ConversationTranscript
        record={{ id: "b", country: "比利时" }}
        conversation={conversation}
      />,
    );
    expect(screen.getByText("2026-03-29 01:59:59 UTC+1")).toBeInTheDocument();
    expect(screen.getByText("2026-03-29 03:00:00 UTC+2")).toBeInTheDocument();
  });

  it("uses the user time zone before plant and country", () => {
    const clock = conversationClock({
      country: "BE",
      sourceRow: { 电站时区: "Europe/Paris", 用户时区: "Asia/Kolkata" },
    });
    expect(localizeLogMeta(stamp, clock.format)).toBe("2026-11-24 23:54:58 UTC+5:30");
  });

  it("supports explicit fixed offsets and a negative source offset", () => {
    const clock = conversationClock({
      country: "AU",
      sourceRow: { user_timezone: "invalid", 电站时区: "UTC+09:30" },
    });
    expect(localizeLogMeta("2026-12-31 23:30:00 UTC-05:00", clock.format)).toBe(
      "2027-01-01 14:00:00 UTC+9:30",
    );
  });

  it("offers a per-record choice when country alone is ambiguous", () => {
    const { rerender } = render(
      <ConversationTranscript record={{ id: "first", country: "AU" }} context={context} />,
    );
    const select = screen.getByRole("combobox", { name: "用户时区" });
    expect(screen.getByText(/UTC\+8（原日志时间）/)).toBeInTheDocument();
    fireEvent.change(select, { target: { value: "Australia/Sydney" } });
    expect(screen.getByText(/05:24:58 UTC\+11/)).toBeInTheDocument();
    fireEvent.change(select, { target: { value: "Australia/Brisbane" } });
    expect(screen.getByText(/04:24:58 UTC\+10/)).toBeInTheDocument();
    rerender(<ConversationTranscript record={{ id: "second", country: "AU" }} context={context} />);
    expect(select).toHaveValue("");
  });

  it.each([
    "未注明时间",
    "02:24:58",
    "2026-11-25 02:24:58",
    "2026-02-30 12:00:00 UTC+8",
    "2026-01-01 02:00:00 UTC+8:90",
  ])("preserves incomplete or invalid metadata: %s", (meta) => {
    expect(localizeLogMeta(meta, conversationClock({ country: "GB" }).format)).toBe(meta);
  });

  it("does not apply the reviewer's time zone to unknown countries", () => {
    expect(localizeLogMeta(stamp, conversationClock({ country: "-" }).format)).toBe(
      stamp + "（原日志时间）",
    );
  });
});
