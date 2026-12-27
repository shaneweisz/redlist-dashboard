/**
 * The panes layout's sizes, broad to specific: the charts that filter, the
 * species they leave, and one species while one is open. The species list is
 * a column. Until a species is open the charts have the rest: half the window
 * each, where that is room for the list's further columns; beside an open
 * species the charts are one narrow column, or folded to a rail that only names
 * them, and the species has the rest, at the list's right. There the list
 * folds to a rail too, by itself; a species given the full width has both
 * the charts and the list as rails.
 *
 * In a window too narrow for panes side by side there is one pane at a time:
 * the list, with the charts as a sheet over it (ChartsSheet), and the open
 * species alone while one is open.
 */

export type PaneId = "charts" | "species" | "one";
export type PaneSize = "open" | "narrow" | "rail" | "absent";

/** Narrowest window with room for panes side by side; below it there is one
 *  pane at a time. */
export const PANES_MIN_WIDTH = 1100;
export const PANES_QUERY = `(min-width: ${PANES_MIN_WIDTH}px)`;
/** Narrowest window with room for the charts as a column beside an open
 *  species; below it they are always the rail there. */
export const PANES_COLUMN_MIN_WIDTH = 1280;
export const PANES_COLUMN_QUERY = `(min-width: ${PANES_COLUMN_MIN_WIDTH}px)`;
/** Narrowest window the charts and the list share half and half: room in the
 *  list's half for the wide list's columns (three groups of two counts) and a
 *  name, and in the charts' for three cards to a row. */
export const PANES_HALF_MIN_WIDTH = 1400;
export const PANES_HALF_QUERY = `(min-width: ${PANES_HALF_MIN_WIDTH}px)`;
/** Narrowest window whose half has room for one more column, the criteria. */
export const PANES_CRITERIA_MIN_WIDTH = 1600;
export const PANES_CRITERIA_QUERY = `(min-width: ${PANES_CRITERIA_MIN_WIDTH}px)`;

/** `single`: the window has room for one pane. */
export function paneSizes(speciesOpen: boolean, chartsFolded = false, listFolded = false, single = false): Record<PaneId, PaneSize> {
  if (single) {
    return { charts: "absent", species: speciesOpen ? "absent" : "open", one: speciesOpen ? "open" : "absent" };
  }
  if (!speciesOpen) return { charts: "open", species: "open", one: "absent" };
  return { charts: chartsFolded ? "rail" : "narrow", species: listFolded ? "rail" : "open", one: "open" };
}
