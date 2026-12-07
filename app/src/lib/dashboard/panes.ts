/**
 * The three-pane layout's sizes. The charts are always a narrow column at
 * the left. The species list has the rest of the room until a species is
 * open; then the list narrows to a column and the species has the room.
 */

export type PaneId = "charts" | "species" | "one";
export type PaneSize = "large" | "narrow" | "absent";

/** Narrowest window the panes are offered in; below it the classic page shows. */
export const PANES_MIN_WIDTH = 1100;
export const PANES_QUERY = `(min-width: ${PANES_MIN_WIDTH}px)`;

export function paneSizes(speciesOpen: boolean): Record<PaneId, PaneSize> {
  return speciesOpen
    ? { charts: "narrow", species: "narrow", one: "large" }
    : { charts: "narrow", species: "large", one: "absent" };
}
