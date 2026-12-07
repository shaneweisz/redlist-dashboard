/**
 * The panes layout's sizes, broad to specific: the charts that filter, the
 * species they leave, and one species while one is open. The species list is
 * a column. Until a species is opened the charts have the rest; beside the
 * species pane (which stays, empty, when its species is closed) they are one
 * narrow column, or folded to a rail that only names
 * them, and the species has the rest, at the list's right. There the list
 * folds to a rail too, by itself; a species given the full width has both
 * the charts and the list as rails.
 */

export type PaneId = "charts" | "species" | "one";
export type PaneSize = "open" | "narrow" | "rail" | "absent";

/** Narrowest window the panes are offered in; below it the classic page shows. */
export const PANES_MIN_WIDTH = 1100;
export const PANES_QUERY = `(min-width: ${PANES_MIN_WIDTH}px)`;
/** Narrowest window with room for the charts as a column beside an open
 *  species; below it they are always the rail there. */
export const PANES_COLUMN_MIN_WIDTH = 1280;
export const PANES_COLUMN_QUERY = `(min-width: ${PANES_COLUMN_MIN_WIDTH}px)`;

/** `detailShown`: the species pane is there, with a species or, after one
 *  was closed, empty. */
export function paneSizes(detailShown: boolean, chartsFolded = false, listFolded = false): Record<PaneId, PaneSize> {
  if (!detailShown) return { charts: "open", species: "open", one: "absent" };
  return { charts: chartsFolded ? "rail" : "narrow", species: listFolded ? "rail" : "open", one: "open" };
}
