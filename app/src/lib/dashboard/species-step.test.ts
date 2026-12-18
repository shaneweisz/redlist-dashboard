import { describe, expect, it } from "vitest";
import { lumpPageStarts, pageOfStarts, speciesStep, tabForStep } from "./species-step";

const list = ["a", "b", "c"].map((species_key) => ({ species_key }));

describe("speciesStep", () => {
  it("gives the neighbours of a species in the middle", () => {
    expect(speciesStep(list, "b")).toEqual({ index: 1, previous: "a", next: "c" });
  });
  it("has no previous at the start and no next at the end", () => {
    expect(speciesStep(list, "a")).toEqual({ index: 0, previous: null, next: "b" });
    expect(speciesStep(list, "c")).toEqual({ index: 2, previous: "b", next: null });
  });
  it("goes nowhere from a species outside the list, or from none", () => {
    expect(speciesStep(list, "z")).toEqual({ index: -1, previous: null, next: null });
    expect(speciesStep(list, null)).toEqual({ index: -1, previous: null, next: null });
    expect(speciesStep([], "a")).toEqual({ index: -1, previous: null, next: null });
  });
  it("has neither neighbour in a list of one", () => {
    expect(speciesStep([{ species_key: "a" }], "a")).toEqual({ index: 0, previous: null, next: null });
  });
});

describe("tabForStep", () => {
  it("keeps the open tab where the species has it", () => {
    expect(tabForStep("col", { category: "LC" })).toBe("col");
    expect(tabForStep("col", { category: "NE" })).toBe("col");
    expect(tabForStep("redlist", { category: "EN" })).toBe("redlist");
    expect(tabForStep("candidates", { category: "NE" })).toBe("candidates");
    expect(tabForStep("literature", { category: "VU", assessment_date: "2020-01-01" })).toBe("literature");
    expect(tabForStep("links", { category: "LC", taxon_group: "flowering_plants" })).toBe("links");
  });

  it("falls back to Taxonomy, the first, where it hasn't", () => {
    expect(tabForStep("redlist", { category: "NE" })).toBe("col");
    expect(tabForStep("candidates", { category: "LC" })).toBe("col");
    expect(tabForStep("literature", { category: "LC", assessment_date: null })).toBe("col");
    expect(tabForStep("links", { category: "LC", taxon_group: "mosses" })).toBe("col");
  });
});

describe("lumpPageStarts", () => {
  it("keeps a lump whole and counts each heading as half a row", () => {
    // a a | b b b | c c: pages of 6 rows' height.
    // Page 1: a (0.5 + 2) + b (0.5 + 3) = 6. Page 2: c.
    expect(lumpPageStarts(["a", "a", "b", "b", "b", "c", "c"], 6)).toEqual([0, 5]);
    // At 5.5, b no longer fits beside a, nor c beside b: a page each.
    expect(lumpPageStarts(["a", "a", "b", "b", "b", "c", "c"], 5.5)).toEqual([0, 2, 5]);
  });
  it("splits a lump longer than a page, with a heading again on the next", () => {
    expect(lumpPageStarts(["a", "a", "a", "a", "a"], 3)).toEqual([0, 2, 4]);
  });
  it("finds a row's page", () => {
    expect([0, 1, 4, 5, 6].map((i) => pageOfStarts(i, [0, 5]))).toEqual([1, 1, 1, 2, 2]);
    expect(pageOfStarts(-1, [0, 5])).toBe(1);
  });
});
