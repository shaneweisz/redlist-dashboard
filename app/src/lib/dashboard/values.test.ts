import { describe, expect, it } from "vitest";
import type React from "react";
import {
  assessedYearsAgo, chipSelection, compactCount, formatSingleGbif, formatTimeSince, inGbifMode, knownCredits,
  priorityOf, roleFromLegacyTab, speciesRowFacts, visibleTab, yearRuns, SKIP_TRIAGE, type Species,
} from "./values";

const sp = (over: Partial<Species>): Species => ({ species_key: "k", scientific_name: "Aus bus", category: "VU", ...over }) as Species;
const yearsAgo = (n: number) => { const d = new Date(); d.setUTCFullYear(d.getUTCFullYear() - n); return d.toISOString().slice(0, 10); };
const click = (mod: { metaKey?: boolean; ctrlKey?: boolean } = {}) => ({ metaKey: false, ctrlKey: false, ...mod }) as React.MouseEvent;

describe("detail tabs", () => {
  it("opens on GBIF by default", () => {
    expect(visibleTab(null)).toBe("gbif");
    expect(visibleTab(undefined)).toBe("gbif");
  });
  it("sends the retired assessors and reviewers tabs to the candidates tab, remembering the role", () => {
    expect(visibleTab("assessors")).toBe("candidates");
    expect(visibleTab("reviewers")).toBe("candidates");
    expect(roleFromLegacyTab("assessors")).toBe("assessors");
    expect(roleFromLegacyTab("reviewers")).toBe("reviewers");
    expect(roleFromLegacyTab("candidates")).toBeNull();
    expect(roleFromLegacyTab(null)).toBeNull();
  });
  it("falls back to GBIF for the hidden Wikipedia and EOL tabs, and keeps the rest", () => {
    expect(visibleTab("wikipedia")).toBe("gbif");
    expect(visibleTab("eol")).toBe("gbif");
    for (const t of ["literature", "redlist", "cites", "col", "candidates"] as const) expect(visibleTab(t)).toBe(t);
  });
});

describe("inGbifMode", () => {
  const s = sp({
    gbif_all_records_count: 50, gbif_georeferenced_records_count: 20,
    gbif_all_records_since_assessment: 5, gbif_georeferenced_records_since_assessment: 2,
    countries: ["BR"], gbif_all_records_countries: ["BR", "PE"],
  });
  it("shows the mode's counts as the species' counts", () => {
    expect(inGbifMode(s, "all")).toMatchObject({ gbif_records: 50, gbif_records_since_assessment: 5 });
    expect(inGbifMode(s, "georeferenced")).toMatchObject({ gbif_records: 20, gbif_records_since_assessment: 2 });
  });
  it("returns the same object for the same species and mode, so memos downstream hold", () => {
    expect(inGbifMode(s, "all")).toBe(inGbifMode(s, "all"));
    expect(inGbifMode(s, "all")).not.toBe(inGbifMode(s, "georeferenced"));
  });
  it("uses the all-records countries only for a not-evaluated species in all-records mode", () => {
    expect(inGbifMode(s, "all").countries).toEqual(["BR"]);
    const ne = sp({ ...s, species_key: "ne", category: "NE" });
    expect(inGbifMode(ne, "all").countries).toEqual(["BR", "PE"]);
    expect(inGbifMode(ne, "georeferenced").countries).toEqual(["BR"]);
  });
});

describe("knownCredits", () => {
  const get = (s: Species) => s.species_key.split(";");
  it("is null with nothing selected: no one needs the list", () => {
    expect(knownCredits(new Set(), get, [sp({ species_key: "Smith, A." })])).toBeNull();
  });
  it("collects every name in the species, lower-cased", () => {
    const known = knownCredits(new Set(["x"]), get, [sp({ species_key: "Smith, A.;Jones, B." }), sp({ species_key: "SMITH, A." })]);
    expect([...known!].sort()).toEqual(["jones, b.", "smith, a."]);
  });
});

describe("where a species sits on the triage", () => {
  it("has no age without an assessment", () => {
    expect(assessedYearsAgo(sp({ category: "NE", assessment_date: yearsAgo(3) }))).toBeNull();
    expect(assessedYearsAgo(sp({ assessment_date: null }))).toBeNull();
    expect(assessedYearsAgo(sp({ assessment_date: "not a date" }))).toBeNull();
  });
  it("counts years since the assessment, never below zero", () => {
    expect(assessedYearsAgo(sp({ assessment_date: yearsAgo(4) }))).toBeCloseTo(4, 1);
    expect(assessedYearsAgo(sp({ assessment_date: yearsAgo(-1) }))).toBe(0);
  });
  it("plots years against the chosen GBIF metric", () => {
    const s = sp({ assessment_date: yearsAgo(10), gbif_all_records_count: 200, gbif_all_records_since_assessment: 50 });
    expect(priorityOf(s, "total.all")).toMatchObject({ value: 200 });
    expect(priorityOf(s, "new.all")).toMatchObject({ value: 50 });
    expect(priorityOf(s, "pctNew.all")).toMatchObject({ value: 25 });
    expect(priorityOf(s, "total.all")!.years).toBeCloseTo(10, 1);
  });
  it("leaves out a species with no value for the metric, or no assessment", () => {
    expect(priorityOf(sp({ assessment_date: yearsAgo(10), gbif_all_records_count: 200 }), "new.all")).toBeNull();
    expect(priorityOf(sp({ category: "NE", gbif_all_records_count: 200 }), "total.all")).toBeNull();
    expect(priorityOf(sp({ assessment_date: "nope", gbif_all_records_count: 200 }), "total.all")).toBeNull();
  });
  it("gives a species assessed after the data's date zero new records rather than dropping it", () => {
    const s = sp({ assessment_date: yearsAgo(-1), gbif_all_records_count: 200 });
    expect(priorityOf(s, "new.all")).toEqual({ years: 0, value: 0 });
  });
  it("leaves the triage's own axes out of what the triage counts over", () => {
    expect([...SKIP_TRIAGE].sort()).toEqual(["assessmentYears", "priority", "triageGbif"]);
  });
});

describe("wording", () => {
  it("formats a single species' GBIF value", () => {
    expect(formatSingleGbif(null, "total")).toBe("—");
    expect(formatSingleGbif(24.6, "pctNew")).toBe("25%");
    expect(formatSingleGbif(1234, "total")).toBe("1.2K");
    expect(formatSingleGbif(999, "new")).toBe("999");
  });
  it("says how long ago a date was, in months under a year", () => {
    const now = new Date("2026-06-15T00:00:00Z");
    expect(formatTimeSince("2026-06-10", now)).toBe("<1 month");
    expect(formatTimeSince("2026-05-01", now)).toBe("1 month");
    expect(formatTimeSince("2025-12-01", now)).toBe("6 months");
    expect(formatTimeSince("2025-06-15", now)).toBe("1 year");
    expect(formatTimeSince("2023-12-15", now)).toBe("2.5 years");
    expect(formatTimeSince("2016-06-15", now)).toBe("10 years");
  });
  it("shortens large counts", () => {
    expect(compactCount(950)).toBe("950");
    expect(compactCount(12_345)).toBe("12.3K");
    expect(compactCount(3_600_000)).toBe("3.6M");
  });
});

describe("chipSelection", () => {
  it("selects only the clicked value", () => {
    expect([...chipSelection(new Set(["a", "b"]), "c", click())]).toEqual(["c"]);
    expect([...chipSelection(new Set(["a", "b"]), "a", click())]).toEqual(["a"]);
  });
  it("clears when the only selected value is clicked again", () => {
    expect(chipSelection(new Set(["a"]), "a", click()).size).toBe(0);
  });
  it("adds or removes with cmd or ctrl held, leaving the rest", () => {
    expect([...chipSelection(new Set(["a"]), "b", click({ metaKey: true }))]).toEqual(["a", "b"]);
    expect([...chipSelection(new Set(["a", "b"]), "a", click({ ctrlKey: true }))]).toEqual(["b"]);
  });
  it("never mutates the previous selection", () => {
    const prev = new Set(["a"]);
    chipSelection(prev, "b", click({ metaKey: true }));
    expect([...prev]).toEqual(["a"]);
  });
});

describe("yearRuns", () => {
  it("groups consecutive years, newest first", () => {
    expect(yearRuns(["2015", "2016", "2018", "2020", "2019"])).toEqual([["2020", "2019", "2018"], ["2016", "2015"]]);
  });
  it("keeps a lone year as its own run, and nothing for nothing", () => {
    expect(yearRuns(new Set(["2001"]))).toEqual([["2001"]]);
    expect(yearRuns([])).toEqual([]);
  });
});

describe("speciesRowFacts", () => {
  it("reads the assessment year and whole years since", () => {
    const facts = speciesRowFacts(sp({ assessment_date: "2010-03-01" }));
    expect(facts.assessmentYear).toBe(2010);
    expect(facts.yearsSinceAssessment).toBeGreaterThanOrEqual(16);
  });
  it("has neither without an assessment date", () => {
    expect(speciesRowFacts(sp({ assessment_date: null }))).toMatchObject({ assessmentYear: null, yearsSinceAssessment: null });
  });
  it("takes the GBIF key from the list, else from the row's GBIF page, else none", () => {
    expect(speciesRowFacts(sp({ gbif_species_key: "ABC" }), "https://www.gbif.org/species/XYZ").gbifSpeciesKey).toBe("ABC");
    expect(speciesRowFacts(sp({ gbif_species_key: null }), "https://www.gbif.org/species/XYZ").gbifSpeciesKey).toBe("XYZ");
    expect(speciesRowFacts(sp({ gbif_species_key: null })).gbifSpeciesKey).toBeNull();
  });
  it("describes the species' own lineage for the suggested assessors", () => {
    const s = sp({ taxon_group: "mammals", class_name: "MAMMALIA", order_name: "CARNIVORA", family: "FELIDAE", countries: ["KE"] });
    expect(speciesRowFacts(s).candidateSpecies).toEqual({ taxonGroup: "mammals", scientificName: "Aus bus", className: "MAMMALIA", orderName: "CARNIVORA", family: "FELIDAE", countries: ["KE"] });
  });
});
