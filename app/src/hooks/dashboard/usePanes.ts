"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { PANES_COLUMN_QUERY } from "@/lib/dashboard/panes";
import type { DashboardFiltersState } from "@/hooks/dashboard/useDashboardFilters";
import type { DashboardSpeciesState } from "@/hooks/dashboard/useDashboardSpecies";

/** What the panes layout keeps of its own: whether the species pane is
 *  shown (it stays once a species has been opened), whether the charts are folded to
 *  a rail beside an open species, whether the list is too (both: the species
 *  at full width), and whether the species pane shows the table or the
 *  triage scatter. The panes' sizes follow from the first and
 *  the open species (lib/dashboard/panes.ts). */
export function usePanes(input: DashboardFiltersState & DashboardSpeciesState) {
  const { filterKey, panesActive, searchFilter, selectedSpeciesKey, setSelectedSpeciesKey, urlSpecies } = input;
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
  // Once a species has been opened its pane stays, empty, when the species
  // is closed: the charts and the list keep their places, and going back to
  // the wide charts is asked for (closeDetail), not a side effect of closing.
  const [paneKept, setPaneKept] = useState(selectedSpeciesKey != null);
  const [seenKey, setSeenKey] = useState(selectedSpeciesKey);
  if (seenKey !== selectedSpeciesKey) {
    setSeenKey(selectedSpeciesKey);
    if (selectedSpeciesKey != null) setPaneKept(true);
  }
  if (!panesActive && paneKept && selectedSpeciesKey == null) setPaneKept(false);
  const detailShown = panesActive && (selectedSpeciesKey != null || paneKept);
  const closeDetail = () => { setPaneKept(false); setSelectedSpeciesKey(null); };
  // Beside the species pane the charts are a column where the window has the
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
  if (listFoldWanted && selectedSpeciesKey == null) setListFolded(false);
  const listFolded = listFoldWanted && selectedSpeciesKey != null;
  /** Full width: the charts and the list both rails. Asking for it folds
   *  both; leaving it brings the list back, and the charts too if it was
   *  full width that folded them. */
  const speciesWide = listFolded && chartsFolded;
  const chartsFoldedByWide = useRef(false);
  /** The charts folded or brought back by their own buttons: a choice of
   *  the reader's, which leaving full width then leaves alone. */
  const setChartsFolded = (folded: boolean) => { chartsFoldedByWide.current = false; setFoldWanted(folded); };
  const setSpeciesWide = (wide: boolean) => {
    if (wide) {
      chartsFoldedByWide.current = !foldWanted;
      setFoldWanted(true);
      setListFolded(true);
    } else {
      setListFolded(false);
      if (chartsFoldedByWide.current) setFoldWanted(false);
      chartsFoldedByWide.current = false;
    }
  };
  /** What the species pane shows: two views of one list. */
  const [speciesView, setSpeciesView] = useState<"table" | "triage">("table");
  // The triage is drawn in the species pane whenever it is the view chosen.
  const panesTriageVisible = panesActive && speciesView === "triage";
  return { detailShown, closeDetail, chartsFoldable, chartsFolded, setChartsFolded, listFolded, setListFolded, speciesWide, setSpeciesWide, speciesView, setSpeciesView, panesTriageVisible };
}

export type PanesHookState = ReturnType<typeof usePanes>;
