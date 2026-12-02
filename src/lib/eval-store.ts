import { useCallback, useEffect, useState } from "react";
import { SEED_ISSUES, SEED_RECORDS } from "./eval-seed";
import type { EvalRecord, IssueTicket } from "./eval-types";

const RECORDS_KEY = "maimai_eval_records_v1";
const ISSUES_KEY = "maimai_eval_issues_v1";

function loadFromStorage<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function useEvalStore() {
  const [records, setRecords] = useState<EvalRecord[]>(SEED_RECORDS);
  const [issues, setIssues] = useState<IssueTicket[]>(SEED_ISSUES);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setRecords(loadFromStorage<EvalRecord[]>(RECORDS_KEY, SEED_RECORDS));
    setIssues(loadFromStorage<IssueTicket[]>(ISSUES_KEY, SEED_ISSUES));
    setHydrated(true);
  }, []);

  const updateRecord = useCallback((id: string, patch: Partial<EvalRecord>) => {
    setRecords((prev) => {
      const next = prev.map((r) => (r.id === id ? { ...r, ...patch } : r));
      window.localStorage.setItem(RECORDS_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const upsertIssueForRecord = useCallback((record: EvalRecord) => {
    setIssues((prev) => {
      const exists = prev.find((i) => i.recordId === record.id);
      const ownerRole =
        record.missingType === "缺工具/进阶能力"
          ? "产品"
          : record.missingType
            ? "AI文档工程师"
            : "研发";
      const owner =
        ownerRole === "AI文档工程师"
          ? "林清（文档）"
          : ownerRole === "产品"
            ? "周明（产品）"
            : "陈浩（算法）";

      let next: IssueTicket[];
      if (exists) {
        next = prev.map((i) =>
          i.recordId === record.id
            ? {
                ...i,
                failReason: record.humanFailReason || i.failReason,
                ...(record.missingType ? { missingType: record.missingType } : {}),
                ownerRole,
              }
            : i,
        );
      } else {
        const ticket: IssueTicket = {
          id: `ISS-${record.date.replace(/-/g, "")}-${String(prev.length + 1).padStart(2, "0")}`,
          recordId: record.id,
          date: record.date,
          originalConclusion: record.humanConclusion ?? "不通过",
          status: "待处理",
          plantName: record.plantName,
          country: record.country,
          scenario: record.scenario,
          question: record.question,
          failReason: record.humanFailReason || "人工复核不通过",
          ...(record.missingType ? { missingType: record.missingType } : {}),
          ownerRole,
          owner,
          actionPlan:
            record.missingType === "缺硬件资料/APP用户手册"
              ? "向官网/产品中心获取对应产品文档并补充至知识库"
              : record.missingType === "缺FAQ或SOP"
                ? "从资料库补充 FAQ 与对应 SOP，上传至知识库/Skills"
                : record.missingType === "缺工具/进阶能力"
                  ? "评估并排期补充工具调用或 AI 进阶能力"
                  : "定位失败原因并纳入回归测试修复",
          plannedDate: "2026-12-06",
          retestConclusion: "待复测",
        };
        next = [ticket, ...prev];
      }
      window.localStorage.setItem(ISSUES_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const updateIssue = useCallback((id: string, patch: Partial<IssueTicket>) => {
    setIssues((prev) => {
      const next = prev.map((i) => (i.id === id ? { ...i, ...patch } : i));
      window.localStorage.setItem(ISSUES_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const resetDemoData = useCallback(() => {
    window.localStorage.removeItem(RECORDS_KEY);
    window.localStorage.removeItem(ISSUES_KEY);
    setRecords(SEED_RECORDS);
    setIssues(SEED_ISSUES);
  }, []);

  return {
    records,
    issues,
    hydrated,
    updateRecord,
    upsertIssueForRecord,
    updateIssue,
    resetDemoData,
  };
}