import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { AutoSampleDialog } from "@/components/auto-sample-dialog";
import { SEED_RECORDS } from "@/lib/eval-seed";
import type { EvalRecord } from "@/lib/eval-types";

it("预览按顺序去重，取消不入队，确认提交预览的会话", () => {
  const seed = SEED_RECORDS[0];
  if (!seed) throw new Error("Missing evaluation fixture");
  const records: EvalRecord[] = [
    { ...seed, id: "down-low", userFeedback: "点踩", machineTotal: 20, inQueue: false },
    { ...seed, id: "down-high", userFeedback: "点踩", machineTotal: 91, inQueue: false },
    { ...seed, id: "up-low", userFeedback: "点赞", machineTotal: 30, inQueue: false },
    { ...seed, id: "low", userFeedback: "未评价", machineTotal: 10, inQueue: false },
    { ...seed, id: "queued", userFeedback: "点踩", machineTotal: 5, inQueue: true },
  ];
  const storageKey = "maimai_eval_sample_quota";
  const legacyQuota = JSON.stringify({ down: 12, up: 12, low: 12, high: 12 });
  window.localStorage.setItem(storageKey, legacyQuota);
  try {
    const onConfirm = vi.fn();
    render(<AutoSampleDialog records={records} onConfirm={onConfirm} />);
    const openDialog = () => {
      fireEvent.click(screen.getByRole("button", { name: "自动抽样" }));
      return within(screen.getByRole("dialog", { name: "自动抽样到标注队列" }));
    };

    let dialog = openDialog();
    expect(dialog.getAllByRole("spinbutton")).toHaveLength(4);
    for (const input of dialog.getAllByRole("spinbutton")) expect(input).toHaveValue(5);
    fireEvent.change(dialog.getByRole("spinbutton", { name: "1. 点踩问题" }), { target: { value: "1" } });
    fireEvent.click(dialog.getByRole("button", { name: "取消" }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(storageKey)).toBe(legacyQuota);

    dialog = openDialog();
    const down = dialog.getByRole("spinbutton", { name: "1. 点踩问题" });
    expect(down).toHaveValue(5);
    fireEvent.change(down, { target: { value: "1" } });
    expect(dialog.getByText(/本次名额合计/)).toHaveTextContent("本次名额合计 16 条，实际可抽 4 条");
    fireEvent.click(dialog.getByRole("button", { name: "添加到标注队列" }));
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith([
      { id: "down-low", source: "点踩", signals: ["点踩"] },
      { id: "up-low", source: "点赞", signals: ["点赞"] },
      { id: "low", source: "低分", signals: [] },
      { id: "down-high", source: "高分", signals: ["点踩"] },
    ]);
  } finally {
    window.localStorage.removeItem(storageKey);
  }
});

it("多选场景和日期范围同时限制预览与确认入队", () => {
  const seed = SEED_RECORDS[0];
  if (!seed) throw new Error("Missing evaluation fixture");
  const base: EvalRecord = { ...seed, inQueue: false, userFeedback: "未评价" };
  const records: EvalRecord[] = [
    { ...base, id: "start", scenario: "知识问答", date: "2026/12/9", userFeedback: "点踩", machineTotal: 90 },
    { ...base, id: "end", scenario: "数据查询", date: "2026-12-10T23:59:59-05:00", machineTotal: 30 },
    { ...base, id: "old", scenario: "知识问答", date: "2026-12-08", machineTotal: 1 },
    { ...base, id: "late", scenario: "数据查询", date: "2026-12-11", machineTotal: 100 },
    { ...base, id: "other-scene", scenario: "设备诊断", date: "2026-12-10", machineTotal: 98 },
    { ...base, id: "queued", scenario: "数据查询", date: "2026-12-10", machineTotal: 99, inQueue: true },
    { ...base, id: "unknown-date", scenario: "知识问答", date: "-", machineTotal: 92 },
  ];
  const onConfirm = vi.fn();
  try {
    render(<AutoSampleDialog records={records} onConfirm={onConfirm} />);
    fireEvent.click(screen.getByRole("button", { name: "自动抽样" }));
    const dialog = within(screen.getByRole("dialog", { name: "自动抽样到标注队列" }));
    const available = () => dialog.getByText(/当前范围有/);
    expect(available()).toHaveTextContent("当前范围有 6 条未入队会话");
    fireEvent.click(dialog.getByRole("button", { name: "知识问答" }));
    fireEvent.click(dialog.getByRole("button", { name: "数据查询" }));
    expect(available()).toHaveTextContent("当前范围有 5 条未入队会话");

    const openCalendar = () => {
      fireEvent.click(dialog.getByRole("button", { name: /^问答日期/ }));
      return within(screen.getByRole("dialog", { name: "选择日期范围" }));
    };
    const pickDay = (calendar: ReturnType<typeof within>, day: number) => {
      fireEvent.click(calendar.getByRole("button", { name: new RegExp(`2026年12月${day}日`) }));
    };
    const confirm = dialog.getByRole("button", { name: "添加到标注队列" });

    let calendar = openCalendar();
    pickDay(calendar, 9);
    expect(calendar.getByText("选择结束日期")).toBeVisible();
    expect(available()).toHaveTextContent("当前范围有 5 条未入队会话");
    pickDay(calendar, 9);
    expect(available()).toHaveTextContent("当前范围有 1 条未入队会话");
    fireEvent.click(dialog.getByRole("button", { name: "清除日期范围" }));
    expect(available()).toHaveTextContent("当前范围有 5 条未入队会话");

    calendar = openCalendar();
    pickDay(calendar, 10);
    pickDay(calendar, 9);
    expect(dialog.getByRole("button", { name: "问答日期 2026-12-09 至 2026-12-10" })).toBeVisible();
    expect(available()).toHaveTextContent("当前范围有 2 条未入队会话");
    expect(dialog.getByText(/本次名额合计/)).toHaveTextContent("实际可抽 2 条");
    fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith([
      { id: "start", source: "点踩", signals: ["点踩"] },
      { id: "end", source: "低分", signals: [] },
    ]);
  } finally {
    window.localStorage.removeItem("maimai_eval_sample_quota");
  }
});
