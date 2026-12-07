import { describe, expect, it } from "vitest";
import { closesSpecies, initialPanes, paneSize, panesReducer, type PanesEvent, type PanesState, type StandingPane } from "./panes";

const run = (state: PanesState, ...events: PanesEvent[]) => events.reduce(panesReducer, state);
const charts: PanesState = { large: "charts", peek: null };
const species: PanesState = { large: "species", peek: null };
const one: PanesState = { large: "one", peek: null };
const standing: StandingPane[] = ["charts", "species"];
const everyState: PanesState[] = [
  charts, species, one,
  { large: "charts", peek: "species" }, { large: "species", peek: "charts" },
  { large: "one", peek: "charts" }, { large: "one", peek: "species" },
];

describe("initialPanes", () => {
  it("starts on the charts, or on the species a link opens", () => {
    expect(initialPanes(false)).toEqual(charts);
    expect(initialPanes(true)).toEqual(one);
  });
});

describe("expand", () => {
  it("makes the pane the large one from every state, ending any peek", () => {
    for (const state of everyState) for (const pane of standing) {
      expect(panesReducer(state, { type: "expand", pane })).toEqual({ large: pane, peek: null });
    }
  });
  it("changes nothing when the pane is already large and nothing is peeked", () => {
    expect(panesReducer(charts, { type: "expand", pane: "charts" })).toBe(charts);
  });
  it("takes the room from an open species, which must then close", () => {
    for (const pane of standing) {
      expect(closesSpecies(one, { type: "expand", pane })).toBe(true);
      expect(panesReducer(one, { type: "expand", pane }).large).toBe(pane);
    }
    expect(closesSpecies(charts, { type: "expand", pane: "species" })).toBe(false);
  });
});

describe("peek", () => {
  it("peeks a narrow pane", () => {
    expect(panesReducer(charts, { type: "peek-start", pane: "species" })).toEqual({ large: "charts", peek: "species" });
    expect(panesReducer(one, { type: "peek-start", pane: "charts" })).toEqual({ large: "one", peek: "charts" });
    expect(panesReducer(one, { type: "peek-start", pane: "species" })).toEqual({ large: "one", peek: "species" });
  });
  it("does not peek the pane that is already large", () => {
    expect(panesReducer(charts, { type: "peek-start", pane: "charts" })).toBe(charts);
    expect(panesReducer(species, { type: "peek-start", pane: "species" })).toBe(species);
  });
  it("moves from one narrow pane to the other", () => {
    expect(run(one, { type: "peek-start", pane: "charts" }, { type: "peek-start", pane: "species" })).toEqual({ large: "one", peek: "species" });
  });
  it("never changes what is pinned, starting or ending", () => {
    for (const state of everyState) for (const pane of standing) {
      expect(panesReducer(state, { type: "peek-start", pane }).large).toBe(state.large);
      expect(run(state, { type: "peek-start", pane }, { type: "peek-end" }).large).toBe(state.large);
    }
  });
  it("ends when the pointer leaves", () => {
    for (const state of everyState) expect(panesReducer(state, { type: "peek-end" }).peek).toBeNull();
    expect(panesReducer(charts, { type: "peek-end" })).toBe(charts);
  });
  it("never closes a species", () => {
    for (const pane of standing) expect(closesSpecies(one, { type: "peek-start", pane })).toBe(false);
    expect(closesSpecies({ large: "one", peek: "charts" }, { type: "peek-end" })).toBe(false);
  });
});

describe("click-inside", () => {
  it("keeps a peeked pane open as the large one", () => {
    expect(panesReducer({ large: "charts", peek: "species" }, { type: "click-inside", pane: "species" })).toEqual(species);
    expect(panesReducer({ large: "species", peek: "charts" }, { type: "click-inside", pane: "charts" })).toEqual(charts);
  });
  it("is an ordinary click in a pane that is not peeked", () => {
    for (const state of [charts, species, one]) for (const pane of standing) {
      expect(panesReducer(state, { type: "click-inside", pane })).toBe(state);
    }
    const peeked: PanesState = { large: "one", peek: "charts" };
    expect(panesReducer(peeked, { type: "click-inside", pane: "species" })).toBe(peeked);
  });
  it("closes the open species only when it lands in the peeked pane", () => {
    const peeked: PanesState = { large: "one", peek: "species" };
    expect(closesSpecies(peeked, { type: "click-inside", pane: "species" })).toBe(true);
    expect(closesSpecies(peeked, { type: "click-inside", pane: "charts" })).toBe(false);
    expect(closesSpecies(one, { type: "click-inside", pane: "species" })).toBe(false);
  });
});

describe("a species opening and closing", () => {
  it("opens large from every state, ending any peek", () => {
    for (const state of everyState) expect(panesReducer(state, { type: "species-opened" })).toEqual(one);
    expect(panesReducer(one, { type: "species-opened" })).toBe(one);
  });
  it("closes back to the species list", () => {
    expect(panesReducer(one, { type: "species-closed" })).toEqual(species);
    expect(panesReducer({ large: "one", peek: "charts" }, { type: "species-closed" })).toEqual(species);
  });
  it("leaves the pane that was expanded in its place", () => {
    expect(run(one, { type: "expand", pane: "charts" }, { type: "species-closed" })).toEqual(charts);
    expect(run(one, { type: "expand", pane: "species" }, { type: "species-closed" })).toEqual(species);
    expect(panesReducer(charts, { type: "species-closed" })).toBe(charts);
  });
  it("opens from a peeked list row, then closes back to the list", () => {
    expect(run(charts, { type: "peek-start", pane: "species" }, { type: "click-inside", pane: "species" }, { type: "species-opened" }, { type: "species-closed" })).toEqual(species);
  });
});

describe("paneSize", () => {
  it("has one large pane, and the one-species pane only while it is that", () => {
    expect((["charts", "species", "one"] as const).map((p) => paneSize(charts, p))).toEqual(["large", "narrow", "absent"]);
    expect((["charts", "species", "one"] as const).map((p) => paneSize(one, p))).toEqual(["narrow", "narrow", "large"]);
  });
  it("reports a peeked pane", () => {
    expect(paneSize({ large: "one", peek: "species" }, "species")).toBe("peek");
    expect(paneSize({ large: "one", peek: "species" }, "charts")).toBe("narrow");
  });
});
