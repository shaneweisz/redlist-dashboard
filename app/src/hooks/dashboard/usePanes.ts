"use client";

import { useEffect, useRef, useState } from "react";
import type { DashboardFiltersState } from "@/hooks/dashboard/useDashboardFilters";
import type { DashboardSpeciesState } from "@/hooks/dashboard/useDashboardSpecies";

/** What the panes layout keeps of its own: whether the species pane shows
 *  the table or the triage scatter. The panes' sizes follow from the open
 *  species alone (lib/dashboard/panes.ts). */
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
  /** What the species pane shows: two views of one list. */
  const [speciesView, setSpeciesView] = useState<"table" | "triage">("table");
  // The triage is drawn in the species pane whenever it is the view chosen.
  const panesTriageVisible = panesActive && speciesView === "triage";
  return { speciesView, setSpeciesView, panesTriageVisible };
}

export type PanesHookState = ReturnType<typeof usePanes>;
