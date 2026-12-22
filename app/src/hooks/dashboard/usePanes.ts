"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { takeSearchArrival } from "@/components/SpeciesSearchBar";
import { PANES_COLUMN_QUERY, PANES_WIDE_LIST_QUERY } from "@/lib/dashboard/panes";
import type { DashboardFiltersState } from "@/hooks/dashboard/useDashboardFilters";
import type { DashboardSpeciesState } from "@/hooks/dashboard/useDashboardSpecies";

/** What the panes layout keeps of its own: whether the charts are folded to
 *  a rail beside an open species, whether the list is too (both: the species
 *  at full width), and whether the species pane shows the table or the
 *  triage scatter. The panes' sizes follow from the first and
 *  the open species (lib/dashboard/panes.ts). */
export function usePanes(input: DashboardFiltersState & DashboardSpeciesState) {
  const { filterKey, panesActive, panesSingle, searchFilter, selectedSpeciesKey, setSelectedSpeciesKey, urlSpecies } = input;
  // A filter changed under an open species (a chip removed, a selection on
  // the scatter): the question has moved from this species to the list, so
  // the species closes and the charts come back. Not for the name filter,
  // which is typed in the list beside the species, and not when the species
  // arrived with the filters (a search result, Back): then the URL names
  // another species than the one open, which is a render behind it.
  // The filter wrote over the current history entry, and so does the close:
  // Back goes to before the species was opened, not to it under a filter
  // that may leave it out.
  const seen = useRef({ filterKey, searchFilter, species: selectedSpeciesKey });
  useEffect(() => {
    const prev = seen.current;
    seen.current = { filterKey, searchFilter, species: selectedSpeciesKey };
    if (!panesActive || selectedSpeciesKey == null || prev.species !== selectedSpeciesKey || urlSpecies !== selectedSpeciesKey) return;
    if (prev.filterKey !== filterKey && prev.searchFilter === searchFilter) setSelectedSpeciesKey(null, { replace: true });
  }, [panesActive, filterKey, searchFilter, selectedSpeciesKey, setSelectedSpeciesKey, urlSpecies]);
  // Beside an open species the charts are a column where the window has the
  // room for three panes, and can be folded to a rail there by their own
  // buttons (kept while species open and close); in a narrower window they
  // are always the rail.
  const chartsFoldable = useSyncExternalStore(
    (cb) => { const mq = window.matchMedia(PANES_COLUMN_QUERY); mq.addEventListener("change", cb); return () => mq.removeEventListener("change", cb); },
    () => window.matchMedia(PANES_COLUMN_QUERY).matches,
    () => true,
  );
  const [foldWanted, setFoldWanted] = useState(false);
  const chartsFolded = !chartsFoldable || foldWanted;
  /** The list folded to a rail beside the open species, by the list's own
   *  button: for that species and the ones stepped to from it, until it is
   *  closed (the list comes back with nothing open beside it). */
  const [listFoldWanted, setListFolded] = useState(false);
  /** Full width folded the charts (they were not a rail already). */
  const [foldedByWide, setFoldedByWide] = useState(false);
  // Closing the species ends both: the list comes back, and so do charts
  // that only full width had folded.
  if (selectedSpeciesKey == null && (listFoldWanted || foldedByWide)) {
    setListFolded(false);
    if (foldedByWide) { setFoldWanted(false); setFoldedByWide(false); }
  }
  const listFolded = listFoldWanted && selectedSpeciesKey != null && !panesSingle;
  /** Full width: the charts and the list both rails. Asking for it folds
   *  both; leaving it brings the list back, and the charts too if it was
   *  full width that folded them. */
  const speciesWide = listFolded && chartsFolded;
  /** The charts folded or brought back by their own buttons: a choice of
   *  the reader's, which leaving full width then leaves alone. */
  const setChartsFolded = (folded: boolean) => { setFoldedByWide(false); setFoldWanted(folded); };
  const setSpeciesWide = (wide: boolean) => {
    if (wide) {
      setFoldedByWide(!foldWanted);
      setFoldWanted(true);
      setListFolded(true);
    } else {
      setListFolded(false);
      if (foldedByWide) setFoldWanted(false);
      setFoldedByWide(false);
    }
  };
  // A species picked in the search opens at full width: it is what was asked
  // for, and the charts and list beside it are of a group that was not. The
  // rails still name the group, and closing the species comes back to it.
  // Before paint, so the panes are not seen to fold.
  useLayoutEffect(() => {
    if (selectedSpeciesKey == null || !takeSearchArrival(selectedSpeciesKey)) return;
    setSpeciesWide(true);
  }, [selectedSpeciesKey]); // eslint-disable-line react-hooks/exhaustive-deps
  /** The charts as one narrow column while no species is open, so the list
   *  can show its wide columns: the reader's choice, kept while species
   *  open and close (beside an open species the charts are a column anyway).
   *  Only where the wide list can show (a window with the room), so
   *  narrowing always means the wide list; a window that shrinks
   *  below it brings the charts back to the width. */
  const wideListRoom = useSyncExternalStore(
    (cb) => { const mq = window.matchMedia(PANES_WIDE_LIST_QUERY); mq.addEventListener("change", cb); return () => mq.removeEventListener("change", cb); },
    () => window.matchMedia(PANES_WIDE_LIST_QUERY).matches,
    () => true,
  );
  const canNarrowCharts = wideListRoom && !panesSingle;
  const [narrowWanted, setChartsNarrow] = useState(false);
  const chartsNarrow = narrowWanted && canNarrowCharts;
  const listWide = chartsNarrow && selectedSpeciesKey == null;
  /** In a window with room for one pane: the charts or the list. A species
   *  is opened from the list, so closing it comes back to the list. */
  const [singleWanted, setSinglePane] = useState<"charts" | "species">("species");
  if (panesSingle && selectedSpeciesKey != null && singleWanted !== "species") setSinglePane("species");
  const singlePane = panesSingle ? singleWanted : null;
  /** What the species pane shows: three views of one list. In the URL
   *  (display=scatter, display=tree), so a link can open on either. */
  const speciesView: SpeciesView = input.filters.speciesView === "scatter" ? "triage" : input.filters.speciesView === "tree" ? "tree" : "table";
  const { setFilter } = input;
  const setSpeciesView = useCallback(
    (view: SpeciesView) => setFilter("speciesView", view === "triage" ? "scatter" : view),
    [setFilter]);
  // The triage is drawn in the species pane whenever it is the view chosen.
  const panesTriageVisible = panesActive && speciesView === "triage";
  return { singlePane, setSinglePane, canNarrowCharts, chartsNarrow, setChartsNarrow, listWide, chartsFoldable, chartsFolded, setChartsFolded, listFolded, setListFolded, speciesWide, setSpeciesWide, speciesView, setSpeciesView, panesTriageVisible };
}

/** The species pane's views: the table, the tree by taxon, the triage's scatter. */
export type SpeciesView = "table" | "tree" | "triage";

export type PanesHookState = ReturnType<typeof usePanes>;
