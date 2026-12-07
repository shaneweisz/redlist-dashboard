"use client";

import { useEffect, useState } from "react";
import type { DashboardFiltersState } from "@/hooks/dashboard/useDashboardFilters";
import type { DashboardSpeciesState } from "@/hooks/dashboard/useDashboardSpecies";

/** What the three-pane layout keeps of its own: whether the charts are
 *  expanded, and whether the species pane shows the table or the triage. The
 *  panes' sizes follow from these and the open species (lib/dashboard/panes.ts). */
export function usePanes(input: DashboardFiltersState & DashboardSpeciesState) {
  const { panesActive, selectedSpeciesKey, setSelectedSpeciesKey } = input;
  const speciesOpen = selectedSpeciesKey != null;
  const [chartsWanted, setChartsWanted] = useState(false);
  // A species opens from many places (a row, a dot, the URL, Back), and takes
  // the room whichever: the charts are then collapsed for good, not waiting
  // to spring back when it closes.
  useEffect(() => { if (speciesOpen) setChartsWanted(false); }, [speciesOpen]);
  const chartsExpanded = chartsWanted && !speciesOpen;
  /** Expanding the charts takes the room from an open species, which closes. */
  const setChartsExpanded = (expanded: boolean) => {
    if (expanded && speciesOpen) setSelectedSpeciesKey(null);
    setChartsWanted(expanded);
  };
  /** What the large species pane shows. */
  const [speciesView, setSpeciesView] = useState<"table" | "triage">("table");
  // The triage is drawn in the species pane while that pane has the room:
  // only then is a hover elsewhere worth previewing on it.
  const panesTriageVisible = panesActive && speciesView === "triage" && !speciesOpen && !chartsExpanded;
  return { chartsExpanded, setChartsExpanded, speciesView, setSpeciesView, panesTriageVisible };
}

export type PanesHookState = ReturnType<typeof usePanes>;
