import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ConversationTranscript } from "@/components/conversation-transcript";
import {
  conversationClock,
  localizeLogMeta,
  currentLogStamp,
  conversationHeaderDate,
} from "@/lib/conversation-time";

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

  it("uses the station time zone before user and country", () => {
    const clock = conversationClock({
      country: "GB",
      sourceRow: { 电站时区: "Europe/Paris", 用户时区: "Asia/Kolkata" },
    });
    expect(localizeLogMeta(stamp, clock.format)).toBe("2026-11-24 19:24:58 UTC+1");
  });

  it("renders a current-only turn from the spreadsheet and keeps the no-history note out of the assistant reply", () => {
    const record = {
      id: "de",
      country: "DE",
      date: "2026-12-14",
      sourceRow: {
        "对话时间(UTC+8)": "2026-12-14 00:16:34",
        用户时区: "Asia/Shanghai",
      },
    };
    render(
      <ConversationTranscript
        record={record}
        context="本次导出没有更早的同用户同会话记录；导出前文还不知道。"
        question="问题"
        answer="回答"
      />,
    );
    expect(screen.getByText("2026-12-13 17:16:34 UTC+1").title).toContain("Europe/Berlin");
    expect(conversationHeaderDate(record)).toBe("2026-12-13");
    expect(screen.getAllByRole("article")).toHaveLength(2);
    expect(screen.queryByText(/同会话前文|没有更早/)).toBeNull();
    expect(screen.getByRole("heading", { name: "当前对话" })).toBeVisible();
  });

  it("uses the same station across history and current even when DST changes", () => {
    const record = {
      id: "de",
      country: "GB",
      sourceRow: { plant_timezone: "Europe/Berlin", "对话时间（UTC+8）": "2026-03-29 09:00:00" },
    };
    render(
      <ConversationTranscript
        record={record}
        context="[同会话前文 | 2026-03-29 08:59:59 UTC+8 | 原日志第5行] 用户：早"
      />,
    );
    expect(screen.getByText("2026-03-29 01:59:59 UTC+1 | 原日志第5行")).toBeVisible();
    expect(screen.getByText("2026-03-29 03:00:00 UTC+2")).toBeVisible();
  });

  it("automatically localizes both translated turns and identifies country-only estimates", () => {
    const record = {
      id: "au",
      country: "AU",
      sourceRow: { "对话时间(UTC+8)": "2026-11-25 02:26:04" },
    };
    render(
      <ConversationTranscript
        record={record}
        conversation={context + " [当前问答] 用户：好 回答：你好"}
      />,
    );
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.getAllByText("电站时间（估算）")).toHaveLength(2);
    expect(screen.getByRole("heading", { name: "当前对话" })).toBeVisible();
    expect(screen.getByText(/05:24:58 UTC\+11/)).toBeVisible();
    expect(screen.getByText("2026-11-25 05:26:04 UTC+11")).toBeVisible();
  });

  it("honors explicit offsets over column offsets and ignores scoring time and date-only cells", () => {
    expect(
      currentLogStamp({ country: "DE", sourceRow: { "对话时间(UTC+8)": "2026-12-14T00:16:34Z" } }),
    ).toBe("2026-12-14 00:16:34 UTC+0");
    expect(
      currentLogStamp({
        country: "DE",
        sourceRow: { 对话日期: "2026-12-14", AI评分时间: "2026-12-14 08:00:00" },
      }),
    ).toBeUndefined();
    expect(
      currentLogStamp({ country: "DE", sourceRow: { 对话时间: "2026-02-30 05:00:00" } }),
    ).toBeUndefined();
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

  it("uses station details instead of the Australian fallback and handles seasonal offsets", () => {
    const stamp = "2026-12-14 10:39:59 UTC+8";
    const au = conversationClock({ country: "澳大利亚" });
    expect(localizeLogMeta(stamp, au.format)).toBe("2026-12-14 13:39:59 UTC+11");
    expect(localizeLogMeta("2026-07-14 10:39:59 UTC+8", au.format)).toBe(
      "2026-07-14 12:39:59 UTC+10",
    );
    const city = conversationClock({ country: "AU", sourceRow: { 电站城市: "Brisbane" } });
    expect(localizeLogMeta(stamp, city.format)).toBe("2026-12-14 12:39:59 UTC+10");
    const exact = conversationClock({
      country: "AU",
      sourceRow: { 电站城市: "Brisbane", station_time_zone: "Australia/Adelaide" },
    });
    expect(exact.estimated).toBe(false);
    expect(localizeLogMeta(stamp, exact.format)).toBe("2026-12-14 13:09:59 UTC+10:30");
  });

  it("hides the export note in cached translations with older conversation markers", () => {
    render(
      <ConversationTranscript
        record={{ id: "a", country: "-" }}
        conversation={
          "同会话前文上下文：本次导出没有更早的同用户同会话记录；导出前文还不知道。\n[当前问答] 用户：问题 回答：回复"
        }
      />,
    );
    expect(screen.getByRole("heading", { name: "当前对话" })).toBeVisible();
    expect(screen.queryByText(/同会话前文|没有更早/)).toBeNull();
    expect(screen.getAllByRole("article")).toHaveLength(2);
    expect(screen.queryByRole("combobox")).toBeNull();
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
