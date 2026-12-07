import { describe, expect, it } from "vitest";
import { PANES_MIN_WIDTH, PANES_QUERY, paneSizes } from "./panes";

describe("paneSizes", () => {
  it("gives the species list the room while no species is open", () => {
    expect(paneSizes(false)).toEqual({ charts: "narrow", species: "large", one: "absent" });
  });

  it("gives an open species the room, the list narrowing beside it", () => {
    expect(paneSizes(true)).toEqual({ charts: "narrow", species: "narrow", one: "large" });
  });

  it("keeps the charts a narrow column either way", () => {
    expect(paneSizes(false).charts).toBe("narrow");
    expect(paneSizes(true).charts).toBe("narrow");
  });

  it("always has exactly one large pane", () => {
    for (const open of [false, true]) {
      expect(Object.values(paneSizes(open)).filter((s) => s === "large")).toHaveLength(1);
    }
  });
});

describe("PANES_QUERY", () => {
  it("is the minimum width as a media query", () => {
    expect(PANES_QUERY).toBe(`(min-width: ${PANES_MIN_WIDTH}px)`);
  });
});
