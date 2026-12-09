import { useCallback, useEffect, useState } from "react";
import type { EvalRecord } from "./eval-types";
import { returnQueueToOverview } from "./eval-sampling";
import { backfillConfirmedReviewers } from "./eval-operator";
import { mergeCompletedImport } from "./eval-completed-import";
import completedHumanReviews from "@/data/completed-human-reviews.json";

const RECORDS_KEY = "maimai_eval_records_v2";
const ISSUES_KEY = "maimai_eval_issues_v2";
const LEGACY_RECORDS_KEY = "maimai_eval_records_v1";
const LEGACY_ISSUES_KEY = "maimai_eval_issues_v1";
const STORE_EVENT = "maimai_eval_store_updated";
const QUEUE_RETURN_KEY = "maimai_eval_queue_return_20261208_1218";
const REVIEWER_BACKFILL_KEY = "maimai_eval_reviewer_backfill_20261209_0633";
const COMPLETED_IMPORT_KEY = "maimai_eval_completed_import_20261209_0808_v2";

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

    // The uploaded historical batch is applied once, after legacy corrections.
    if (!window.localStorage.getItem(COMPLETED_IMPORT_KEY)) {
      const existing = loadFromStorage<EvalRecord[]>(RECORDS_KEY, []);
      window.localStorage.setItem(`${COMPLETED_IMPORT_KEY}_backup`, JSON.stringify(existing));
      const next = mergeCompletedImport(existing, completedHumanReviews as EvalRecord[]);
      window.localStorage.setItem(RECORDS_KEY, JSON.stringify(next));
      window.localStorage.setItem(COMPLETED_IMPORT_KEY, "done");
    }

    const sync = () => {
      setRecords(loadFromStorage<EvalRecord[]>(RECORDS_KEY, []));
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

  /** 一次写入多条会话的修改，用于批量入队与移出队列。 */
  const patchRecords = useCallback((patches: Map<string, Partial<EvalRecord>>) => {
    const next = loadFromStorage<EvalRecord[]>(RECORDS_KEY, []).map((record) => {
      const patch = patches.get(record.id);
      return patch ? { ...record, ...patch } : record;
    });
    window.localStorage.setItem(RECORDS_KEY, JSON.stringify(next));
    notifyStoreUpdated();
  }, []);

  const clearAllData = useCallback(() => {
    window.localStorage.removeItem(RECORDS_KEY);
    window.localStorage.removeItem(ISSUES_KEY);
    setRecords([]);
    notifyStoreUpdated();
  }, []);

  return {
    records,
    hydrated,
    importRecords,
    updateRecord,
    patchRecords,
    clearAllData,
  };
}
