import { describe, it, expect } from "vitest";
import { caseOf } from "../sync/link/assessment-link";
import type { LinkRow } from "../sync/link/rules";

/** A link row with only what caseOf reads. */
const row = (relation: LinkRow["relation"], col: string | null, over: Partial<LinkRow> = {}): LinkRow => ({
  sis_taxon_id: 1, role: "primary", col_species_id: col, col_taxon_id: col, relation, method: "accepted", basis: "matcher",
  step: 3, doubts: null, match_reason: "exact, unique", col_treatment: "accepted", match_description: null, counted: relation !== "refused",
  ...over,
});
const names = new Map([
  ["LEO", "Panthera leo"], ["ARIA", "Aria greenii"], ["NOR", "Norops wattsii"], ["KUH", "Kuhlia munda"],
  ["NANA", "Cerion nana"], ["SORB", "Sorbus greenii"], ["SPELL", "Melamphaes succedaneus"],
]);

describe("caseOf", () => {
  it("reads nothing taken as no match, or another assessment when a record went elsewhere", () => {
    expect(caseOf([row("none", null)], "Galaxias sp. nov.", names)).toBe("no match");
    expect(caseOf([row("refused", "LEO")], "Lycaena clarki", names)).toBe("another assessment");
    expect(caseOf([row("duplicate", "LEO")], "Lycaena clarki", names)).toBe("another assessment");
  });
  it("puts split before lumped, and lumped where nothing is whole", () => {
    expect(caseOf([row("is", "LEO"), row("split into", "ARIA", { role: "covered" })], "Panthera leo", names)).toBe("split");
    expect(caseOf([row("part of", "LEO")], "Zosterops simplex", names)).toBe("lumped");
  });
  it("names the case from the first is record", () => {
    expect(caseOf([row("is", "LEO")], "Panthera leo", names)).toBe("same name");
    // A spelling CoL holds as a synonym of the accepted spelling.
    expect(caseOf([row("is", "SPELL", { col_treatment: "synonym, other spelling" })], "Melamphaes succedanaus", names)).toBe("same name");
    // A gender ending is one name (a covered duplicate, so no treatment to go by).
    expect(caseOf([row("part of", "X"), row("is", "NANA", { role: "covered", col_treatment: "accepted" })], "Cerion nanus", names)).toBe("same name");
    expect(caseOf([row("is", "ARIA", { col_treatment: "synonym, other name" })], "Sorbus greenii", names)).toBe("different genus");
    expect(caseOf([row("is", "NOR", { col_treatment: "synonym, other name" })], "Anolis wattsi", names)).toBe("different genus");
    expect(caseOf([row("is", "KUH", { col_treatment: "synonym, other name" })], "Kuhlia rubens", names)).toBe("renamed");
  });
  it("lets a covered duplicate's name say nothing about the primary's", () => {
    // The primary is the synonym Sorbus greenii under Aria greenii; a covered duplicate holding the name changes nothing.
    expect(caseOf([row("is", "ARIA", { col_treatment: "synonym, other name" }), row("is", "SORB", { role: "covered", match_reason: "CoL duplicate, respelled" })],
      "Sorbus greenii", names)).toBe("different genus");
  });
  it("keeps a matcher's spelling variant as the same name, but not any accepted record", () => {
    const n = new Map([["CAT", "Aquarana catesbeiana"], ["OTHER", "Aquarana grylio"]]);
    expect(caseOf([row("is", "CAT", { match_reason: "spelling variant" })], "Aquarana catesbeianus", n)).toBe("same name");
    expect(caseOf([row("is", "OTHER", { basis: "synonym" })], "Aquarana catesbeianus", n)).toBe("renamed");
  });
  it("refuses an is record that leads to no CoL species", () => {
    expect(() => caseOf([row("is", "NONE")], "Panthera leo", names)).toThrow(/leads to no CoL species/);
  });
  it("normalises the hybrid sign on both sides", () => {
    const hy = new Map([["H", "Sorbus × arranensis"]]);
    expect(caseOf([row("is", "H", { col_treatment: "synonym, other name" })], "Sorbus ×arranensis", hy)).toBe("same name");
  });
});
