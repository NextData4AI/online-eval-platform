import { useCallback, useEffect, useState } from "react";
import type { EvalRecord, IssueTicket } from "./eval-types";

const RECORDS_KEY = "maimai_eval_records_v2";
const ISSUES_KEY = "maimai_eval_issues_v2";
const LEGACY_RECORDS_KEY = "maimai_eval_records_v1";
const LEGACY_ISSUES_KEY = "maimai_eval_issues_v1";
const STORE_EVENT = "maimai_eval_store_updated";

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

function notifyStoreUpdated() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(STORE_EVENT));
  }
}

export function useEvalStore() {
  const [records, setRecords] = useState<EvalRecord[]>([]);
  const [issues, setIssues] = useState<IssueTicket[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    window.localStorage.removeItem(LEGACY_RECORDS_KEY);
    window.localStorage.removeItem(LEGACY_ISSUES_KEY);

    const sync = () => {
      setRecords(loadFromStorage<EvalRecord[]>(RECORDS_KEY, []));
      setIssues(loadFromStorage<IssueTicket[]>(ISSUES_KEY, []));
      setHydrated(true);
    };
    sync();
    window.addEventListener(STORE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(STORE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const importRecords = useCallback((newRecords: EvalRecord[]) => {
    const next = [...newRecords, ...loadFromStorage<EvalRecord[]>(RECORDS_KEY, [])];
    window.localStorage.setItem(RECORDS_KEY, JSON.stringify(next));
    notifyStoreUpdated();
  }, []);

  const updateRecord = useCallback((id: string, patch: Partial<EvalRecord>) => {
    const next = loadFromStorage<EvalRecord[]>(RECORDS_KEY, []).map((record) => {
      if (record.id !== id) return record;
      const updated = { ...record, ...patch };
      if (patch.reviewStatus === "已复核") delete updated.reviewDraft;
      if (patch.materialSufficient === true) delete updated.missingType;
      if (patch.reviewDraft) {
        delete updated.hasDivergence;
        delete updated.divergenceResolved;
        delete updated.finalConclusion;
        delete updated.finalScore;
      }
      return updated;
    });
    window.localStorage.setItem(RECORDS_KEY, JSON.stringify(next));
    notifyStoreUpdated();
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
      notifyStoreUpdated();
      return next;
    });
  }, []);

  const updateIssue = useCallback((id: string, patch: Partial<IssueTicket>) => {
    setIssues((prev) => {
      const next = prev.map((i) => (i.id === id ? { ...i, ...patch } : i));
      window.localStorage.setItem(ISSUES_KEY, JSON.stringify(next));
      notifyStoreUpdated();
      return next;
    });
  }, []);

  const clearAllData = useCallback(() => {
    window.localStorage.removeItem(RECORDS_KEY);
    window.localStorage.removeItem(ISSUES_KEY);
    setRecords([]);
    setIssues([]);
    notifyStoreUpdated();
  }, []);

  return {
    records,
    issues,
    hydrated,
    importRecords,
    updateRecord,
    upsertIssueForRecord,
    updateIssue,
    clearAllData,
  };
}
