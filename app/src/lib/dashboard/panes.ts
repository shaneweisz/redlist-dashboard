/**
 * The pane layout's sizes. Left to right: the charts, the species list, one
 * species while one is open, and the triage.
 *
 * One of the first three has the room. The charts are a narrow column unless
 * expanded; the species list has the room until a species is open or another
 * pane is expanded. An open species always has the room: expanding anything
 * closes it, and opening one collapses the charts.
 *
 * The triage is a tool beside them: a rail, an open panel taking its width
 * from whichever pane has the room, or expanded to have the room itself.
 */

export type PaneId = "charts" | "species" | "one" | "triage";
export type PaneSize = "large" | "narrow" | "rail" | "absent";
/** The triage pane's own state; absent where the view has no triage. */
export type TriagePane = "rail" | "open" | "expanded";

/** Narrowest window the panes are offered in; below it the classic page shows. */
export const PANES_MIN_WIDTH = 1100;
export const PANES_QUERY = `(min-width: ${PANES_MIN_WIDTH}px)`;
/** From this width the open triage fits beside an open species, and starts open. */
export const PANES_ROOMY_WIDTH = 1700;
export const PANES_ROOMY_QUERY = `(min-width: ${PANES_ROOMY_WIDTH}px)`;

export function paneSizes(speciesOpen: boolean, chartsExpanded = false, triage: TriagePane | "absent" = "absent"): Record<PaneId, PaneSize> {
  const tool: PaneSize = triage === "absent" ? "absent" : triage === "rail" ? "rail" : "narrow";
  if (speciesOpen) return { charts: "narrow", species: "narrow", one: "large", triage: tool };
  if (triage === "expanded") return { charts: "narrow", species: "narrow", one: "absent", triage: "large" };
  if (chartsExpanded) return { charts: "large", species: "narrow", one: "absent", triage: tool };
  return { charts: "narrow", species: "large", one: "absent", triage: tool };
}

/** The triage pane's state once a species opens: it cannot stay expanded, and
 *  stays open only where there is room for both. */
export function triageBesideSpecies(triage: TriagePane, roomy: boolean): TriagePane {
  return triage === "rail" || !roomy ? "rail" : "open";
}

/** Whether moving the triage pane to `next` takes the room an open species needs. */
export function triageClosesSpecies(next: TriagePane, roomy: boolean): boolean {
  return next === "expanded" || (next === "open" && !roomy);
}
