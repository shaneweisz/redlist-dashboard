import { useEffect, useMemo, useState } from "react";
import type { GbifRecordMode } from "@/lib/gbif-records";
import { applyDescribedSource, withGbifMode } from "@/lib/summary/rows";
import type { DescribedSource, TaxonSummary } from "@/lib/summary/types";
import type { SummaryScopeState } from "./useSummaryScope";

/** The table's top-level rows for the scope in force: one per taxon, and the "all" row. */
export function useTaxaRows(scope: SummaryScopeState, gbifRecordMode: GbifRecordMode, describedSource: DescribedSource) {
  const { scopeKey, scopeQs } = scope;
  const [rawTaxa, setTaxa] = useState<TaxonSummary[]>([]);
  const taxa = useMemo(() => withGbifMode(rawTaxa, gbifRecordMode), [rawTaxa, gbifRecordMode]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Counts the presses of Try again: each asks again for the same scope.
  const [attempt, setAttempt] = useState(0);

  // Aborts the in-flight request whenever the scope changes again before it
  // resolves — without this, rapid country hovering could fire many quick
  // requests whose responses race each other, and whichever happened to
  // resolve LAST (not necessarily the one for the currently-hovered/
  // selected country) would win and overwrite `taxa` with stale, wrongly-
  // scoped numbers — visibly "stuck" even after the hover preview and its
  // pill had already cleared back to no selection.
  useEffect(() => {
    const controller = new AbortController();
    async function fetchTaxa() {
      setLoading(true);
      // An error belongs to the request that failed: left set, one failed
      // scope kept the error box up in place of the table for good, through
      // every later scope that loaded.
      setError(null);
      try {
        const res = await fetch(`/api/redlist/taxa-summary${scopeQs ? `?${scopeQs}` : ""}`, { signal: controller.signal });
        if (!res.ok) throw new Error("Failed to load taxa");
        const data = await res.json();
        setTaxa(data.taxa);
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Failed to load taxa");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    fetchTaxa();
    return () => controller.abort();
  }, [scopeKey, scopeQs, attempt]);

  // The "all" row apart from the per-taxon rows, each read from the described source in force.
  const allTaxon = useMemo(() => {
    const raw = taxa.find((t) => t.id === "all");
    return raw ? applyDescribedSource(describedSource, raw, raw.id) : undefined;
  }, [taxa, describedSource]);
  const perTaxa = useMemo(
    () => taxa.filter((t) => t.id !== "all").map((t) => applyDescribedSource(describedSource, t, t.id)),
    [taxa, describedSource]);

  return {
    /** Every row as fetched, the "all" row among them, GBIF figures in the record mode in force. */
    taxa,
    allTaxon,
    perTaxa,
    /** A request is out. With rows already in (another scope's), they stay until it answers. */
    loading,
    error,
    /** After a failure: ask again. */
    retry: () => setAttempt((n) => n + 1),
  };
}
