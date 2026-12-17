import { describe, expect, it } from "vitest";
import { describedKeysOf, describedSum } from "@/lib/described-sum";
import { keysOf, matchesMatchFilter } from "@/lib/gbif-match";

describe("describedSum", () => {
  const rows = [
    {}, {}, {},                                   // each counts one species
    { described_role: "none" },                   // not a species of the list
    { described_role: "shares" },                 // a species another assessment counts
    { described_extra: 2 },                       // counts three
    { described_shared_with: ["B a"] },           // counts one another assessment shares
    { list_split: ["C a", "C b"] },               // the list splits species off it
    { category: "NE", described_role: "none" },   // an awaiting row: not a term
  ];
  it("adds up from assessed and awaiting", () => {
    // 8 assessed − 1 − 1 + 2 + 10 awaiting = 18
    const s = describedSum({ described: 18, assessed: 8, awaiting: 10 }, rows);
    expect(s.terms).toEqual({ described_none: 1, described_shares: 1, described_extra: 2 });
    expect(s.difference).toBe(0);
    expect(s.sides).toEqual({ described_lumps: 1, described_splits: 1 });
  });
  it("leaves species placed elsewhere as a difference", () => {
    expect(describedSum({ described: 16, assessed: 8, awaiting: 10 }, rows).difference).toBe(-2);
  });
});

describe("describedKeysOf", () => {
  it("keys only the uncommon cases", () => {
    expect(describedKeysOf({})).toEqual([]);
    expect(describedKeysOf({ described_role: "shares", described_extra: 1 })).toEqual(["described_shares", "described_extra"]);
    expect(describedKeysOf({ category: "NE", described_role: "none" })).toEqual([]);
    expect(describedKeysOf({ described_shared_with: ["B a"], list_split: ["C a"] })).toEqual(["described_lumps", "described_splits"]);
  });
  it("filters with the match filter, in the list's family", () => {
    const s = { described_role: "none", list_match: "same name" };
    expect(keysOf(s)).toContain("described_none");
    expect(matchesMatchFilter(s, new Set(["described_none"]))).toBe(true);
    expect(matchesMatchFilter({}, new Set(["described_none"]))).toBe(false);
  });
});
