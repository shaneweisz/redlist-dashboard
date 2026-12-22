import { useEffect, useRef, useState } from "react";
import type { SummaryScopeState } from "./useSummaryScope";

/**
 * One view's data, fetched once per scope while the view is on screen, with a
 * retry after a failure. `load` must keep its identity from render to render
 * (a module-level function).
 */
export function useFetchOnce<T>(active: boolean, scope: SummaryScopeState, load: (scopeQs: string) => Promise<T>) {
  const { scopeKey, scopeQs, isCurrentScope } = scope;
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  // Fetch-if-needed, driven by `active` rather than a click handler, so it
  // also runs when the view is entered via URL load or browser back/forward.
  // A ref (not the loading state) gates the fetch — the loading state in the
  // deps would re-run this effect the instant setLoading(true) commits,
  // cancelling the very fetch it just started.
  const startedRef = useRef(false);
  useEffect(() => {
    if (!active || data || failed || startedRef.current) return;
    startedRef.current = true;
    setLoading(true);
    const requestScopeKey = scopeKey;
    load(scopeQs)
      // A scope change resets the data and the started flag (the effect
      // below) so a fresh fetch can start — but doesn't cancel THIS one, so
      // skip applying it if it resolves after that happened.
      .then((result) => { if (isCurrentScope(requestScopeKey)) setData(result); })
      // A failure shows the table's "failed to load" row, whose Try again
      // lowers the failed flag: with the started flag lowered here, that asks
      // again. A failure used to leave the table empty, the started flag
      // raised and nothing to retry with (and, for a network error, an
      // unhandled rejection).
      .catch(() => {
        if (!isCurrentScope(requestScopeKey)) return;
        startedRef.current = false;
        setFailed(true);
      })
      // Only this scope's own request ends its loading state: an older one,
      // finishing after the scope moved on, used to clear the flag while the
      // new request was still out.
      .finally(() => { if (isCurrentScope(requestScopeKey)) setLoading(false); });
  }, [active, data, failed, scopeKey, scopeQs, isCurrentScope, load]);

  // The data is a fetch-once cache keyed only by view, not by scope — without
  // this, another scope would keep showing the last one's numbers.
  //
  // Declared after the fetch effect, and that order is load-bearing: on a
  // scope change the fetch effect runs first, with the last scope's data and
  // flags. Known gap, kept as it was: a scope change while a request is still
  // out lowers the started flag here, but nothing then re-runs the fetch
  // effect, and the old request's `finally` is skipped as stale, so the
  // spinner stays until the view is left and entered again.
  const prevScopeKeyRef = useRef(scopeKey);
  useEffect(() => {
    if (prevScopeKeyRef.current === scopeKey) return;
    prevScopeKeyRef.current = scopeKey;
    setData(null);
    startedRef.current = false;
    setFailed(false);
  }, [scopeKey, scopeQs]);

  return { data, loading, failed, retry: () => setFailed(false) };
}
