import { describe, expect, it } from "vitest";
import { PANES_MIN_WIDTH, PANES_QUERY, paneSizes } from "./panes";

describe("paneSizes", () => {
  it("gives the species the room beside a column of charts", () => {
    expect(paneSizes()).toEqual({ charts: "narrow", species: "large" });
  });

  it("gives expanded charts the room and narrows the species to a list", () => {
    expect(paneSizes(true)).toEqual({ charts: "large", species: "narrow" });
  });

  it("folds the charts to a rail, the species keeping the room", () => {
    expect(paneSizes(false, true)).toEqual({ charts: "rail", species: "large" });
  });

  it("lets expanded charts win over the rail", () => {
    expect(paneSizes(true, true)).toEqual({ charts: "large", species: "narrow" });
  });

  it("always has exactly one large pane", () => {
    for (const expanded of [false, true]) {
      for (const rail of [false, true]) {
        expect(Object.values(paneSizes(expanded, rail)).filter((s) => s === "large")).toHaveLength(1);
      }
    }
  });
});

describe("PANES_QUERY", () => {
  it("is the minimum width as a media query", () => {
    expect(PANES_QUERY).toBe(`(min-width: ${PANES_MIN_WIDTH}px)`);
  });
});
