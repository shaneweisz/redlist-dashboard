import { describe, it, expect } from "vitest";
import { compareBy, inTieOrder, defaultSortField } from "../species-sort";
import type { RedListSpecies } from "@/hooks/useRedListSpeciesQuery";

const sp = (over: Partial<RedListSpecies>) => over as RedListSpecies;

describe("defaultSortField in a place", () => {
  it("is the records there, whichever view and whatever the search", () => {
    expect(defaultSortField(false, false, true)).toBe("placeGbif");
    expect(defaultSortField(true, false, true)).toBe("placeGbif");
    // A text search's best match leads, in a place too.
    expect(defaultSortField(false, true, true)).toBe("relevance");
    expect(defaultSortField(false, false)).toBe("year");
  });
});

describe("compareBy", () => {
  it("orders by GBIF records in the place, a species with none there last", () => {
    const here = new Map([["A", 12], ["B", 3]]);
    const a = sp({ gbif_species_key: "A" }), b = sp({ gbif_species_key: "B" }), none = sp({ gbif_species_key: "C" });
    expect(compareBy("placeGbif", a, b, undefined, here)).toBeGreaterThan(0);
    expect(compareBy("placeGbif", none, b, undefined, here)).toBeLessThan(0);
    // With no place set it orders nothing.
    expect(compareBy("placeGbif", a, b)).toBe(0);
  });

  it("ranks a text search's better match higher, and a species it didn't match last", () => {
    const rank = new Map([[11, 0], [22, 5]]);
    const best = sp({ assessment_id: 11 }), worse = sp({ assessment_id: 22 }), none = sp({ assessment_id: 33 });
    expect(compareBy("relevance", best, worse, rank)).toBeGreaterThan(0);
    expect(compareBy("relevance", none, worse, rank)).toBeLessThan(0);
    expect(compareBy("relevance", none, sp({ assessment_id: null }), rank)).toBe(0);
  });

  it("defaults to best match only while a text search has an answer, never on New Assessments", () => {
    expect(defaultSortField(false, true)).toBe("relevance");
    expect(defaultSortField(false, false)).toBe("year");
    expect(defaultSortField(true, true)).toBe("totalGbif");
  });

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

describe("inTieOrder", () => {
  const row = (species_key: string, gbif_records: number | null) => ({ species_key, gbif_records }) as Parameters<typeof inTieOrder>[0][number];
  it("puts most GBIF records first, then row key, a species with no count last", () => {
    const rows = [row("col-B", 0), row("col-C", null), row("col-A", 0), row("sis-9", 12), row("col-A2", null)];
    expect(inTieOrder(rows).map((s) => s.species_key)).toEqual(["sis-9", "col-A", "col-B", "col-A2", "col-C"]);
    expect(rows[0].species_key).toBe("col-B"); // the list given is left as it was
  });
});
