import { useId, useMemo, useRef, useState } from "react";
import { format, parseISO } from "date-fns";
import { zhCN } from "date-fns/locale";
import { CalendarDays } from "lucide-react";
import type { DateRange } from "react-day-picker";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { sampleDateKey, type QuestionDateRange } from "@/lib/eval-sampling";
import type { EvalRecord } from "@/lib/eval-types";

export const ALL_QUESTION_DATES: QuestionDateRange = { startDate: "", endDate: "" };

export function QuestionDateRangePicker({ records, range, onChange, showLabel = false, size = "sm" }: {
  records: readonly EvalRecord[];
  range: QuestionDateRange;
  onChange: (range: QuestionDateRange) => void;
  showLabel?: boolean;
  size?: "default" | "sm";
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DateRange>();
  const trigger = useRef<HTMLButtonElement>(null);
  const { startDate, endDate } = range;
  const dateLabel = startDate === endDate ? startDate : `${startDate} 至 ${endDate}`;
  const latestSessionDate = useMemo(() => {
    let latest = "";
    for (const record of records) {
      const date = sampleDateKey(record.date);
      if (date && date > latest) latest = date;
    }
    return latest ? parseISO(latest) : new Date();
  }, [records]);

  function changeOpen(next: boolean) {
    if (next) setDraft(startDate && endDate ? { from: parseISO(startDate), to: parseISO(endDate) } : undefined);
    setOpen(next);
  }

  function selectRange(value: DateRange | undefined) {
    setDraft(value);
    if (!value?.from || !value.to) return;
    onChange({ startDate: format(value.from, "yyyy-MM-dd"), endDate: format(value.to, "yyyy-MM-dd") });
    setOpen(false);
  }

  return (
    <div className={showLabel ? "space-y-1" : undefined}>
      {showLabel && <Label htmlFor={id} className="text-xs">问答日期</Label>}
      <div className="flex flex-wrap items-center gap-2">
        <Popover open={open} onOpenChange={changeOpen} modal>
          <PopoverTrigger asChild>
            <Button ref={trigger} id={id} type="button" variant="outline" size={size}
              className="min-w-0 justify-start" aria-label={`问答日期${dateLabel ? ` ${dateLabel}` : showLabel ? " 选择起止日期" : ""}`}>
              <CalendarDays aria-hidden="true" />
              {dateLabel || (showLabel ? "选择起止日期" : "问答日期")}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" aria-label="选择日期范围" className="max-h-[var(--radix-popover-content-available-height)] w-auto max-w-[calc(100vw-2rem)] overflow-y-auto p-0">
            <Calendar mode="range" required resetOnSelect locale={zhCN} showOutsideDays={false}
              labels={{ labelPrevious: () => "上个月", labelNext: () => "下个月" }}
              defaultMonth={draft?.from ?? latestSessionDate} selected={draft} onSelect={selectRange} />
            <p role="status" className="border-t border-border px-3 py-2 text-xs text-muted-foreground">
              {draft?.from && !draft.to ? "选择结束日期" : "选择开始日期"}
            </p>
          </PopoverContent>
        </Popover>
        {startDate && <Button type="button" variant="ghost" size={size} aria-label="清除日期范围" onClick={() => {
          trigger.current?.focus({ preventScroll: true });
          onChange(ALL_QUESTION_DATES);
        }}>清除</Button>}
      </div>
    </div>
  );
}
