/**
 * The panes layout's sizes: the charts and the species, side by side, each
 * with its share of the width (the layout says what share), unless the
 * charts have been compressed to a narrow column, which leaves the species
 * the rest. An open species is shown in the species pane (its row, its
 * detail below) and has no use for the charts, so they fold to a rail that
 * only names them and the species pane has the rest.
 */

export type PaneId = "charts" | "species";
export type PaneSize = "shared" | "narrow" | "large" | "rail";

/** Narrowest window the panes are offered in; below it the classic page shows. */
export const PANES_MIN_WIDTH = 1100;
export const PANES_QUERY = `(min-width: ${PANES_MIN_WIDTH}px)`;

export function paneSizes(speciesOpen: boolean, chartsColumn = false): Record<PaneId, PaneSize> {
  if (speciesOpen) return { charts: "rail", species: "large" };
  return chartsColumn ? { charts: "narrow", species: "large" } : { charts: "shared", species: "shared" };
}
