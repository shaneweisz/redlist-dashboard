import { describe, expect, it } from "vitest";
import { PANES_MIN_WIDTH, PANES_QUERY, PANES_ROOMY_QUERY, PANES_ROOMY_WIDTH, paneSizes, triageBesideSpecies, triageClosesSpecies, type TriagePane } from "./panes";

const TRIAGE: (TriagePane | "absent")[] = ["absent", "rail", "open", "expanded"];

describe("paneSizes", () => {
  it("gives the species list the room while nothing else has it", () => {
    expect(paneSizes(false)).toEqual({ charts: "narrow", species: "large", one: "absent", triage: "absent" });
  });

  it("gives an open species the room, the list narrowing beside it", () => {
    expect(paneSizes(true)).toEqual({ charts: "narrow", species: "narrow", one: "large", triage: "absent" });
  });

  it("gives expanded charts the room and narrows the list", () => {
    expect(paneSizes(false, true)).toEqual({ charts: "large", species: "narrow", one: "absent", triage: "absent" });
  });

  it("gives an open species the room over expanded charts", () => {
    expect(paneSizes(true, true).one).toBe("large");
    expect(paneSizes(true, true).charts).toBe("narrow");
  });

  it("shows the triage as a rail or an open panel beside whichever pane has the room", () => {
    expect(paneSizes(false, false, "rail")).toEqual({ charts: "narrow", species: "large", one: "absent", triage: "rail" });
    expect(paneSizes(false, true, "open")).toEqual({ charts: "large", species: "narrow", one: "absent", triage: "narrow" });
    expect(paneSizes(true, false, "open")).toEqual({ charts: "narrow", species: "narrow", one: "large", triage: "narrow" });
  });

  it("gives an expanded triage the room, over expanded charts", () => {
    expect(paneSizes(false, false, "expanded")).toEqual({ charts: "narrow", species: "narrow", one: "absent", triage: "large" });
    expect(paneSizes(false, true, "expanded")).toEqual({ charts: "narrow", species: "narrow", one: "absent", triage: "large" });
  });

  it("always has exactly one large pane", () => {
    for (const open of [false, true]) for (const charts of [false, true]) for (const triage of TRIAGE) {
      expect(Object.values(paneSizes(open, charts, triage)).filter((s) => s === "large")).toHaveLength(1);
    }
  });
});

describe("triageBesideSpecies", () => {
  it("collapses to the rail where there is no room for both", () => {
    expect(triageBesideSpecies("open", false)).toBe("rail");
    expect(triageBesideSpecies("expanded", false)).toBe("rail");
  });

  it("stays open, but not expanded, where there is room", () => {
    expect(triageBesideSpecies("open", true)).toBe("open");
    expect(triageBesideSpecies("expanded", true)).toBe("open");
  });

  it("leaves a rail a rail", () => {
    expect(triageBesideSpecies("rail", true)).toBe("rail");
  });
});

describe("triageClosesSpecies", () => {
  it("closes the species when the triage expands", () => {
    expect(triageClosesSpecies("expanded", true)).toBe(true);
  });

  it("closes it when the triage opens without room for both", () => {
    expect(triageClosesSpecies("open", false)).toBe(true);
    expect(triageClosesSpecies("open", true)).toBe(false);
  });

  it("never closes it by collapsing to the rail", () => {
    expect(triageClosesSpecies("rail", false)).toBe(false);
  });
});

describe("the media queries", () => {
  it("are the widths as min-width queries", () => {
    expect(PANES_QUERY).toBe(`(min-width: ${PANES_MIN_WIDTH}px)`);
    expect(PANES_ROOMY_QUERY).toBe(`(min-width: ${PANES_ROOMY_WIDTH}px)`);
  });
});
