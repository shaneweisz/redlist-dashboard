"use client";

import { useEffect, useRef, useState } from "react";
import type { DashboardFiltersState } from "@/hooks/dashboard/useDashboardFilters";
import type { DashboardSpeciesState } from "@/hooks/dashboard/useDashboardSpecies";

/** What the three-pane layout keeps of its own: whether the charts are
 *  expanded, and whether the species pane shows the table or the triage. The
 *  panes' sizes follow from these and the open species (lib/dashboard/panes.ts). */
export function usePanes(input: DashboardFiltersState & DashboardSpeciesState) {
  const { filterKey, panesActive, searchFilter, selectedSpeciesKey, setSelectedSpeciesKey } = input;
  const speciesOpen = selectedSpeciesKey != null;
  // A taxon opens on its charts; a link straight to a species opens on it.
  const [chartsWanted, setChartsWanted] = useState(!speciesOpen);
  // A species opens from many places (a row, a dot, the URL, Back), and takes
  // the room whichever: the charts are then collapsed for good, not waiting
  // to spring back when it closes.
  useEffect(() => { if (speciesOpen) setChartsWanted(false); }, [speciesOpen]);
  const chartsExpanded = chartsWanted && !speciesOpen;
  /** Expanding the charts takes the room from an open species, which closes. */
  const setChartsExpanded = (expanded: boolean) => {
    if (expanded && speciesOpen) setSelectedSpeciesKey(null);
    if (expanded) setChartsRail(false);
    setChartsWanted(expanded);
  };
  /** The charts folded to a rail at the left: only ever by its own buttons,
   *  so it stays as it is while species open and close. */
  const [chartsRailWanted, setChartsRail] = useState(false);
  const chartsRail = chartsRailWanted && !chartsExpanded;
  /** Gives the species list the room: the charts collapse, an open species closes. */
  const expandSpecies = () => {
    if (speciesOpen) setSelectedSpeciesKey(null);
    setChartsWanted(false);
  };
  // A filter changed under an open species (a bar clicked in the charts
  // column, a chip removed): the question has moved from this species to the
  // list, so the species closes and the list takes the room. Not for the name
  // filter, which is typed in the list beside the species, and not when the
  // species arrived with the filters (a search result, Back).
  const seen = useRef({ filterKey, searchFilter, species: selectedSpeciesKey });
  useEffect(() => {
    const prev = seen.current;
    seen.current = { filterKey, searchFilter, species: selectedSpeciesKey };
    if (!panesActive || selectedSpeciesKey == null || prev.species !== selectedSpeciesKey) return;
    if (prev.filterKey !== filterKey && prev.searchFilter === searchFilter) setSelectedSpeciesKey(null);
  }, [panesActive, filterKey, searchFilter, selectedSpeciesKey, setSelectedSpeciesKey]);
  /** What the large species pane shows. */
  const [speciesView, setSpeciesView] = useState<"table" | "triage">("table");
  // The triage is drawn in the species pane while that pane has the room:
  // only then is a hover elsewhere worth previewing on it.
  const panesTriageVisible = panesActive && speciesView === "triage" && !speciesOpen && !chartsExpanded;
  return { chartsExpanded, setChartsExpanded, chartsRail, setChartsRail, expandSpecies, speciesView, setSpeciesView, panesTriageVisible };
}

export type PanesHookState = ReturnType<typeof usePanes>;
