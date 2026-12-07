/**
 * The three-pane layout's sizes. The charts are a narrow column at the left
 * unless they have been expanded. The species list has the rest of the room
 * until a species is open or the charts are expanded; then it narrows to a
 * column. An open species always has the room: expanding the charts closes
 * it, and opening one collapses the charts.
 */

export type PaneId = "charts" | "species" | "one";
export type PaneSize = "large" | "narrow" | "absent";

/** Narrowest window the panes are offered in; below it the classic page shows. */
export const PANES_MIN_WIDTH = 1100;
export const PANES_QUERY = `(min-width: ${PANES_MIN_WIDTH}px)`;

export function paneSizes(speciesOpen: boolean, chartsExpanded = false): Record<PaneId, PaneSize> {
  if (speciesOpen) return { charts: "narrow", species: "narrow", one: "large" };
  if (chartsExpanded) return { charts: "large", species: "narrow", one: "absent" };
  return { charts: "narrow", species: "large", one: "absent" };
}
