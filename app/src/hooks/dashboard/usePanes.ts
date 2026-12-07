"use client";

import { useState } from "react";
import type { DashboardFiltersState } from "@/hooks/dashboard/useDashboardFilters";
import type { DashboardSpeciesState } from "@/hooks/dashboard/useDashboardSpecies";

/** What the three-pane layout keeps of its own: whether the species pane
 *  shows the table or the triage. The panes' sizes follow from the open
 *  species alone (lib/dashboard/panes.ts). */
export function usePanes(input: DashboardFiltersState & DashboardSpeciesState) {
  const { panesActive, selectedSpeciesKey } = input;
  /** What the large species pane shows. */
  const [speciesView, setSpeciesView] = useState<"table" | "triage">("table");
  // The triage is drawn in the species pane while that pane has the room:
  // only then is a hover elsewhere worth previewing on it.
  const panesTriageVisible = panesActive && speciesView === "triage" && selectedSpeciesKey == null;
  return { speciesView, setSpeciesView, panesTriageVisible };
}

export type PanesHookState = ReturnType<typeof usePanes>;
