"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { PANES_ROOMY_QUERY, triageBesideSpecies, triageClosesSpecies, type TriagePane } from "@/lib/dashboard/panes";
import type { DashboardFiltersState } from "@/hooks/dashboard/useDashboardFilters";
import type { DashboardSpeciesState } from "@/hooks/dashboard/useDashboardSpecies";

const roomyNow = () => window.matchMedia(PANES_ROOMY_QUERY).matches;

/** What the pane layout keeps of its own: whether the charts are expanded and
 *  how the triage pane is shown. The panes' sizes follow from these and the
 *  open species (lib/dashboard/panes.ts). */
export function usePanes(input: DashboardFiltersState & DashboardSpeciesState) {
  const { filterKey, panesActive, searchFilter, selectedSpeciesKey, setSelectedSpeciesKey } = input;
  const speciesOpen = selectedSpeciesKey != null;
  const roomy = useSyncExternalStore(
    (cb) => { const mq = window.matchMedia(PANES_ROOMY_QUERY); mq.addEventListener("change", cb); return () => mq.removeEventListener("change", cb); },
    roomyNow,
    () => false,
  );
  // A taxon opens on its charts; a link straight to a species opens on it.
  const [chartsWanted, setChartsWanted] = useState(!speciesOpen);
  // The triage starts open where the window has room for it beside the rest.
  const [triageWanted, setTriageWanted] = useState<TriagePane>(() => (typeof window !== "undefined" && roomyNow() ? "open" : "rail"));
  // A species opens from many places (a row, a dot, the URL, Back), and takes
  // the room whichever: the charts are then collapsed for good, not waiting
  // to spring back when it closes, and the triage makes way where it must.
  useEffect(() => {
    if (!speciesOpen) return;
    setChartsWanted(false);
    setTriageWanted((t) => triageBesideSpecies(t, roomyNow()));
  }, [speciesOpen]);
  const triagePane: TriagePane = speciesOpen ? triageBesideSpecies(triageWanted, roomy) : triageWanted;
  const chartsExpanded = chartsWanted && !speciesOpen && triagePane !== "expanded";
  /** Expanding the charts takes the room from an open species, which closes,
   *  and from an expanded triage, which goes back to its panel. */
  const setChartsExpanded = (expanded: boolean) => {
    if (expanded && speciesOpen) setSelectedSpeciesKey(null);
    if (expanded) setTriageWanted((t) => (t === "expanded" ? "open" : t));
    setChartsWanted(expanded);
  };
  /** Gives the species list the room: the charts collapse, an open species
   *  closes, an expanded triage goes back to its panel. */
  const expandSpecies = () => {
    if (speciesOpen) setSelectedSpeciesKey(null);
    setChartsWanted(false);
    setTriageWanted((t) => (t === "expanded" ? "open" : t));
  };
  /** Rail, open panel or expanded. Opening it without room for a species
   *  beside it, or expanding it, closes an open species. */
  const setTriagePane = (next: TriagePane) => {
    if (speciesOpen && triageClosesSpecies(next, roomy)) setSelectedSpeciesKey(null);
    setTriageWanted(next);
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
  // The triage is drawn while its pane is more than a rail: only then is a
  // hover elsewhere worth previewing on it.
  const panesTriageVisible = panesActive && triagePane !== "rail";
  return { chartsExpanded, setChartsExpanded, expandSpecies, triagePane, setTriagePane, panesTriageVisible };
}

export type PanesHookState = ReturnType<typeof usePanes>;
