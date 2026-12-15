import { describe, it, expect } from "vitest";
import { emptyLiteratureRanges, literatureBucket, literatureValue, matchesLiteratureRanges } from "@/lib/literature";

describe("literatureBucket", () => {
  it("puts each count in one bucket, edges included", () => {
    expect([0, 1, 5, 6, 20, 21, 100, 101].map(literatureBucket)).toEqual(["0", "1-5", "1-5", "6-20", "6-20", "21-100", "21-100", "100+"]);
  });
  it("has no bucket for no count", () => {
    expect(literatureBucket(null)).toBeNull();
  });
});

describe("matchesLiteratureRanges", () => {
  const assessed = { openalex_works: 12, bhl_works: 0, openalex_works_since_assessment: 3, bhl_works_since_assessment: 0 };
  const ne = { openalex_works: 2, bhl_works: 40 };

  it("reads the count each key names", () => {
    expect(literatureValue(assessed, "new.openalex")).toBe(3);
    expect(literatureValue(ne, "new.bhl")).toBeNull();
  });

  it("requires every selection to hold, and skips the chart's own", () => {
    const r = { ...emptyLiteratureRanges(), "total.openalex": new Set(["6-20"]), "total.bhl": new Set(["1-5"]) };
    expect(matchesLiteratureRanges(assessed, r)).toBe(false);
    expect(matchesLiteratureRanges(assessed, r, "total.bhl")).toBe(true);
  });

  it("leaves out a species with no New count when New is selected", () => {
    const r = { ...emptyLiteratureRanges(), "new.openalex": new Set(["0"]) };
    expect(matchesLiteratureRanges(ne, r)).toBe(false);
    expect(matchesLiteratureRanges(ne, emptyLiteratureRanges())).toBe(true);
  });
});
