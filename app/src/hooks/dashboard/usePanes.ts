"use client";

import { useEffect, useRef, useState } from "react";
import type { DashboardFiltersState } from "@/hooks/dashboard/useDashboardFilters";
import type { DashboardSpeciesState } from "@/hooks/dashboard/useDashboardSpecies";

/** What the panes layout keeps of its own: whether the charts are compressed
 *  to a column, and whether the species pane shows the table or the triage
 *  scatter. The panes' sizes follow from the first and the open species
 *  (lib/dashboard/panes.ts). */
export function usePanes(input: DashboardFiltersState & DashboardSpeciesState) {
  const { filterKey, panesActive, searchFilter, selectedSpeciesKey, setSelectedSpeciesKey } = input;
  // A filter changed under an open species (a chip removed, the name filter
  // typed in): the question has moved from this species to the list, so the
  // species closes and the list shows. Not when the species arrived with the
  // filters (a search result, Back).
  const seen = useRef({ filterKey, searchFilter, species: selectedSpeciesKey });
  useEffect(() => {
    const prev = seen.current;
    seen.current = { filterKey, searchFilter, species: selectedSpeciesKey };
    if (!panesActive || selectedSpeciesKey == null || prev.species !== selectedSpeciesKey) return;
    if (prev.filterKey !== filterKey || prev.searchFilter !== searchFilter) setSelectedSpeciesKey(null);
  }, [panesActive, filterKey, searchFilter, selectedSpeciesKey, setSelectedSpeciesKey]);
  /** The charts as one narrow column, the species with the rest: by its own
   *  button only, and kept while species open and close. */
  const [chartsColumn, setChartsColumn] = useState(false);
  /** What the species pane shows while no species is open. */
  const [speciesView, setSpeciesView] = useState<"table" | "triage">("table");
  // The triage is drawn in the species pane while no species is open: only
  // then is a hover on a chart worth previewing on it.
  const panesTriageVisible = panesActive && speciesView === "triage" && selectedSpeciesKey == null;
  return { chartsColumn, setChartsColumn, speciesView, setSpeciesView, panesTriageVisible };
}

export type PanesHookState = ReturnType<typeof usePanes>;
