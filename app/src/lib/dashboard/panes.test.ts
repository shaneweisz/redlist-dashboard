import { describe, expect, it } from "vitest";
import { PANES_MIN_WIDTH, PANES_QUERY, paneSizes } from "./panes";

describe("paneSizes", () => {
  it("has the charts and the species share the width", () => {
    expect(paneSizes(false)).toEqual({ charts: "shared", species: "shared" });
  });

  it("folds the charts to a rail for an open species, which has the rest", () => {
    expect(paneSizes(true)).toEqual({ charts: "rail", species: "large" });
  });

  it("gives the species the rest beside charts compressed to a column", () => {
    expect(paneSizes(false, true)).toEqual({ charts: "narrow", species: "large" });
  });

  it("folds compressed charts to a rail too for an open species", () => {
    expect(paneSizes(true, true)).toEqual({ charts: "rail", species: "large" });
  });
});

describe("PANES_QUERY", () => {
  it("is the minimum width as a media query", () => {
    expect(PANES_QUERY).toBe(`(min-width: ${PANES_MIN_WIDTH}px)`);
  });
});
