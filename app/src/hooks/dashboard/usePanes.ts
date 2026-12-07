"use client";

import { useEffect, useReducer, useState } from "react";
import { closesSpecies, initialPanes, panesReducer, type PanesEvent } from "@/lib/dashboard/panes";
import type { DashboardFiltersState } from "@/hooks/dashboard/useDashboardFilters";
import type { DashboardSpeciesState } from "@/hooks/dashboard/useDashboardSpecies";

/** The three-pane layout's focus (lib/dashboard/panes.ts), tied to the open
 *  species: opening one makes its pane the large one, and giving the room to
 *  another pane closes it. */
export function usePanes(input: DashboardFiltersState & DashboardSpeciesState) {
  const { panesActive, selectedSpeciesKey, setSelectedSpeciesKey } = input;
  const speciesOpen = selectedSpeciesKey != null;
  const [panes, dispatch] = useReducer(panesReducer, speciesOpen, initialPanes);
  // The species opens and closes from many places (a row, a dot, the URL, Back).
  useEffect(() => { dispatch({ type: speciesOpen ? "species-opened" : "species-closed" }); }, [speciesOpen]);
  const sendPanes = (event: PanesEvent) => {
    if (closesSpecies(panes, event)) setSelectedSpeciesKey(null);
    dispatch(event);
  };
  /** What the large species pane shows. */
  const [speciesView, setSpeciesView] = useState<"table" | "triage">("table");
  // The triage is drawn in the species pane while that pane has the room
  // (pinned or peeked): only then is a hover elsewhere worth previewing on it.
  const panesTriageVisible = panesActive && speciesView === "triage" && (panes.large === "species" || panes.peek === "species");
  return { panes, sendPanes, speciesView, setSpeciesView, panesTriageVisible };
}

export type PanesHookState = ReturnType<typeof usePanes>;
