import { describe, expect, it } from "vitest";
import { describedKeysOf, describedSum } from "@/lib/described-sum";
import { keysOf, matchesMatchFilter } from "@/lib/gbif-match";

describe("describedSum", () => {
  const rows = [
    {}, {},                                                          // each counts one species
    { described_role: "none" },                                      // not a species of the list
    { described_extra: 2 },                                          // counts three
    { described_role: "lumped", described_lumps: ["mdd-1"] },       // a lump of three assessments,
    { described_role: "lumped", described_lumps: ["mdd-1"] },        //   one species
    { described_role: "lumped", described_lumps: ["mdd-1"] },
    { category: "NE", described_role: "none" },                      // an awaiting row: not a term
  ];
  it("adds up from assessed and awaiting", () => {
    // 7 assessed − 1 none − 3 lumped + 1 species + 2 extra + 10 awaiting = 16
    const s = describedSum({ described: 16, assessed: 7, awaiting: 10 }, rows);
    expect(s.terms).toEqual({ described_none: 1, described_lumped: 3, described_extra: 2 });
    expect(s.lumpSpecies).toBe(1);
    expect(s.difference).toBe(0);
  });
  it("leaves species placed elsewhere as a difference", () => {
    expect(describedSum({ described: 14, assessed: 7, awaiting: 10 }, rows).difference).toBe(-2);
  });
});

describe("describedKeysOf", () => {
  it("keys only the uncommon cases", () => {
    expect(describedKeysOf({})).toEqual([]);
    expect(describedKeysOf({ described_role: "lumped", described_lumps: ["mdd-1"], described_extra: 1 })).toEqual(["described_lumped", "described_extra"]);
    expect(describedKeysOf({ category: "NE", described_role: "none" })).toEqual([]);
  });
  it("filters with the match filter, in the list's family", () => {
    const s = { described_role: "none", list_match: "same name" };
    expect(keysOf(s)).toContain("described_none");
    expect(matchesMatchFilter(s, new Set(["described_none"]))).toBe(true);
    expect(matchesMatchFilter({}, new Set(["described_none"]))).toBe(false);
  });
});
