import { useEffect, useState } from "react";
import type { SummaryScopeState } from "./useSummaryScope";

/**
 * One view's data, fetched once per scope while the view is on screen, with a
 * retry after a failure. `load` must keep its identity from render to render
 * (a module-level function).
 *
 * What came back is kept with the scope it was asked for, and counts only
 * while that scope is on screen: another scope has no data, is not failed,
 * and starts its own request. So a scope change while a request is out simply
 * asks again (it used to leave the spinner up until the view was left and
 * entered again).
 */
export function useFetchOnce<T>(active: boolean, scope: SummaryScopeState, load: (scopeQs: string) => Promise<T>) {
  const { scopeKey, scopeQs } = scope;
  const [result, setResult] = useState<{ scopeKey: string; data: T } | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const answered = result?.scopeKey === scopeKey;
  const failed = failedKey === scopeKey;

  // Fetch-if-needed, driven by `active` rather than a click handler, so it
  // also runs when the view is entered via URL load or browser back/forward.
  // A request whose view was left, or whose scope moved on, is dropped when
  // it answers: the cleanup marks it stale.
  useEffect(() => {
    if (!active || answered || failed) return;
    let stale = false;
    load(scopeQs)
      // An answer also ends any failure on record: a scope that failed, was
      // left, and is come back to is asked again rather than shown as failed.
      .then((data) => { if (!stale) { setResult({ scopeKey, data }); setFailedKey(null); } })
      // A failure shows the table's "failed to load" row, whose Try again
      // lowers the flag, and this effect asks again.
      .catch(() => { if (!stale) setFailedKey(scopeKey); });
    return () => { stale = true; };
  }, [active, answered, failed, scopeKey, scopeQs, load]);

  return {
    data: answered ? result.data : null,
    /** The view is on screen and its answer is not in: derived, so there is no render between asking and waiting. */
    loading: active && !answered && !failed,
    failed,
    retry: () => setFailedKey(null),
  };
}
