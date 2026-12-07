import { describe, expect, it } from "vitest";
import { PANES_MIN_WIDTH, PANES_QUERY, paneSizes } from "./panes";

describe("paneSizes", () => {
  it("gives the species list the room while no species is open", () => {
    expect(paneSizes(false)).toEqual({ charts: "narrow", species: "large", one: "absent" });
  });

  it("gives an open species the room, the list narrowing beside it", () => {
    expect(paneSizes(true)).toEqual({ charts: "narrow", species: "narrow", one: "large" });
  });

  it("keeps the charts a narrow column either way, unless expanded", () => {
    expect(paneSizes(false).charts).toBe("narrow");
    expect(paneSizes(true).charts).toBe("narrow");
  });

  it("always has exactly one large pane", () => {
    for (const open of [false, true]) {
      expect(Object.values(paneSizes(open)).filter((s) => s === "large")).toHaveLength(1);
    }
  });
});

describe("paneSizes with the charts expanded", () => {
  it("gives the charts the room and narrows the list", () => {
    expect(paneSizes(false, true)).toEqual({ charts: "large", species: "narrow", one: "absent" });
  });

  it("still gives an open species the room", () => {
    expect(paneSizes(true, true)).toEqual({ charts: "narrow", species: "narrow", one: "large" });
  });

  it("always has exactly one large pane", () => {
    for (const open of [false, true]) {
      expect(Object.values(paneSizes(open, true)).filter((s) => s === "large")).toHaveLength(1);
    }
  });
});

describe("paneSizes with the charts folded to a rail", () => {
  it("leaves the room to the species list", () => {
    expect(paneSizes(false, false, true)).toEqual({ charts: "rail", species: "large", one: "absent" });
  });

  it("leaves the room to an open species", () => {
    expect(paneSizes(true, false, true)).toEqual({ charts: "rail", species: "narrow", one: "large" });
  });

  it("gives way to expanded charts", () => {
    expect(paneSizes(false, true, true).charts).toBe("large");
  });
});

describe("PANES_QUERY", () => {
  it("is the minimum width as a media query", () => {
    expect(PANES_QUERY).toBe(`(min-width: ${PANES_MIN_WIDTH}px)`);
  });
});
