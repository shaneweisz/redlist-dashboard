import { describe, it, expect } from "vitest";
import { compareBy } from "../species-sort";
import type { RedListSpecies } from "@/hooks/useRedListSpeciesQuery";

const sp = (over: Partial<RedListSpecies>) => over as RedListSpecies;

describe("compareBy", () => {
  it("orders assessment dates by time, an undated species first", () => {
    const old = sp({ assessment_date: "2004-06-30" }), recent = sp({ assessment_date: "2021-01-15" }), none = sp({ assessment_date: null });
    expect(compareBy("year", old, recent)).toBeLessThan(0);
    expect(compareBy("year", none, old)).toBeLessThan(0);
    expect(compareBy("year", recent, sp({ assessment_date: "2021-01-15" }))).toBe(0);
  });

  it("orders categories by threat rank, not alphabetically, with an unknown one last", () => {
    expect(Math.sign(compareBy("category", sp({ category: "CR" }), sp({ category: "EN" })))).toBe(
      Math.sign(compareBy("category", sp({ category: "EN" }), sp({ category: "VU" }))));
    expect(compareBy("category", sp({ category: "CR" }), sp({ category: "??" }))).toBeLessThan(0);
  });

  it("puts a missing count below zero on every numeric column", () => {
    expect(compareBy("totalGbif", sp({ gbif_records: null }), sp({ gbif_records: 0 }))).toBeLessThan(0);
    expect(compareBy("newGbif", sp({ gbif_records_since_assessment: null }), sp({ gbif_records_since_assessment: 0 }))).toBeLessThan(0);
    expect(compareBy("describedYear", sp({}), sp({ described_year: 1758 }))).toBeLessThan(0);
    expect(compareBy("openalexWorks", sp({ openalex_works: 3 }), sp({ openalex_works: 12 }))).toBeLessThan(0);
    expect(compareBy("bhlWorks", sp({ bhl_works: 12 }), sp({ bhl_works: 3 }))).toBeGreaterThan(0);
  });

  it("compares the share of new records, and has none to compare without records", () => {
    const half = sp({ gbif_records: 10, gbif_records_since_assessment: 5 });
    const tenth = sp({ gbif_records: 1000, gbif_records_since_assessment: 100 });
    const empty = sp({ gbif_records: 0, gbif_records_since_assessment: 0 });
    expect(compareBy("pctNewGbif", tenth, half)).toBeLessThan(0);
    expect(compareBy("pctNewGbif", empty, tenth)).toBeLessThan(0);
  });
});
