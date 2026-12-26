import { useEffect, useMemo, useState } from "react";
import { fetchJsonOnce } from "@/lib/fetch-once";
import type { GbifRecordMode } from "@/lib/gbif-records";
import { withGbifMode, withNeCount } from "@/lib/summary/rows";
import { countRows, filterSections, sscGroupsUrl, sscSectionsFrom, type SscGroupsResponse } from "@/lib/summary/ssc";
import type { FlatSection } from "@/lib/summary/types";
import { useFetchOnce } from "./useFetchOnce";
import type { SummaryScopeState } from "./useSummaryScope";

const loadTable1a = (scopeQs: string): Promise<FlatSection[]> =>
  fetch(`/api/redlist/taxa-summary?table1a=true${scopeQs ? `&${scopeQs}` : ""}`)
    .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`Table 1a failed (${res.status})`))))
    .then((data) => data.sections);

// One request for all the sections (the route's batch form) — it used to be one
// per section, which Sentry flagged as an N+1.
const loadSscGroups = (scopeQs: string): Promise<FlatSection[]> =>
  fetchJsonOnce<SscGroupsResponse>(sscGroupsUrl(scopeQs), "SSC groups").then(sscSectionsFrom);

/**
 * The two flat forms of the table, Table 1a and the Specialist Groups:
 * sections of rows rather than the tree. Which one is on screen comes from the
 * URL's layout, so a page load or browser back/forward that lands on either
 * restores it; the data here is just a fetch-once cache.
 */
export function useFlatSections({ table1aMode, sscMode, scope, gbifRecordMode, selectedSubgroups }: {
  table1aMode: boolean;
  sscMode: boolean;
  scope: SummaryScopeState;
  gbifRecordMode: GbifRecordMode;
  selectedSubgroups: ReadonlySet<string>;
}) {
  const table1a = useFetchOnce(table1aMode, scope, loadTable1a);
  const table1aData = useMemo(
    () => table1a.data?.map((sec) => ({ ...sec, rows: withGbifMode(sec.rows, gbifRecordMode) })) ?? null,
    [table1a.data, gbifRecordMode]);
  // The same flat-table layout as Table 1a, sourced from the precomputed SSC
  // wrapper nodes' children (lib/summary/ssc.ts's SSC_SECTIONS).
  const ssc = useFetchOnce(sscMode, scope, loadSscGroups);
  const sscData = useMemo(
    () => ssc.data?.map((sec) => ({ ...sec, rows: withNeCount(sec.rows, gbifRecordMode) })) ?? null,
    [ssc.data, gbifRecordMode]);

  // Whichever of the two is on screen.
  const active = table1aMode ? table1a : ssc;
  const allSections = table1aMode ? table1aData : sscData;

  // SSC groups' picker only: a free-text filter over the ~100 specialist group rows.
  // Table 1a's handful of rows fit on one screen and need no filter, so the box
  // isn't offered there — and the query is cleared on leaving SSC mode so coming
  // back doesn't land on a mysteriously short table.
  const [groupFilter, setGroupFilter] = useState("");
  // The breadcrumb's picker of groups: each taxon's section is one row, its groups
  // shown under it once its chevron (or the row) is clicked, as the home table's
  // sub-groups are. The page itself shows every section open (FlatSections).
  // Keyed by section title.
  const [openSections, setOpenSections] = useState<Set<string>>(new Set());
  // The section of the group being shown starts open, and opens when another is picked.
  const currentSection = (sscMode && allSections?.find((s) => s.rows.some((r) => selectedSubgroups.has(r.group)))?.title) || null;
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  if (currentSection !== openedFor) {
    setOpenedFor(currentSection);
    if (currentSection) setOpenSections((prev) => new Set(prev).add(currentSection));
  }
  useEffect(() => { if (!sscMode) setGroupFilter(""); }, [sscMode]);

  // Filtering here, before the render, means the section subtotals recompute
  // over exactly the rows on screen instead of silently continuing to
  // describe the unfiltered set.
  const sections = useMemo(
    () => (!sscMode || !allSections ? allSections : filterSections(allSections, groupFilter)),
    [allSections, groupFilter, sscMode]);
  const groupFilterActive = sscMode && groupFilter.trim().length > 0;

  return {
    /** The sections on screen: null until they are in. */
    sections,
    loading: active.loading,
    failed: active.failed,
    /** After a failure: ask again. */
    retry: active.retry,
    groupFilter,
    groupFilterActive,
    filterGroups: (query: string) => setGroupFilter(query),
    shownGroupCount: countRows(sections),
    totalGroupCount: countRows(allSections),
    /** A section's groups show: it was opened, or a filter is on (every match shows). */
    isSectionOpen: (title: string) => groupFilterActive || openSections.has(title),
    toggleSection: (title: string) => setOpenSections((prev) => {
      const next = new Set(prev);
      if (next.has(title)) next.delete(title); else next.add(title);
      return next;
    }),
  };
}

export type FlatSectionsState = ReturnType<typeof useFlatSections>;
