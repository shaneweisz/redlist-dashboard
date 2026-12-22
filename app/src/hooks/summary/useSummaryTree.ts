import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { GbifRecordMode } from "@/lib/gbif-records";
import { ancestorsToOpen, summaryPending } from "@/lib/summary/breadcrumb";
import { withNeCount } from "@/lib/summary/rows";
import type { PendingState, SubGroupSummary } from "@/lib/summary/types";
import { getAncestors } from "@/lib/taxonomy-utils";
import { treeChildrenFromFiles } from "@/lib/tree-children/loader";
import type { SummaryScopeState } from "./useSummaryScope";

/**
 * The tree under the taxa rows: which rows are open, and each node's children
 * (its "bucket"), fetched the first time something needs them. The two are one
 * concern: opening a row fetches its bucket, and a selection opens and fetches
 * the path down to it.
 */
export function useSummaryTree({ scope, gbifRecordMode, selectedTaxa, selectedSubgroups, fullTable }: {
  scope: SummaryScopeState;
  gbifRecordMode: GbifRecordMode;
  selectedTaxa: Set<string>;
  selectedSubgroups: Set<string>;
  fullTable: boolean;
}) {
  const { scopeKey, scopeQs, countryPart, assessmentScope, realmScope, realmOnly, isCurrentScope } = scope;
  // Which rows are open to show their children (e.g., "reptiles", "fishes")
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  // Fetched children keyed by node id
  const [rawSubgroupData, setSubgroupData] = useState<Record<string, SubGroupSummary[]>>({});
  const subgroupData = useMemo(
    () => Object.fromEntries(Object.entries(rawSubgroupData).map(([k, subs]) => [k, withNeCount(subs, gbifRecordMode)])),
    [rawSubgroupData, gbifRecordMode]);
  const [loadingSubgroups, setLoadingSubgroups] = useState<Set<string>>(new Set());
  // Nodes whose children request failed: their rows show a dash, not a spinner
  // that never stops (see isSummaryPending). Cleared when the node is asked again.
  const [failedSubgroups, setFailedSubgroups] = useState<Set<string>>(new Set());
  // What ensureSubgroupData reads, to avoid stale closures. Assigned during
  // render, so two calls for one node between renders both go out: the
  // selection effects below each ask for the same ancestor in one commit, and
  // neither sees the other's request.
  const subgroupDataRef = useRef(rawSubgroupData);
  subgroupDataRef.current = rawSubgroupData;
  const loadingSubgroupsRef = useRef(loadingSubgroups);
  loadingSubgroupsRef.current = loadingSubgroups;

  // Fetch a node's children if not already loaded/loading — apart from
  // toggleExpand, so the selection effects below can fetch an ancestor's
  // bucket WITHOUT also opening its row (the path to a selected sub-group
  // draws the ancestors itself, each as one row).
  const ensureSubgroupData = useCallback(async (taxonId: string) => {
    if (subgroupDataRef.current[taxonId] || loadingSubgroupsRef.current.has(taxonId)) return;
    setLoadingSubgroups((prev) => new Set(prev).add(taxonId));
    setFailedSubgroups((prev) => {
      if (!prev.has(taxonId)) return prev;
      const next = new Set(prev);
      next.delete(taxonId);
      return next;
    });
    const requestScopeKey = scopeKey;
    const failed = () => {
      // A stale scope's failure says nothing about the scope now on screen.
      if (isCurrentScope(requestScopeKey)) setFailedSubgroups((prev) => new Set(prev).add(taxonId));
    };
    try {
      // Unscoped live-drilldown expands come from the pre-built tree files (one
      // download per root, shared by every expand under it — lib/tree-children); the
      // route answers other scoped expands and anything the files can't.
      // Under one realm alone, that realm's files (tree/<root>.<realm>.json.br).
      if (!scopeQs || realmOnly) {
        const prebuilt = await treeChildrenFromFiles(taxonId, realmOnly);
        if (prebuilt) {
          if (isCurrentScope(requestScopeKey)) setSubgroupData((prev) => ({ ...prev, [taxonId]: prebuilt as SubGroupSummary[] }));
          return;
        }
      }
      const res = await fetch(`/api/redlist/taxa-subgroups?nodeId=${encodeURIComponent(taxonId)}${scopeQs ? `&${scopeQs}` : ""}`);
      // Bail if the scope changed while this was in flight — a scope change
      // already clears every bucket (the effect below), and applying this
      // now-stale response would silently re-add wrongly-scoped numbers for
      // taxonId right after that clear.
      if (!res.ok) {
        failed();
      } else if (isCurrentScope(requestScopeKey)) {
        const data = await res.json();
        setSubgroupData((prev) => ({ ...prev, [taxonId]: data.subgroups }));
      }
    } catch {
      // A network failure, or a body that isn't JSON: the same to the reader as
      // a failed response, and callers fire this without awaiting it, so a
      // throw here was an unhandled rejection.
      failed();
    } finally {
      // Only this scope's own request ends the node's loading state: the
      // scope change below has already cleared it for an older one, and the
      // node may be loading again for the new scope.
      if (isCurrentScope(requestScopeKey)) {
        setLoadingSubgroups((prev) => {
          const next = new Set(prev);
          next.delete(taxonId);
          return next;
        });
      }
    }
    // realmOnly is read; the three it is derived from stay listed so this
    // callback changes exactly when it always has (the effects below run on it).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey, scopeQs, countryPart, assessmentScope, realmScope, realmOnly, isCurrentScope]);

  /** Whether a row's own counts are in, on their way, or failed (lib/summary/breadcrumb.ts's summaryPending). */
  const isSummaryPending = useCallback(
    (id: string): PendingState => summaryPending(id, subgroupData, failedSubgroups),
    [subgroupData, failedSubgroups]);

  /** Open or close a row, fetching its children the first time. */
  const toggleExpand = useCallback(async (taxonId: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(taxonId)) {
        next.delete(taxonId);
      } else {
        next.add(taxonId);
      }
      return next;
    });
    await ensureSubgroupData(taxonId);
  }, [ensureSubgroupData]);

  /** Close every row: a new selection shows its own row folded first. */
  const collapseAll = useCallback(() => setExpanded(new Set()), []);

  /**
   * Close everything open BELOW a node (going up to an ancestor: a branch
   * drilled into earlier shouldn't show pre-opened on coming back to it),
   * leaving its own state, its ancestors, and unrelated branches untouched.
   */
  const collapseBelow = useCallback((nodeId: string) => {
    setExpanded((prev) => {
      const next = new Set([...prev].filter((id) => id === nodeId || !getAncestors(id).includes(nodeId)));
      return next.size === prev.size ? prev : next;
    });
  }, []);

  // The buckets are a fetch-once cache keyed only by node, not by scope —
  // without this, another scope would keep showing the last one's numbers
  // under an open row instead of fetching its own.
  const prevScopeKeyRef = useRef(scopeKey);
  useEffect(() => {
    if (prevScopeKeyRef.current === scopeKey) return;
    prevScopeKeyRef.current = scopeKey;
    setSubgroupData({});
    setFailedSubgroups(new Set());
    // Requests still out are the last scope's: their nodes are not loading in
    // this one, so they can be asked again (a node left marked as loading was
    // never asked again, and a selected row under it kept its spinner).
    setLoadingSubgroups(new Set());
  }, [scopeKey, scopeQs]);

  // Collapse all when returning to landing page (no taxa selected)
  useEffect(() => {
    if (selectedTaxa.size === 0 && selectedSubgroups.size === 0) {
      setExpanded(new Set());
    }
  }, [selectedTaxa, selectedSubgroups]);

  // Open the ancestor chain when sub-groups are selected (e.g. from the URL),
  // and fetch what the path's rows read (see ancestorsToOpen).
  useEffect(() => {
    if (selectedSubgroups.size === 0) return;
    const { expand, fetchRoots } = ancestorsToOpen(selectedSubgroups, selectedTaxa, expanded, fullTable);
    for (const id of fetchRoots) void ensureSubgroupData(id);
    // Added, never toggled: run twice (StrictMode mounts effects twice in
    // dev) a toggle opened a row and closed it again.
    if (expand.size > 0) {
      setExpanded((prev) => new Set([...prev, ...expand]));
      for (const id of expand) void ensureSubgroupData(id);
    }
    // Deps intentionally limited to selectedSubgroups only:
    // - ensureSubgroupData: changes only with the scope, and a scope change
    //   already clears every bucket, so refetching here isn't needed then
    // - selectedTaxa: would cause re-runs when taxa selection changes, but this
    //   effect only needs to react to sub-group selection changes
    // - expanded: including it would loop, since this effect changes it
  }, [selectedSubgroups]); // eslint-disable-line react-hooks/exhaustive-deps

  // A selected sub-group's row lives in its parent's bucket. Another scope
  // clears every bucket; the effect above runs only on a new selection,
  // so the selection's own row was never fetched again and its counts never
  // came. Fetch any bucket on its path that is missing (a failure is left
  // failed: it changes no bucket, so this does not run again).
  //
  // The deps are exact, and must stay so: the buckets as fetched (the
  // record-mode copy would retry a failed bucket on a mode switch), and
  // nothing that is new every render (which would retry it in a loop).
  useEffect(() => {
    if (selectedSubgroups.size !== 1) return;
    const sgId = [...selectedSubgroups][0];
    for (const ancestorId of getAncestors(sgId)) {
      if (!(ancestorId in rawSubgroupData)) void ensureSubgroupData(ancestorId);
      if (selectedTaxa.has(ancestorId)) break;
    }
  }, [rawSubgroupData, selectedSubgroups, selectedTaxa, ensureSubgroupData]);

  return {
    expanded,
    /** Each fetched node's children, GBIF figures in the record mode in force. */
    subgroupData,
    /** Nodes whose children are being fetched: their rows show a spinner by the name. */
    loadingSubgroups,
    isSummaryPending,
    toggleExpand,
    collapseAll,
    collapseBelow,
  };
}

export type SummaryTreeState = ReturnType<typeof useSummaryTree>;
