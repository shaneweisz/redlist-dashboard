/**
 * The panes layout's sizes, broad to specific: the charts that filter, the
 * species they leave, and one species while one is open. The species list is
 * a column. Until a species is open the charts have the rest, or are one
 * narrow column by the reader's choice and leave the rest to the list; beside an open
 * species they are one narrow column, or folded to a rail that only names
 * them, and the species has the rest, at the list's right. There the list
 * folds to a rail too, by itself; a species given the full width has both
 * the charts and the list as rails.
 *
 * In a window too narrow for panes side by side there is one pane at a time:
 * the charts or the list, whichever is chosen, and the open species alone
 * while one is open.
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
/** Narrowest window whose list, beside the narrowed charts, has room for
 *  the wide list's columns (the assessment's facts, where the species lives,
 *  three groups of two counts) and a name. */
export const PANES_WIDE_LIST_MIN_WIDTH = 1400;
export const PANES_WIDE_LIST_QUERY = `(min-width: ${PANES_WIDE_LIST_MIN_WIDTH}px)`;

/** `single`: the window has room for one pane, and this is the one chosen
 *  while no species is open. */
export function paneSizes(speciesOpen: boolean, chartsFolded = false, listFolded = false, single: "charts" | "species" | null = null, chartsNarrow = false): Record<PaneId, PaneSize> {
  if (single) {
    if (speciesOpen) return { charts: "absent", species: "absent", one: "open" };
    return { charts: single === "charts" ? "open" : "absent", species: single === "species" ? "open" : "absent", one: "absent" };
  }
  if (!speciesOpen) return { charts: chartsNarrow ? "narrow" : "open", species: "open", one: "absent" };
  return { charts: chartsFolded ? "rail" : "narrow", species: listFolded ? "rail" : "open", one: "open" };
}
