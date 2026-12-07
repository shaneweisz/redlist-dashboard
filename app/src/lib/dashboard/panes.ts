/**
 * The panes layout's sizes: the charts and the species, one of them with
 * the room. The charts are a narrow column at the left unless they have been
 * expanded, or folded to a rail that only names them. The species pane has
 * the rest of the room unless the charts are expanded; then it is a column.
 * An open species is shown in the species pane (its row, its detail below),
 * so it needs that pane large: opening one collapses expanded charts.
 */

export type PaneId = "charts" | "species";
export type PaneSize = "large" | "narrow" | "rail" | "absent";

/** Narrowest window the panes are offered in; below it the classic page shows. */
export const PANES_MIN_WIDTH = 1100;
export const PANES_QUERY = `(min-width: ${PANES_MIN_WIDTH}px)`;

export function paneSizes(chartsExpanded = false, chartsRail = false): Record<PaneId, PaneSize> {
  if (chartsExpanded) return { charts: "large", species: "narrow" };
  return { charts: chartsRail ? "rail" : "narrow", species: "large" };
}
