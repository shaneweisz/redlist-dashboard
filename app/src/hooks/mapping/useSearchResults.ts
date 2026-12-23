"use client";

import { useEffect, useRef, useState } from "react";

export interface SearchResults<T> {
  /** The answer to the current query; null while there is none (not asked, on its way, or failed). */
  results: T[] | null;
  loading: boolean;
  /** The service could not be reached, or did not answer in time. */
  failed: boolean;
}

/**
 * One search service's answer to what is typed: asked after a pause in the
 * typing, given up on after a while, and only ever the current query's. Each
 * service a box searches gets its own, so one being down or slow leaves the
 * others' results on screen (docs/specs/place.md, R19).
 *
 * `nonce` asks the same query again (a Search button pressed twice).
 */
export function useSearchResults<T>(
  query: string,
  run: (query: string, signal: AbortSignal) => Promise<T[]>,
  { minLength = 2, debounceMs = 350, timeoutMs = 12_000, nonce = 0 }: { minLength?: number; debounceMs?: number; timeoutMs?: number; nonce?: number } = {}
): SearchResults<T> {
  const trimmed = query.trim();
  const key = trimmed.length >= minLength ? `${nonce}:${trimmed}` : "";
  const [state, setState] = useState<{ key: string; results?: T[]; failed?: boolean } | null>(null);
  // The newest `run`, without asking again because its identity changed.
  const runRef = useRef(run);
  useEffect(() => {
    runRef.current = run;
  });

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    // Given up on after a while: on a weak signal a request can hang for
    // minutes, and "Searching…" for ever reads as broken, not slow.
    let timedOut = false;
    let giveUp: ReturnType<typeof setTimeout> | undefined;
    const timer = setTimeout(() => {
      giveUp = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);
      runRef.current(trimmed, controller.signal)
        .then(
          (results) => {
            if (!controller.signal.aborted) setState({ key, results });
          },
          () => {
            if (controller.signal.aborted && !timedOut) return;
            setState({ key, failed: true });
          }
        )
        .finally(() => clearTimeout(giveUp));
    }, debounceMs);
    return () => {
      clearTimeout(timer);
      clearTimeout(giveUp);
      controller.abort();
    };
  }, [key, debounceMs, timeoutMs]); // eslint-disable-line react-hooks/exhaustive-deps -- key is the query

  const current = key && state?.key === key ? state : null;
  return { results: current?.results ?? null, failed: !!current?.failed, loading: !!key && !current };
}
