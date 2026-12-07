import { describe, expect, it } from "vitest";
import { PANES_MIN_WIDTH, PANES_QUERY, paneSizes } from "./panes";

describe("paneSizes", () => {
  it("shows the charts and the species list, and no species pane, until one is open", () => {
    expect(paneSizes(false)).toEqual({ charts: "open", species: "open", one: "absent" });
  });

  it("folds the charts to a rail for an open species, beside the list", () => {
    expect(paneSizes(true)).toEqual({ charts: "rail", species: "open", one: "open" });
  });
});

describe("PANES_QUERY", () => {
  it("is the minimum width as a media query", () => {
    expect(PANES_QUERY).toBe(`(min-width: ${PANES_MIN_WIDTH}px)`);
  });
});
