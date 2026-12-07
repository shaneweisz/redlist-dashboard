/**
 * The three-pane layout's focus: which pane is large, and which narrow pane
 * is peeked (shown large as an overlay while the pointer rests on it). Charts
 * and species always exist; the one-species pane exists only while a species
 * is open, and is then the large one.
 */

export type PaneId = "charts" | "species" | "one";
/** A pane that is always there, so can be narrow, peeked or expanded. */
export type StandingPane = Exclude<PaneId, "one">;

export interface PanesState {
  /** The pane given the room. Pinned: only an expand, a click inside a peek,
   *  or a species opening or closing changes it. */
  large: PaneId;
  /** A narrow pane shown large over its neighbours for as long as the pointer
   *  stays on it. Never the large pane. */
  peek: StandingPane | null;
}

export type PanesEvent =
  | { type: "expand"; pane: StandingPane }
  | { type: "peek-start"; pane: StandingPane }
  | { type: "peek-end" }
  | { type: "click-inside"; pane: StandingPane }
  | { type: "species-opened" }
  | { type: "species-closed" };

/** Narrowest window the panes are offered in; below it the classic page shows. */
export const PANES_MIN_WIDTH = 1100;
export const PANES_QUERY = `(min-width: ${PANES_MIN_WIDTH}px)`;
/** How long the pointer rests on a narrow pane before it peeks. */
export const PEEK_DELAY_MS = 350;

export function initialPanes(speciesOpen: boolean): PanesState {
  return { large: speciesOpen ? "one" : "charts", peek: null };
}

export function panesReducer(state: PanesState, event: PanesEvent): PanesState {
  switch (event.type) {
    case "expand":
      return state.large === event.pane && state.peek === null ? state : { large: event.pane, peek: null };
    case "peek-start":
      // The large pane has nothing to peek; a peek never moves what is pinned.
      return state.large === event.pane || state.peek === event.pane ? state : { ...state, peek: event.pane };
    case "peek-end":
      return state.peek === null ? state : { ...state, peek: null };
    case "click-inside":
      // A click in a peeked pane keeps it open; anywhere else it is just a click.
      return state.peek === event.pane ? { large: event.pane, peek: null } : state;
    case "species-opened":
      return state.large === "one" && state.peek === null ? state : { large: "one", peek: null };
    case "species-closed":
      // Back to the list it was opened from, unless another pane was expanded
      // (which is what closed it).
      if (state.large !== "one") return state.peek === null ? state : { ...state, peek: null };
      return { large: "species", peek: null };
  }
}

/** Whether handling `event` takes the room from an open species, so the
 *  species must close (leave the URL) with it. */
export function closesSpecies(state: PanesState, event: PanesEvent): boolean {
  if (state.large !== "one") return false;
  return event.type === "expand" || (event.type === "click-inside" && state.peek === event.pane);
}

export type PaneSize = "large" | "peek" | "narrow" | "absent";

export function paneSize(state: PanesState, pane: PaneId): PaneSize {
  if (state.large === pane) return "large";
  if (pane === "one") return "absent";
  return state.peek === pane ? "peek" : "narrow";
}
