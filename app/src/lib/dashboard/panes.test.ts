import { describe, expect, it } from "vitest";
import { PANES_COLUMN_MIN_WIDTH, PANES_COLUMN_QUERY, PANES_MIN_WIDTH, PANES_QUERY, paneSizes } from "./panes";

describe("paneSizes", () => {
  it("shows the charts and the species list, and no species pane, until one is open", () => {
    expect(paneSizes(false)).toEqual({ charts: "open", species: "open", one: "absent" });
  });

  it("narrows the charts to a column beside an open species", () => {
    expect(paneSizes(true)).toEqual({ charts: "narrow", species: "open", one: "open" });
  });

  it("folds the charts to a rail beside an open species when asked", () => {
    expect(paneSizes(true, true)).toEqual({ charts: "rail", species: "open", one: "open" });
  });

  it("keeps the charts open while no species is, folded or not", () => {
    expect(paneSizes(false, true)).toEqual({ charts: "open", species: "open", one: "absent" });
    expect(paneSizes(false, false, true)).toEqual({ charts: "open", species: "open", one: "absent" });
  });

  it("folds the list to a rail beside an open species, with the charts as they are", () => {
    expect(paneSizes(true, false, true)).toEqual({ charts: "narrow", species: "rail", one: "open" });
  });

  it("has the charts and the list both rails for a species at full width", () => {
    expect(paneSizes(true, true, true)).toEqual({ charts: "rail", species: "rail", one: "open" });
  });
});

describe("the width queries", () => {
  it("are the minimum widths as media queries", () => {
    expect(PANES_QUERY).toBe(`(min-width: ${PANES_MIN_WIDTH}px)`);
    expect(PANES_COLUMN_QUERY).toBe(`(min-width: ${PANES_COLUMN_MIN_WIDTH}px)`);
  });

  it("shows one pane at a time in a narrow window: the one chosen, or the open species", () => {
    expect(paneSizes(false, false, false, "charts")).toEqual({ charts: "open", species: "absent", one: "absent" });
    expect(paneSizes(false, false, false, "species")).toEqual({ charts: "absent", species: "open", one: "absent" });
    expect(paneSizes(true, false, false, "species")).toEqual({ charts: "absent", species: "absent", one: "open" });
    // Folds are a wide window's: they change nothing here.
    expect(paneSizes(true, true, true, "charts")).toEqual({ charts: "absent", species: "absent", one: "open" });
  });

  it("narrows the charts to a column with no species open, and only then", () => {
    expect(paneSizes(false, false, false, null, true)).toEqual({ charts: "narrow", species: "open", one: "absent" });
    // Beside an open species the column or the rail is the fold's to say.
    expect(paneSizes(true, false, false, null, true)).toEqual({ charts: "narrow", species: "open", one: "open" });
    expect(paneSizes(true, true, false, null, true)).toEqual({ charts: "rail", species: "open", one: "open" });
    // One pane at a time: the charts have the window.
    expect(paneSizes(false, false, false, "charts", true)).toEqual({ charts: "open", species: "absent", one: "absent" });
  });
});
