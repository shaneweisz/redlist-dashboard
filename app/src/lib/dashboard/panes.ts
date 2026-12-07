/**
 * The panes layout's sizes, broad to specific: the charts that filter, the
 * species they leave, and one species while one is open. The species list is
 * a column of one width throughout. Until a species is open the charts have
 * the rest; an open species has no use for the charts, so they fold to a rail
 * that only names them and the species has the rest, at the list's right.
 */

export type PaneId = "charts" | "species" | "one";
export type PaneSize = "open" | "rail" | "absent";

/** Narrowest window the panes are offered in; below it the classic page shows. */
export const PANES_MIN_WIDTH = 1100;
export const PANES_QUERY = `(min-width: ${PANES_MIN_WIDTH}px)`;

export function paneSizes(speciesOpen: boolean): Record<PaneId, PaneSize> {
  return speciesOpen
    ? { charts: "rail", species: "open", one: "open" }
    : { charts: "open", species: "open", one: "absent" };
}
