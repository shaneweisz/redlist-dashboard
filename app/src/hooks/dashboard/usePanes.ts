"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { PANES_COLUMN_QUERY } from "@/lib/dashboard/panes";
import type { DashboardFiltersState } from "@/hooks/dashboard/useDashboardFilters";
import type { DashboardSpeciesState } from "@/hooks/dashboard/useDashboardSpecies";

/** What the panes layout keeps of its own: whether the charts are folded to
 *  a rail beside an open species, whether that species has the full width,
 *  and whether the species pane shows the table or the triage scatter. The panes' sizes follow from the first and
 *  the open species (lib/dashboard/panes.ts). */
export function usePanes(input: DashboardFiltersState & DashboardSpeciesState) {
  const { filterKey, panesActive, searchFilter, selectedSpeciesKey, setSelectedSpeciesKey } = input;
  // A filter changed under an open species (a chip removed, a selection on
  // the scatter): the question has moved from this species to the list, so
  // the species closes and the charts come back. Not for the name filter,
  // which is typed in the list beside the species, and not when the species
  // arrived with the filters (a search result, Back).
  const seen = useRef({ filterKey, searchFilter, species: selectedSpeciesKey });
  useEffect(() => {
    const prev = seen.current;
    seen.current = { filterKey, searchFilter, species: selectedSpeciesKey };
    if (!panesActive || selectedSpeciesKey == null || prev.species !== selectedSpeciesKey) return;
    if (prev.filterKey !== filterKey && prev.searchFilter === searchFilter) setSelectedSpeciesKey(null);
  }, [panesActive, filterKey, searchFilter, selectedSpeciesKey, setSelectedSpeciesKey]);
  // Beside an open species the charts are a column where the window has the
  // room for three panes, and can be folded to a rail there by their own
  // buttons (kept while species open and close); in a narrower window they
  // are always the rail.
  const chartsFoldable = useSyncExternalStore(
    (cb) => { const mq = window.matchMedia(PANES_COLUMN_QUERY); mq.addEventListener("change", cb); return () => mq.removeEventListener("change", cb); },
    () => window.matchMedia(PANES_COLUMN_QUERY).matches,
    () => true,
  );
  const [foldWanted, setChartsFolded] = useState(false);
  const chartsFolded = !chartsFoldable || foldWanted;
  /** The open species has the full width, the charts and the list both
   *  rails: for that species and the ones stepped to from it, until it is
   *  closed (the list comes back with nothing open beside it). */
  const [wideFor, setWideFor] = useState(false);
  if (wideFor && selectedSpeciesKey == null) setWideFor(false);
  const speciesWide = wideFor && selectedSpeciesKey != null;
  /** What the species pane shows: two views of one list. */
  const [speciesView, setSpeciesView] = useState<"table" | "triage">("table");
  // The triage is drawn in the species pane whenever it is the view chosen.
  const panesTriageVisible = panesActive && speciesView === "triage";
  return { chartsFoldable, chartsFolded, setChartsFolded, speciesWide, setSpeciesWide: setWideFor, speciesView, setSpeciesView, panesTriageVisible };
}

export type PanesHookState = ReturnType<typeof usePanes>;
