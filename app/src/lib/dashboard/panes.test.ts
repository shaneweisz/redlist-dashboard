import { describe, expect, it } from "vitest";
import { PANES_MIN_WIDTH, PANES_QUERY, paneSizes } from "./panes";

describe("paneSizes", () => {
  it("gives the charts and the species half each", () => {
    expect(paneSizes(false)).toEqual({ charts: "half", species: "half" });
  });

  it("folds the charts to a rail for an open species, which has the rest", () => {
    expect(paneSizes(true)).toEqual({ charts: "rail", species: "large" });
  });
});

describe("PANES_QUERY", () => {
  it("is the minimum width as a media query", () => {
    expect(PANES_QUERY).toBe(`(min-width: ${PANES_MIN_WIDTH}px)`);
  });
});
