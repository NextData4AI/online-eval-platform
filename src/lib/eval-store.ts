import { useCallback, useEffect, useMemo, useState } from "react";
import { useDemoSession } from "@/components/demo-session";
import type { EvalRecord } from "./eval-types";
import { returnQueueToOverview } from "./eval-sampling";
import { backfillConfirmedReviewers, canSeeEvaluation, DEMO_OPERATORS, ownsAnnotation } from "./eval-operator";
import { applySavedReviewScoreRule } from "./eval-review";
import { assignmentPatches, type QueuePick } from "./eval-queue";
import { newImportRows } from "./eval-append";

const RECORDS_KEY = "maimai_eval_records_v2";
const ISSUES_KEY = "maimai_eval_issues_v2";
const LEGACY_RECORDS_KEY = "maimai_eval_records_v1";
const LEGACY_ISSUES_KEY = "maimai_eval_issues_v1";
const STORE_EVENT = "maimai_eval_store_updated";
const QUEUE_RETURN_KEY = "maimai_eval_queue_return_20261208_1218";
const REVIEWER_BACKFILL_KEY = "maimai_eval_reviewer_backfill_20261209_0633";
const RESULT_FIELDS = [
  "reviewStatus", "standardAnswer", "regressionResult",
  "regressionEvidence", "calibrationStatus", "calibrationReason", "calibrationCriteriaGap", "calibrationSuggestion",
] as const satisfies readonly (keyof EvalRecord)[];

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
  const { operator } = useDemoSession();
  const [records, setRecords] = useState<EvalRecord[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    window.localStorage.removeItem(LEGACY_RECORDS_KEY);
    window.localStorage.removeItem(LEGACY_ISSUES_KEY);

    // 本次运营要求：现有队列一次性退回总览；新抽样入队不受后续刷新影响。
    if (!window.localStorage.getItem(QUEUE_RETURN_KEY)) {
      const existing = loadFromStorage<EvalRecord[]>(RECORDS_KEY, []);
      if (existing.length) {
        window.localStorage.setItem(`${QUEUE_RETURN_KEY}_backup`, JSON.stringify(existing));
        window.localStorage.setItem(RECORDS_KEY, JSON.stringify(returnQueueToOverview(existing)));
      }
      window.localStorage.setItem(QUEUE_RETURN_KEY, "done");
    }

    // One-time, user-confirmed correction; never relabel future submissions.
    if (!window.localStorage.getItem(REVIEWER_BACKFILL_KEY)) {
      const existing = loadFromStorage<EvalRecord[]>(RECORDS_KEY, []);
      if (existing.length) {
        const corrected = backfillConfirmedReviewers(existing);
        if (corrected !== existing) {
          window.localStorage.setItem(`${REVIEWER_BACKFILL_KEY}_backup`, JSON.stringify(existing));
          window.localStorage.setItem(RECORDS_KEY, JSON.stringify(corrected));
        }
        window.localStorage.setItem(REVIEWER_BACKFILL_KEY, "done");
      }
    }

    const sync = () => {
      setRecords(loadFromStorage<EvalRecord[]>(RECORDS_KEY, []).map(applySavedReviewScoreRule));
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
    if (operator.role !== "admin") return;
    // Read at commit time, after the asynchronous file parse. Never replace an
    // unreadable history with an empty fallback.
    const existing: EvalRecord[] = JSON.parse(window.localStorage.getItem(RECORDS_KEY) ?? "[]");
    const added = newImportRows(existing, newRecords);
    if (added.length) {
      window.localStorage.setItem(RECORDS_KEY, JSON.stringify([...added, ...existing]));
      notifyStoreUpdated();
    }
    return { added: added.length, skipped: newRecords.length - added.length };
  }, [operator]);

  const updateRecord = useCallback((id: string, changes: Partial<EvalRecord> | ((record: EvalRecord) => Partial<EvalRecord> | undefined)) => {
    let saved = false;
    const next = loadFromStorage<EvalRecord[]>(RECORDS_KEY, []).map((record) => {
      if (record.id !== id || !canSeeEvaluation(record, operator)) return record;
      const patch = typeof changes === "function" ? changes(record) : changes;
      if (!patch) return record;
      if ((patch.reviewStatus || patch.reviewDraft) && (!ownsAnnotation(record, operator) || record.reviewStatus === "已复核")) return record;
      const updated = { ...record, ...patch };
      if (updated.reviewStatus === "已复核" && RESULT_FIELDS.some((field) => updated[field] !== record[field])) {
        updated.resultUpdatedAt = new Date().toISOString();
      }
      if (patch.reviewStatus === "已复核") delete updated.reviewDraft;
      if (patch.materialSufficient === true) delete updated.missingType;
      if (patch.reviewDraft) {
        delete updated.hasDivergence;
        delete updated.divergenceResolved;
        delete updated.finalConclusion;
        delete updated.finalScore;
      }
      saved = true;
      return updated;
    });
    if (saved) {
      window.localStorage.setItem(RECORDS_KEY, JSON.stringify(next));
      notifyStoreUpdated();
    }
    return saved;
  }, [operator]);

  const assignRecords = useCallback((picks: QueuePick[], operatorId: string) => {
    if (operator.role !== "admin" || !DEMO_OPERATORS.some((reviewer) => reviewer.id === operatorId)) return 0;
    const existing = loadFromStorage<EvalRecord[]>(RECORDS_KEY, []);
    const patches = assignmentPatches(existing, picks, operatorId);
    if (!patches.size) return 0;
    const next = existing.map((record) => {
      const patch = patches.get(record.id);
      return patch ? { ...record, ...patch } : record;
    });
    window.localStorage.setItem(RECORDS_KEY, JSON.stringify(next));
    notifyStoreUpdated();
    return patches.size;
  }, [operator]);

  const clearAllData = useCallback(() => {
    if (operator.role !== "admin") return;
    window.localStorage.removeItem(RECORDS_KEY);
    window.localStorage.removeItem(ISSUES_KEY);
    setRecords([]);
    notifyStoreUpdated();
  }, [operator]);

  const visibleRecords = useMemo(() => operator.role === "admin" ? records : records.filter((record) => canSeeEvaluation(record, operator)), [records, operator]);
  return {
    records: visibleRecords,
    hydrated,
    importRecords,
    updateRecord,
    assignRecords,
    clearAllData,
  };
}
