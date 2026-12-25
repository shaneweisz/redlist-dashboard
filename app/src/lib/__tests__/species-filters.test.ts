import { describe, it, expect } from "vitest";
import {
  nameSearchPredicate, yearRangeOf, YEAR_RANGES, matchesYearRanges, matchesAssessmentYears, assessmentCountBucket,
  matchesThreats, matchesCriteria, creditNames, creditPredicate, speciesFilter, type FilterAxis, type SpeciesFilters,
} from "../species-filters";
import { parseParams } from "../filter-params";
import { creditMatcher } from "../credit-match";
import type { RedListSpecies } from "@/hooks/useRedListSpeciesQuery";

const lion = { scientific_name: "Panthera leo", common_name: "Lion" };

describe("nameSearchPredicate", () => {
  it("matches the scientific name whatever the query's casing", () => {
    // `search=Panthera leo` is what the header search bar writes to the URL.
    expect(nameSearchPredicate("Panthera leo")(lion)).toBe(true);
    expect(nameSearchPredicate("panthera leo")(lion)).toBe(true);
    expect(nameSearchPredicate("PANTHERA")(lion)).toBe(true);
  });

  it("matches the common name, case-insensitively", () => {
    expect(nameSearchPredicate("LION")(lion)).toBe(true);
    expect(nameSearchPredicate("lio")(lion)).toBe(true);
  });

  it("matches a substring, not only a prefix", () => {
    expect(nameSearchPredicate("thera")(lion)).toBe(true);
  });

  it("rejects a name that contains neither", () => {
    expect(nameSearchPredicate("tigris")(lion)).toBe(false);
  });

  it("matches everything for an empty query", () => {
    expect(nameSearchPredicate("")(lion)).toBe(true);
  });

  it("copes with a species that has no common name", () => {
    expect(nameSearchPredicate("lion")({ scientific_name: "Panthera leo", common_name: null })).toBe(false);
    expect(nameSearchPredicate("leo")({ scientific_name: "Panthera leo" })).toBe(true);
  });
});

describe("yearRangeOf", () => {
  it("puts each boundary in the bar that starts there", () => {
    expect(yearRangeOf(0)).toBe("<1 year");
    expect(yearRangeOf(0.99)).toBe("<1 year");
    expect(yearRangeOf(1)).toBe("1-5 years");
    expect(yearRangeOf(4.99)).toBe("1-5 years");
    expect(yearRangeOf(5)).toBe("5-10 years");
    expect(yearRangeOf(10)).toBe("10-20 years");
    expect(yearRangeOf(19.99)).toBe("10-20 years");
    expect(yearRangeOf(20)).toBe("20+ years");
    expect(yearRangeOf(150)).toBe("20+ years");
  });

  it("counts an assessment dated after the data as under a year old", () => {
    expect(yearRangeOf(-0.2)).toBe("<1 year");
  });

  it("has no bar for an unparseable date", () => {
    expect(yearRangeOf(NaN)).toBe(null);
  });

  it("only ever answers with one of the chart's bars", () => {
    const bars = YEAR_RANGES.map((r) => r.range);
    for (const y of [0, 0.5, 1, 3, 5, 7, 10, 15, 20, 40]) expect(bars).toContain(yearRangeOf(y));
  });
});

const AS_OF = new Date("2026-12-03T00:00:00Z");

describe("matchesYearRanges", () => {
  it("matches everything with no bar selected, and nothing undated once one is", () => {
    expect(matchesYearRanges(null, new Set(), AS_OF)).toBe(true);
    expect(matchesYearRanges(null, new Set(["<1 year"]), AS_OF)).toBe(false);
  });

  it("counts the years to the sync date, by the chart's own bars", () => {
    expect(matchesYearRanges("2016-12-04", new Set(["5-10 years"]), AS_OF)).toBe(true);
    // Ten years to the day before the sync: the other side of the Outdated line.
    expect(matchesYearRanges("2016-12-02", new Set(["5-10 years"]), AS_OF)).toBe(false);
    expect(matchesYearRanges("2016-12-02", new Set(["10-20 years"]), AS_OF)).toBe(true);
    expect(matchesYearRanges("2000-01-01", new Set(["<1 year", "20+ years"]), AS_OF)).toBe(true);
  });
});

describe("matchesAssessmentYears", () => {
  it("matches the assessment's calendar year", () => {
    expect(matchesAssessmentYears("2019-06-30", new Set(["2019"]))).toBe(true);
    expect(matchesAssessmentYears("2019-06-30", new Set(["2018", "2020"]))).toBe(false);
    expect(matchesAssessmentYears(null, new Set(["2019"]))).toBe(false);
    expect(matchesAssessmentYears(null, new Set())).toBe(true);
  });

  it("reads the date's own year, and a month range as a triage box sets it", () => {
    // Local time would put a 1 January date in the year before, west of UTC.
    expect(matchesAssessmentYears("2019-01-01", new Set(["2019"]))).toBe(true);
    expect(matchesAssessmentYears("2016-03-15", new Set(["2014-03~2018-11"]))).toBe(true);
    expect(matchesAssessmentYears("2018-12-01", new Set(["2014-03~2018-11"]))).toBe(false);
    expect(matchesAssessmentYears("2018-12-01", new Set(["2014-03~2018-11", "2018"]))).toBe(true);
  });
});

describe("assessmentCountBucket", () => {
  it("is the count as a label, with the tail folded into 5+ and a missing count as 1", () => {
    expect([1, 2, 4, 5, 9].map(assessmentCountBucket)).toEqual(["1", "2", "4", "5+", "5+"]);
    expect(assessmentCountBucket(null)).toBe("1");
    expect(assessmentCountBucket(undefined)).toBe("1");
  });
});

describe("matchesThreats", () => {
  const cr = { category: "CR", threat_codes: ["11.1", "5.3.2"] };
  const lc = { category: "LC", threat_codes: ["11.1"] };

  it("is inert with nothing selected, whatever the scope", () => {
    expect(matchesThreats(lc, new Set(), "threatened")).toBe(true);
  });

  it("matches a code and everything under it, but not a longer number", () => {
    expect(matchesThreats(cr, new Set(["11"]), "all")).toBe(true);
    expect(matchesThreats(cr, new Set(["5.3"]), "all")).toBe(true);
    expect(matchesThreats(cr, new Set(["1"]), "all")).toBe(false);
    expect(matchesThreats(cr, new Set(["2", "5"]), "all")).toBe(true);
  });

  it("keeps only threatened species under the default scope", () => {
    expect(matchesThreats(lc, new Set(["11"]), "threatened")).toBe(false);
    expect(matchesThreats(lc, new Set(["11"]), "all")).toBe(true);
    expect(matchesThreats(cr, new Set(["11"]), "threatened")).toBe(true);
  });
});

describe("matchesCriteria", () => {
  it("matches a selected code or anything beneath it", () => {
    expect(matchesCriteria("B1ab(iii)+2ab(iii)", new Set(["B"]))).toBe(true);
    expect(matchesCriteria("B1ab(iii)+2ab(iii)", new Set(["B2b"]))).toBe(true);
    expect(matchesCriteria("B1ab(iii)+2ab(iii)", new Set(["B2c"]))).toBe(false);
    expect(matchesCriteria("B1ab(iii)", new Set(["A", "D"]))).toBe(false);
    expect(matchesCriteria(null, new Set(["A"]))).toBe(false);
    expect(matchesCriteria(null, new Set())).toBe(true);
  });
});

describe("creditPredicate", () => {
  const s = {
    latest_assessors: "Hoffmann, M. & Smith, J.A.", latest_reviewers: "Jones, B.", latest_facilitators: null,
    latest_contributors: null, latest_institutions: "Royal Botanic Gardens, Kew & IUCN",
  };

  it("reads each credit line's names", () => {
    expect(creditNames.assessors(s)).toEqual(["Hoffmann, M.", "Smith, J.A."]);
    expect(creditNames.facilitators(s)).toEqual([]);
    // Organisations: split on the ampersand alone, so a comma stays in the name.
    expect(creditNames.institutions(s)).toEqual(["Royal Botanic Gardens, Kew", "IUCN"]);
  });

  it("matches a case-insensitive substring of any name on the line", () => {
    expect(creditPredicate("assessors", new Set(["hoffmann"]))(s)).toBe(true);
    expect(creditPredicate("assessors", new Set(["Smith, J"]))(s)).toBe(true);
    expect(creditPredicate("assessors", new Set(["Jones"]))(s)).toBe(false);
    expect(creditPredicate("reviewers", new Set(["Nobody", "JONES"]))(s)).toBe(true);
    expect(creditPredicate("facilitators", new Set(["x"]))(s)).toBe(false);
    expect(creditPredicate("facilitators", new Set())(s)).toBe(true);
  });

  it("matches a full name exactly when the view's test knows it as one", () => {
    const other = { ...s, latest_assessors: "Pitman, N.C." };
    const picked = new Set(["Pitman, N."]);
    // Without the taxon's names every selection is a substring.
    expect(creditPredicate("assessors", picked)(other)).toBe(true);
    const test = creditMatcher(picked, new Set(["pitman, n.", "pitman, n.c."]));
    expect(creditPredicate("assessors", picked, test)(other)).toBe(false);
    expect(creditPredicate("assessors", picked, test)({ ...s, latest_assessors: "Pitman, N. & Smith, J.A." })).toBe(true);
    // No selection passes everything, whatever the test says.
    expect(creditPredicate("assessors", new Set(), () => false)(other)).toBe(true);
  });
});

describe("speciesFilter", () => {
  const species = (over: Partial<RedListSpecies>): RedListSpecies => ({
    species_key: "sis-1", sis_taxon_id: 1, assessment_id: 1, scientific_name: "Panthera leo", common_name: "Lion",
    family: "felidae", category: "VU", assessment_date: "2015-05-06", year_published: "2016", population_trend: "Decreasing",
    countries: ["KE", "TZ"], class_name: "mammalia", order_name: "carnivora", taxon_group: "mammals", taxon_id: "mammals",
    described_year: null, gbif_species_key: "X", gbif_georeferenced_records_count: 500, gbif_georeferenced_records_since_assessment: 50,
    gbif_all_records_count: 5000, gbif_all_records_since_assessment: 400,
    latest_assessors: "Bauer, H. & Packer, C.", latest_reviewers: "Hoffmann, M.", latest_facilitators: null, latest_contributors: null,
    latest_institutions: null, previous_assessments: [], systems: ["Terrestrial"], growth_forms: [], movement_pattern: "Not a Migrant",
    possibly_extinct: false, possibly_extinct_in_the_wild: false, criteria: "A2abcd", threat_codes: ["5.1.1", "2.3"],
    habitat_codes: ["1.5:R:S:1", "2.1:R:S:-"], assessment_count: 6, match_case: "same", specialist_group: "ssc-cat", ...over,
  } as RedListSpecies);
  const lion = species({});
  const none: ReadonlySet<FilterAxis> = new Set();
  const filter = (qs: string, matchesTriage?: (s: RedListSpecies) => boolean) =>
    speciesFilter(parseParams(qs), { asOf: AS_OF, gbifChartKey: "total.all", matchesTriage });

  it("leaves out the triage's own GBIF selection only when asked to (triageGbif)", () => {
    const f = speciesFilter(parseParams("?gbifTotal=0&gbifNew=1-10"), { asOf: AS_OF, gbifChartKey: "new.all", triageGbifKey: "total.all" });
    const few = species({ gbif_all_records_since_assessment: 5 });
    expect(f.matches(few, none)).toBe(false);
    expect(f.matches(few, new Set<FilterAxis>(["triageGbif"]))).toBe(true);
    // The other selection still holds; and the chart's own skip wins over the triage's.
    expect(f.matches(lion, new Set<FilterAxis>(["triageGbif"]))).toBe(false);
    expect(f.matches(few, new Set<FilterAxis>(["obs", "triageGbif"]))).toBe(false);
  });

  it("matches credits by the view's name tests when given", () => {
    const f = speciesFilter(parseParams("?assessors=Bauer"), {
      asOf: AS_OF, gbifChartKey: "total.all", creditTests: { assessors: (name) => name === "Nobody" },
    });
    expect(f.matches(lion, none)).toBe(false);
    expect(f.credit.assessors(lion)).toBe(false);
    expect(f.matches(lion, new Set<FilterAxis>(["assessors"]))).toBe(true);
  });

  it("keeps every species with no filter set", () => {
    expect(filter("").matches(lion, none)).toBe(true);
    expect(filter("").matches(species({ category: "NE", assessment_date: null, criteria: null, threat_codes: [], habitat_codes: [] }), none)).toBe(true);
  });

  // One URL per axis that the lion passes, one it fails: the filter applies
  // the axis, and skipping the axis lets the failing species through.
  const AXES: [FilterAxis, pass: string, fail: string][] = [
    ["search", "?search=PANTHERA", "?search=tigris"],
    ["categories", "?categories=VU,EN", "?categories=CR"],
    ["countries", "?countries=KE", "?countries=BR"],
    ["years", "?years=10-20+years", "?years=%3C1+year"],
    ["assessmentYears", "?assessmentYears=2015", "?assessmentYears=2016"],
    ["obs", "?gbifTotal=1K-10K", "?gbifTotal=0"],
    ["assessmentCounts", "?assessmentCounts=5%2B", "?assessmentCounts=1"],
    ["systems", "?systems=Terrestrial,Marine", "?systems=Marine"],
    ["trends", "?trends=Decreasing", "?trends=Stable"],
    ["movement", "?movement=Not+a+Migrant", "?movement=Full+Migrant"],
    ["threats", "?threats=5", "?threats=11"],
    ["criteria", "?criteria=A2", "?criteria=B"],
    ["habitat", "?habitat=1", "?habitat=9"],
    ["endemics", "", "?endemics=1"],
    ["growthForms", "", "?growthForms=Tree"],
    ["specialistGroups", "?specialistGroups=ssc-cat,ssc-canid", "?specialistGroups=ssc-canid"],
    ["assessors", "?assessors=packer", "?assessors=Nobody"],
    ["reviewers", "?reviewers=Hoffmann", "?reviewers=Nobody"],
    ["facilitators", "", "?facilitators=Nobody"],
    ["contributors", "", "?contributors=Nobody"],
    ["institutions", "", "?institutions=Nobody"],
    ["revision", "?match=same", "?match=flagged"],
  ];

  it.each(AXES)("%s: applies the filter, and leaves it out when skipped", (axis, pass, fail) => {
    expect(filter(pass).matches(lion, none), pass).toBe(true);
    expect(filter(fail).matches(lion, none), fail).toBe(false);
    expect(filter(fail).matches(lion, new Set([axis])), `${fail} skipping ${axis}`).toBe(true);
    // Skipping some other axis does not let it through.
    const other: FilterAxis = axis === "search" ? "categories" : "search";
    expect(filter(fail).matches(lion, new Set([other]))).toBe(false);
  });

  it("covers every axis but the triage selection in the table above", () => {
    const all: FilterAxis[] = ["search", "categories", "countries", "years", "assessmentYears", "obs", "assessmentCounts",
      "systems", "trends", "movement", "threats", "criteria", "habitat", "endemics", "growthForms", "specialistGroups", "assessors", "reviewers",
      "facilitators", "contributors", "institutions", "revision", "priority"];
    expect([...AXES.map(([a]) => a), "priority"].sort()).toEqual([...all].sort());
    // "checklist" has its own test below: it applies to Not Evaluated species only, and the lion is assessed.
  });

  it("endemics: one country, or one area shared between countries, but not the same countries from several areas", () => {
    const f = filter("?endemics=1");
    expect(f.matches(species({ countries: ["MG"] }), none)).toBe(true);
    expect(f.matches(species({ countries: ["BN", "ID", "MY"], native_one_area: true }), none)).toBe(true);
    expect(f.matches(species({ countries: ["BN", "ID", "MY"], native_one_area: false }), none)).toBe(false);
    expect(f.matches(species({ countries: [] }), none)).toBe(false);
  });

  it("specialistGroups: a species with no group matches no pick", () => {
    expect(filter("?specialistGroups=ssc-cat").matches(species({ specialist_group: null }), none)).toBe(false);
  });

  it("applies the triage selection the view hands it, unless skipped", () => {
    const f = filter("", (s) => s.species_key === "sis-2");
    expect(f.matches(lion, none)).toBe(false);
    expect(f.matches(lion, new Set<FilterAxis>(["priority"]))).toBe(true);
    expect(f.matches(species({ species_key: "sis-2" }), none)).toBe(true);
  });

  it("checklist: filters Not Evaluated species by their CoL checklist, leaves assessed ones alone, and is left out when skipped", () => {
    const ne = species({ category: "NE", assessment_date: null, col_source: "1130" });
    expect(filter("?checklist=1130,2144").matches(ne, none)).toBe(true);
    expect(filter("?checklist=2144").matches(ne, none)).toBe(false);
    expect(filter("?checklist=2144").matches(ne, new Set<FilterAxis>(["checklist"]))).toBe(true);
    expect(filter("?checklist=2144").matches(species({ col_source: "1130" }), none)).toBe(true);
  });

  it("does not apply the year filters to a species that has never been assessed", () => {
    const ne = species({ category: "NE", assessment_date: null });
    expect(filter("?years=10-20+years&assessmentYears=2015").matches(ne, none)).toBe(true);
  });

  it("skipping the GBIF chart's axis leaves out only the chart's own selection", () => {
    // Total (all) fails, Total (georeferenced) passes; the chart shows Total (all).
    const f = filter("?gbifTotal=0&gbifTotalGeo=101-1K");
    expect(f.matches(lion, none)).toBe(false);
    expect(f.matches(lion, new Set<FilterAxis>(["obs"]))).toBe(true);
    // The other selections still hold when the chart's own is skipped.
    const g = filter("?gbifTotal=1K-10K&gbifTotalGeo=0");
    expect(g.matches(lion, new Set<FilterAxis>(["obs"]))).toBe(false);
  });

  it("the threats scope narrows only once a threat is selected", () => {
    const lc = species({ category: "LC" });
    expect(filter("").matches(lc, none)).toBe(true);
    expect(filter("?threats=5").matches(lc, none)).toBe(false);
    expect(filter("?threats=5&threatsScope=all").matches(lc, none)).toBe(true);
  });

  it("exposes each credit filter on its own, for the credits chart", () => {
    const f = filter("?assessors=Nobody&reviewers=Hoffmann");
    expect(f.credit.assessors(lion)).toBe(false);
    expect(f.credit.reviewers(lion)).toBe(true);
    expect(f.credit.institutions(lion)).toBe(true);
  });

  it("reads only the fields it declares", () => {
    // The whole URL state is a valid `filters`; so is just the declared subset.
    const state = parseParams("?categories=CR&species=sis-1&sort=category");
    const subset: SpeciesFilters = state;
    expect(speciesFilter(subset, { asOf: AS_OF, gbifChartKey: "total.all" }).matches(lion, none)).toBe(false);
  });
});
