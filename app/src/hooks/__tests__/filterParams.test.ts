import { emptyGbifRanges } from "@/lib/gbif-records";
import { emptyLiteratureRanges } from "@/lib/literature";
import { describe, it, expect } from "vitest";
import { clearAllStep, openPlaceStep, placeRule, placeViewStep } from "@/lib/filter-params";
import type { PlaceFilter } from "@/lib/place";
import { parseParams, buildQs, mergeParamsIntoSearch, OWN_PARAM_NAMES, SPECIES_SCOPED_RESET, scopeAppliesTo, clearedFilters, viewSwitchReset, VIEW_SWITCH_KEEPS, filterKey, FILTER_SCHEMA, dashboardHref, serializeBreakdown, taxaSelectionForNode, taxaSelectionForToken, type FilterState } from "../useFilterParams";
import { ALL_HABITAT_SEASONS, ALL_HABITAT_IMPORTANCE, ALL_HABITAT_SUITABILITY } from "../../lib/habitat-filter";

describe("parseParams", () => {
  it("defaults viewMode to reassessments", () => {
    const result = parseParams("");
    expect(result.viewMode).toBe("reassessments");
  });

  it("parses view=new-assessments", () => {
    const result = parseParams("?view=new-assessments");
    expect(result.viewMode).toBe("new-assessments");
  });

  it("defaults unknown view values to reassessments", () => {
    const result = parseParams("?view=unknown");
    expect(result.viewMode).toBe("reassessments");
  });

  it("returns empty sets for empty search string", () => {
    const result = parseParams("");
    expect(result.taxa.size).toBe(0);
    expect(result.categories.size).toBe(0);
    expect(result.yearRanges.size).toBe(0);
    expect(result.countries.size).toBe(0);
    expect(result.search).toBe("");
    expect(result.sortField).toBe(null);
    expect(result.sortDirection).toBe("desc");
  });

  it("parses taxa from comma-separated list", () => {
    const result = parseParams("?taxa=mammals,birds");
    expect(result.taxa).toEqual(new Set(["mammals", "birds"]));
  });

  it("maps legacy vertebrate taxa IDs to current root ids (back-compat for old URLs)", () => {
    const result = parseParams("?taxa=mammalia,aves,reptilia,amphibia");
    expect(result.taxa).toEqual(new Set(["mammals", "birds", "reptiles", "amphibians"]));
    expect(result.subgroups.size).toBe(0);
  });

  it("expands legacy invertebrate taxa tokens to invertebrates + sub-group", () => {
    // arachnida/mollusca/crustacea map to groups stored under `invertebrates`, so a
    // single flat token expands to the root + its sub-group node.
    const result = parseParams("?taxa=arachnida,mollusca,crustacea");
    expect(result.taxa).toEqual(new Set(["invertebrates"]));
    expect(result.subgroups).toEqual(new Set(["inv-arachnids", "inv-molluscs", "inv-crustaceans"]));
  });

  it("dedupes roots, expands group tokens, and passes unknown tokens through", () => {
    // "beetles" was a static sub-node of Insects before Phase 8 retired it for
    // live order-level drilldown (dynamic-taxon.ts) — it no longer resolves to
    // a real node, so (like "unknownthing") it now passes through unexpanded
    // rather than 404ing; this is the accepted tradeoff for old shared/
    // bookmarked URLs referencing a retired static id.
    const result = parseParams("?taxa=mammalia,mammals,insecta,beetles,unknownthing");
    expect(result.taxa).toEqual(new Set(["mammals", "invertebrates", "beetles", "unknownthing"]));
    expect(result.subgroups).toEqual(new Set(["inv-insects"]));
  });

  it("expands a single flat group token (corals → invertebrates + inv-corals)", () => {
    const result = parseParams("?taxa=corals");
    expect(result.taxa).toEqual(new Set(["invertebrates"]));
    expect(result.subgroups).toEqual(new Set(["inv-corals"]));
  });

  it("maps legacy IDs in the subgroups param too", () => {
    const result = parseParams("?subgroups=mollusca,arachnida");
    expect(result.subgroups).toEqual(new Set(["molluscs", "arachnids"]));
  });

  it("maps legacy prefixed virtual-node IDs (e.g. inv-crustacea → inv-crustaceans)", () => {
    const result = parseParams("?taxa=invertebrates&subgroups=inv-crustacea,inv-mollusca,inv-arachnida");
    expect(result.taxa).toEqual(new Set(["invertebrates"])); // virtual root unchanged
    expect(result.subgroups).toEqual(new Set(["inv-crustaceans", "inv-molluscs", "inv-arachnids"]));
  });

  it("canonicalizes the base of a prefixed ID while preserving the prefix (inv-insecta → inv-insects); non-aliased pass through", () => {
    const result = parseParams("?subgroups=inv-insecta,inv-beetles");
    expect(result.subgroups).toEqual(new Set(["inv-insects", "inv-beetles"]));
  });

  it("parses categories", () => {
    const result = parseParams("?categories=CR,EN,VU");
    expect(result.categories).toEqual(new Set(["CR", "EN", "VU"]));
  });

  it("parses year ranges", () => {
    const result = parseParams("?years=%3C1+year,11-20+years");
    expect(result.yearRanges).toEqual(new Set(["<1 year", "11-20 years"]));
  });

  it("parses assessment years", () => {
    const result = parseParams("?assessmentYears=2023,2024");
    expect(result.assessmentYears).toEqual(new Set(["2023", "2024"]));
  });

  it("defaults assessmentYears to empty set when absent", () => {
    const result = parseParams("");
    expect(result.assessmentYears.size).toBe(0);
  });

  it("parses countries", () => {
    const result = parseParams("?countries=ZA,KE");
    expect(result.countries).toEqual(new Set(["ZA", "KE"]));
  });

  it("parses search term", () => {
    const result = parseParams("?search=elephant+shrew");
    expect(result.search).toBe("elephant shrew");
  });

  it("parses sort=totalGbif", () => {
    const result = parseParams("?sort=totalGbif");
    expect(result.sortField).toBe("totalGbif");
  });

  it("parses sort=newGbif", () => {
    const result = parseParams("?sort=newGbif");
    expect(result.sortField).toBe("newGbif");
  });

  it("parses sort=category", () => {
    const result = parseParams("?sort=category");
    expect(result.sortField).toBe("category");
  });

  it("parses sort=year", () => {
    const result = parseParams("?sort=year");
    expect(result.sortField).toBe("year");
  });

  it("defaults unknown sort values to null", () => {
    const result = parseParams("?sort=unknown");
    expect(result.sortField).toBe(null);
  });

  it("parses sort direction", () => {
    const result = parseParams("?dir=asc");
    expect(result.sortDirection).toBe("asc");
  });

  it("defaults sort direction to desc", () => {
    const result = parseParams("?dir=invalid");
    expect(result.sortDirection).toBe("desc");
  });

  it("parses a complex URL with multiple params", () => {
    const result = parseParams(
      "?taxa=mammals&categories=CR,EN&years=11-20+years&search=shrew&sort=year&dir=asc"
    );
    expect(result.taxa).toEqual(new Set(["mammals"]));
    expect(result.categories).toEqual(new Set(["CR", "EN"]));
    expect(result.yearRanges).toEqual(new Set(["11-20 years"]));
    expect(result.search).toBe("shrew");
    expect(result.sortField).toBe("year");
    expect(result.sortDirection).toBe("asc");
  });

  it("filters out empty strings from comma-split", () => {
    const result = parseParams("?taxa=,mammals,,birds,");
    expect(result.taxa).toEqual(new Set(["mammals", "birds"]));
  });

  it("parses single subgroup", () => {
    const result = parseParams("?subgroups=sharks-rays");
    expect(result.subgroups).toEqual(new Set(["sharks-rays"]));
  });

  it("parses multiple subgroups", () => {
    const result = parseParams("?subgroups=sharks-rays,ray-finned-fishes");
    expect(result.subgroups).toEqual(new Set(["sharks-rays", "ray-finned-fishes"]));
  });

  it("defaults subgroups to empty set when absent", () => {
    const result = parseParams("?taxa=fishes");
    expect(result.subgroups.size).toBe(0);
  });

  it("parses subgroups with other params", () => {
    const result = parseParams("?taxa=fishes&subgroups=ray-finned-fishes&categories=CR");
    expect(result.taxa).toEqual(new Set(["fishes"]));
    expect(result.subgroups).toEqual(new Set(["ray-finned-fishes"]));
    expect(result.categories).toEqual(new Set(["CR"]));
  });

  it("parses species param", () => {
    const result = parseParams("?species=sis-176168");
    expect(result.species).toBe("sis-176168");
  });

  it("defaults species to null when absent", () => {
    const result = parseParams("");
    expect(result.species).toBe(null);
  });

  it("parses tab param", () => {
    const result = parseParams("?species=sis-176168&tab=assessors");
    expect(result.tab).toBe("assessors");
  });

  it("defaults tab to null when absent", () => {
    const result = parseParams("");
    expect(result.tab).toBe(null);
  });

  it("parses the Outdated filter", () => {
    expect(parseParams("?outdated=yes").outdated).toBe("yes");
    expect(parseParams("?outdated=no").outdated).toBe("no");
  });

  it("defaults the Outdated filter to null when absent / invalid", () => {
    expect(parseParams("").outdated).toBe(null);
    expect(parseParams("?outdated=maybe").outdated).toBe(null);
  });

  // The agent-link bounds were removed; an old link carrying them still opens.
  it("ignores the retired minObs/minAssessmentYear-style bounds", () => {
    const result = parseParams("?taxa=mammals&minObs=100&maxAssessmentYear=2020");
    expect(result.taxa).toEqual(new Set(["mammals"]));
    expect("minObs" in result).toBe(false);
  });

  // The Threats chart's scope: threatened-only is the DEFAULT (IUCN's threat
  // coding is only reliable for CR/EN/VU), so the param is only ever present in
  // the URL for the opt-out — an old link with no param must land on the default.
  it("defaults threatsScope to threatened", () => {
    expect(parseParams("").threatsScope).toBe("threatened");
    expect(parseParams("?threats=11").threatsScope).toBe("threatened");
  });

  it("parses threatsScope=all, and treats an unrecognised value as the default", () => {
    expect(parseParams("?threatsScope=all").threatsScope).toBe("all");
    expect(parseParams("?threatsScope=nonsense").threatsScope).toBe("threatened");
  });

  it("expands a region param into its country codes (no separate region state)", () => {
    const result = parseParams("?region=Sub-Saharan+Africa");
    expect(result.countries.size).toBeGreaterThan(0);
  });

  it("unions region countries with an explicit countries param", () => {
    const result = parseParams("?countries=ZA&region=Europe");
    expect(result.countries.has("ZA")).toBe(true);
    expect(result.countries.size).toBeGreaterThan(1);
  });
});

describe("buildQs", () => {
  const emptyState = {
    viewMode: "reassessments" as const,
    taxa: new Set<string>(),
    categories: new Set<string>(),
    yearRanges: new Set<string>(),
    assessmentYears: new Set<string>(),
    describedYears: new Set<string>(),
    countries: new Set<string>(),
    gbifRanges: emptyGbifRanges(),
    assessmentCounts: new Set<string>(),
    systems: new Set<string>(),
    populationTrends: new Set<string>(),
    movementPatterns: new Set<string>(),
    threats: new Set<string>(),
    criteria: new Set<string>(),
    habitat: new Set<string>(),
    habitatBreadth: null,
    habitatImportance: new Set<string>(ALL_HABITAT_IMPORTANCE),
    habitatSeasons: new Set<string>(ALL_HABITAT_SEASONS),
    habitatSuitability: new Set<string>(ALL_HABITAT_SUITABILITY),
    endemicsOnly: false,
    growthForms: new Set<string>(),
    assessors: new Set<string>(),
    reviewers: new Set<string>(),
    facilitators: new Set<string>(),
    contributors: new Set<string>(),
    institutions: new Set<string>(),
    search: "",
    subgroups: new Set<string>(),
    sortField: null as "year" | "category" | "totalGbif" | "newGbif" | "pctNewGbif" | null,
    sortField2: null as "year" | "category" | "totalGbif" | "newGbif" | "pctNewGbif" | null,
    sortDirection2: "desc" as const,
    sortDirection: "desc" as const,
    species: null as string | null,
    tab: null as "gbif" | "literature" | "redlist" | "wikipedia" | "cites" | "assessors" | null,
  };

  it("omits view param for reassessments (default)", () => {
    expect(buildQs(emptyState)).toBe("");
  });

  it("includes view=new-assessments", () => {
    const qs = buildQs({ ...emptyState, viewMode: "new-assessments" });
    const params = new URLSearchParams(qs);
    expect(params.get("view")).toBe("new-assessments");
  });

  it("returns empty string for default state", () => {
    expect(buildQs(emptyState)).toBe("");
  });

  // Only the opt-out is written: "threatened" is the default, so writing it would
  // put a param in every URL that says nothing, and (worse) a shared link would
  // pin the scope it happened to have rather than following the default.
  it("omits threatsScope for the default (threatened) scope, writes it for all", () => {
    expect(buildQs({ ...emptyState, threats: new Set(["11"]), threatsScope: "threatened" as const }))
      .not.toContain("threatsScope");
    expect(buildQs({ ...emptyState, threats: new Set(["11"]), threatsScope: "all" as const }))
      .toContain("threatsScope=all");
  });

  it("includes taxa when set", () => {
    const qs = buildQs({ ...emptyState, taxa: new Set(["mammals", "birds"]) });
    expect(qs).toContain("taxa=");
    // Both values present (order may vary)
    const params = new URLSearchParams(qs);
    const taxa = params.get("taxa")!.split(",");
    expect(taxa).toContain("mammals");
    expect(taxa).toContain("birds");
  });

  it("includes categories", () => {
    const qs = buildQs({ ...emptyState, categories: new Set(["CR", "EN"]) });
    const params = new URLSearchParams(qs);
    const cats = params.get("categories")!.split(",");
    expect(cats).toContain("CR");
    expect(cats).toContain("EN");
  });

  it("includes year ranges", () => {
    const qs = buildQs({ ...emptyState, yearRanges: new Set(["<1 year"]) });
    const params = new URLSearchParams(qs);
    expect(params.get("years")).toBe("<1 year");
  });

  it("includes assessment years", () => {
    const qs = buildQs({ ...emptyState, assessmentYears: new Set(["2023", "2024"]) });
    const params = new URLSearchParams(qs);
    const years = params.get("assessmentYears")!.split(",");
    expect(years).toContain("2023");
    expect(years).toContain("2024");
  });

  it("omits assessmentYears when empty", () => {
    const qs = buildQs({ ...emptyState, assessmentYears: new Set() });
    const params = new URLSearchParams(qs);
    expect(params.has("assessmentYears")).toBe(false);
  });

  it("includes search", () => {
    const qs = buildQs({ ...emptyState, search: "elephant" });
    const params = new URLSearchParams(qs);
    expect(params.get("search")).toBe("elephant");
  });

  it("round-trips the endemics-only filter", () => {
    const qs = buildQs({ ...emptyState, endemicsOnly: true });
    expect(new URLSearchParams(qs).get("endemics")).toBe("1");
    expect(parseParams(qs).endemicsOnly).toBe(true);
  });

  it("omits endemics when false", () => {
    const qs = buildQs({ ...emptyState, endemicsOnly: false });
    expect(new URLSearchParams(qs).has("endemics")).toBe(false);
  });

  it("collapses a sub-group into the flat taxa token (no subgroups param)", () => {
    const qs = buildQs({ ...emptyState, subgroups: new Set(["sharks-rays"]) });
    const params = new URLSearchParams(qs);
    expect(params.get("taxa")).toBe("sharks-rays");
    expect(params.has("subgroups")).toBe(false);
  });

  it("collapses multiple sub-groups into the flat taxa list", () => {
    const qs = buildQs({ ...emptyState, subgroups: new Set(["sharks-rays", "ray-finned-fishes"]) });
    const params = new URLSearchParams(qs);
    const t = params.get("taxa")!.split(",");
    expect(t).toContain("sharks-rays");
    expect(t).toContain("ray-finned-fishes");
    expect(params.has("subgroups")).toBe(false);
  });

  it("collapses root + sub-group to a single flat token (invertebrates + inv-corals → corals)", () => {
    const qs = buildQs({ ...emptyState, taxa: new Set(["invertebrates"]), subgroups: new Set(["inv-corals"]) });
    const params = new URLSearchParams(qs);
    expect(params.get("taxa")).toBe("corals");
    expect(params.has("subgroups")).toBe(false);
  });

  it("omits subgroups when empty", () => {
    const qs = buildQs({ ...emptyState, subgroups: new Set() });
    expect(qs).toBe("");
  });

  it("omits sort param for null sortField (default)", () => {
    const qs = buildQs({ ...emptyState, sortField: null });
    expect(qs).toBe("");
  });

  it("omits sort param for year sortField (same as default)", () => {
    const qs = buildQs({ ...emptyState, sortField: "year" });
    expect(qs).toBe("");
  });

  it("writes sort=year while a text search is on, where best match is the default", () => {
    expect(new URLSearchParams(buildQs({ ...emptyState, text: "chytrid", sortField: "year" })).get("sort")).toBe("year");
    expect(new URLSearchParams(buildQs({ ...emptyState, text: "chytrid", sortField: null })).get("sort")).toBeNull();
    expect(parseParams("?text=chytrid&sort=year").sortField).toBe("year");
  });

  it("never writes best match, the search's default, or reads it back", () => {
    expect(new URLSearchParams(buildQs({ ...emptyState, text: "chytrid", sortField: "relevance" })).get("sort")).toBeNull();
    expect(new URLSearchParams(buildQs({ ...emptyState, text: "chytrid", sortField: "category", sortField2: "relevance" })).get("sort2")).toBeNull();
    expect(parseParams("?sort=relevance").sortField).toBeNull();
  });

  it("writes sort=category", () => {
    const qs = buildQs({ ...emptyState, sortField: "category" });
    const params = new URLSearchParams(qs);
    expect(params.get("sort")).toBe("category");
  });

  it("writes sort=totalGbif when explicitly set", () => {
    const qs = buildQs({ ...emptyState, sortField: "totalGbif" });
    const params = new URLSearchParams(qs);
    expect(params.get("sort")).toBe("totalGbif");
  });

  it("writes sort=newGbif when explicitly set", () => {
    const qs = buildQs({ ...emptyState, sortField: "newGbif" });
    const params = new URLSearchParams(qs);
    expect(params.get("sort")).toBe("newGbif");
  });

  it("writes dir=asc for non-default direction", () => {
    const qs = buildQs({ ...emptyState, sortDirection: "asc" });
    const params = new URLSearchParams(qs);
    expect(params.get("dir")).toBe("asc");
  });

  it("omits dir=desc for category sort (desc is default)", () => {
    const qs = buildQs({ ...emptyState, sortField: "category", sortDirection: "desc" });
    const params = new URLSearchParams(qs);
    expect(params.get("sort")).toBe("category");
    expect(params.has("dir")).toBe(false);
  });

  // Facilitator names carry commas ("Rutherford, C.A."), so the multi-select
  // delimiter is a pipe — same as assessors/reviewers.
  it("round-trips contributors and institutions through the pipe-delimited param", () => {
    const qs = buildQs({ ...emptyState, contributors: new Set(["Hines, H."]), institutions: new Set(["Royal Botanic Gardens, Kew", "NatureServe"]) });
    const p = new URLSearchParams(qs);
    expect(p.get("contributors")).toBe("Hines, H.");
    // Pipe-delimited, so a comma inside an institution name survives the round trip.
    expect(p.get("institutions")).toBe("Royal Botanic Gardens, Kew|NatureServe");
    expect([...parseParams(qs).contributors]).toEqual(["Hines, H."]);
    expect([...parseParams(qs).institutions]).toEqual(["Royal Botanic Gardens, Kew", "NatureServe"]);
  });

  it("round-trips facilitators through the pipe-delimited param", () => {
    const qs = buildQs({ ...emptyState, facilitators: new Set(["Rutherford, C.A.", "Hermes, C."]) });
    expect(new URLSearchParams(qs).get("facilitators")).toBe("Rutherford, C.A.|Hermes, C.");
    // buildQs already returns the leading "?", so qs is a complete query string.
    expect([...parseParams(qs).facilitators]).toEqual(["Rutherford, C.A.", "Hermes, C."]);
  });

  // Secondary sort — shift/cmd-click a second column header.
  it("round-trips a secondary sort through sort2/dir2", () => {
    const qs = buildQs({ ...emptyState, sortField: "year", sortDirection: "desc", sortField2: "newGbif", sortDirection2: "asc" });
    const p = new URLSearchParams(qs);
    expect(p.get("sort2")).toBe("newGbif");
    expect(p.get("dir2")).toBe("asc");
    const parsed = parseParams(qs);
    expect(parsed.sortField2).toBe("newGbif");
    expect(parsed.sortDirection2).toBe("asc");
  });

  it("omits dir2 when the secondary is the default desc", () => {
    const qs = buildQs({ ...emptyState, sortField: "category", sortField2: "newGbif", sortDirection2: "desc" });
    const p = new URLSearchParams(qs);
    expect(p.get("sort2")).toBe("newGbif");
    expect(p.has("dir2")).toBe(false);
  });

  it("omits a secondary that duplicates the primary — it would be a no-op tiebreaker", () => {
    const qs = buildQs({ ...emptyState, sortField: "newGbif", sortField2: "newGbif" });
    expect(new URLSearchParams(qs).has("sort2")).toBe(false);
  });

  it("omits a secondary that duplicates the implicit default primary (year)", () => {
    const qs = buildQs({ ...emptyState, sortField: null, sortField2: "year" });
    expect(new URLSearchParams(qs).has("sort2")).toBe(false);
  });

  it("ignores an unrecognised sort2 rather than trusting the URL", () => {
    expect(parseParams("?sort2=notAColumn").sortField2).toBeNull();
  });

  it("includes species when set", () => {
    const qs = buildQs({ ...emptyState, species: "sis-176168", tab: "gbif" });
    const params = new URLSearchParams(qs);
    expect(params.get("species")).toBe("sis-176168");
    // The namespace separator must survive URL encoding unmangled — see species-row-key.
    expect(qs).toContain("species=sis-176168");
  });

  it("omits species when null", () => {
    const qs = buildQs({ ...emptyState, species: null, tab: null });
    expect(qs).toBe("");
  });

  it("includes tab when species set and tab is non-default", () => {
    const qs = buildQs({ ...emptyState, species: "sis-176168", tab: "assessors" });
    const params = new URLSearchParams(qs);
    expect(params.get("tab")).toBe("assessors");
  });

  it("omits tab when it is GBIF (the default), and names Taxonomy", () => {
    expect(new URLSearchParams(buildQs({ ...emptyState, species: "sis-176168", tab: "gbif" })).has("tab")).toBe(false);
    expect(new URLSearchParams(buildQs({ ...emptyState, species: "sis-176168", tab: "col" })).get("tab")).toBe("col");
  });

  it("includes the Outdated filter when set", () => {
    const qs = buildQs({ ...emptyState, outdated: "yes" });
    expect(new URLSearchParams(qs).get("outdated")).toBe("yes");
  });

  it("omits the Outdated filter when null", () => {
    expect(buildQs({ ...emptyState, outdated: null })).toBe("");
  });

  it("round-trips the Outdated filter through parseParams", () => {
    const qs = buildQs({ ...emptyState, taxa: new Set(["mammals"]), outdated: "no" });
    expect(parseParams(qs).outdated).toBe("no");
  });
});

describe("parseParams ↔ buildQs round-trip", () => {
  it("round-trips a complex state", () => {
    const original = {
      viewMode: "reassessments" as const,
      taxa: new Set(["mammals"]),
      subgroups: new Set<string>(),
      categories: new Set(["CR", "EN"]),
      yearRanges: new Set(["11-20 years"]),
      assessmentYears: new Set(["2023", "2024"]),
      describedYears: new Set<string>(),
      countries: new Set(["ZA"]),
      gbifRanges: emptyGbifRanges(),
      assessmentCounts: new Set<string>(),
      systems: new Set<string>(),
      populationTrends: new Set<string>(),
      movementPatterns: new Set<string>(),
      threats: new Set<string>(),
      criteria: new Set<string>(),
      habitat: new Set<string>(),
      habitatBreadth: null,
      habitatImportance: new Set<string>(ALL_HABITAT_IMPORTANCE),
      habitatSeasons: new Set<string>(ALL_HABITAT_SEASONS),
      habitatSuitability: new Set<string>(ALL_HABITAT_SUITABILITY),
      endemicsOnly: false,
      growthForms: new Set<string>(),
      assessors: new Set<string>(),
      reviewers: new Set<string>(),
      facilitators: new Set<string>(),
      contributors: new Set<string>(),
      institutions: new Set<string>(),
      search: "shrew",
      sortField: "category" as const,
      sortDirection: "asc" as const,
      sortField2: "newGbif" as const,
      sortDirection2: "desc" as const,
      species: null,
      tab: null,
    };

    const qs = buildQs(original);
    const parsed = parseParams(qs);

    expect(parsed.taxa).toEqual(original.taxa);
    expect(parsed.categories).toEqual(original.categories);
    expect(parsed.yearRanges).toEqual(original.yearRanges);
    expect(parsed.assessmentYears).toEqual(original.assessmentYears);
    expect(parsed.countries).toEqual(original.countries);
    expect(parsed.search).toBe(original.search);
    expect(parsed.sortField).toBe(original.sortField);
    expect(parsed.sortDirection).toBe(original.sortDirection);
  });

  it("round-trips empty/default state", () => {
    const original = {
      viewMode: "reassessments" as const,
      taxa: new Set<string>(),
      subgroups: new Set<string>(),
      categories: new Set<string>(),
      yearRanges: new Set<string>(),
      assessmentYears: new Set<string>(),
      describedYears: new Set<string>(),
      countries: new Set<string>(),
      gbifRanges: emptyGbifRanges(),
      assessmentCounts: new Set<string>(),
      systems: new Set<string>(),
      populationTrends: new Set<string>(),
      movementPatterns: new Set<string>(),
      threats: new Set<string>(),
      criteria: new Set<string>(),
      habitat: new Set<string>(),
      habitatBreadth: null,
      habitatImportance: new Set<string>(ALL_HABITAT_IMPORTANCE),
      habitatSeasons: new Set<string>(ALL_HABITAT_SEASONS),
      habitatSuitability: new Set<string>(ALL_HABITAT_SUITABILITY),
      endemicsOnly: false,
      growthForms: new Set<string>(),
      assessors: new Set<string>(),
      reviewers: new Set<string>(),
      facilitators: new Set<string>(),
      contributors: new Set<string>(),
      institutions: new Set<string>(),
      search: "",
      sortField: null as "year" | "category" | "totalGbif" | "newGbif" | "pctNewGbif" | null,
    sortField2: null as "year" | "category" | "totalGbif" | "newGbif" | "pctNewGbif" | null,
    sortDirection2: "desc" as const,
      sortDirection: "desc" as const,
      species: null as string | null,
      tab: null as "gbif" | "literature" | "redlist" | "wikipedia" | "cites" | "assessors" | null,
    };

    const qs = buildQs(original);
    const parsed = parseParams(qs);

    expect(parsed.taxa.size).toBe(0);
    expect(parsed.categories.size).toBe(0);
    expect(parsed.search).toBe("");
    expect(parsed.sortField).toBe(null);
    expect(parsed.sortDirection).toBe("desc");
  });

  const baseHabitatDefaultsState = {
    viewMode: "reassessments" as const,
    taxa: new Set<string>(),
    subgroups: new Set<string>(),
    categories: new Set<string>(),
    yearRanges: new Set<string>(),
    assessmentYears: new Set<string>(),
    describedYears: new Set<string>(),
    countries: new Set<string>(),
    gbifRanges: emptyGbifRanges(),
    assessmentCounts: new Set<string>(),
    systems: new Set<string>(),
    populationTrends: new Set<string>(),
    movementPatterns: new Set<string>(),
    threats: new Set<string>(),
    criteria: new Set<string>(),
    habitat: new Set<string>(),
    habitatBreadth: null,
    endemicsOnly: false,
    growthForms: new Set<string>(),
    assessors: new Set<string>(),
    reviewers: new Set<string>(),
    facilitators: new Set<string>(),
    contributors: new Set<string>(),
    institutions: new Set<string>(),
    search: "",
    sortField: null as "year" | "category" | "totalGbif" | "newGbif" | "pctNewGbif" | null,
    sortField2: null as "year" | "category" | "totalGbif" | "newGbif" | "pctNewGbif" | null,
    sortDirection2: "desc" as const,
    sortDirection: "desc" as const,
    species: null as string | null,
    tab: null as "gbif" | "literature" | "redlist" | "wikipedia" | "cites" | "assessors" | null,
  };

  it("omits habitatImportance/habitatSeasons from the query string when at their default (everything checked)", () => {
    const qs = buildQs({
      ...baseHabitatDefaultsState,
      habitatImportance: new Set<string>(ALL_HABITAT_IMPORTANCE),
      habitatSeasons: new Set<string>(ALL_HABITAT_SEASONS),
      habitatSuitability: new Set<string>(ALL_HABITAT_SUITABILITY),
    });
    expect(qs).not.toContain("habitatImportance");
    expect(qs).not.toContain("habitatSeasons");
  });

  it("round-trips a restricted habitatImportance/habitatSeasons selection", () => {
    const original = {
      ...baseHabitatDefaultsState,
      habitatImportance: new Set(["Major"]),
      habitatSeasons: new Set(["Resident", "Passage"]),
      habitatSuitability: new Set<string>(ALL_HABITAT_SUITABILITY),
    };
    const qs = buildQs(original);
    const parsed = parseParams(qs);
    expect(parsed.habitatImportance).toEqual(new Set(["Major"]));
    expect(parsed.habitatSeasons).toEqual(new Set(["Resident", "Passage"]));
  });

  it("round-trips a fully-unchecked habitatImportance/habitatSeasons selection (not the same as default)", () => {
    const original = {
      ...baseHabitatDefaultsState,
      habitatImportance: new Set<string>(),
      habitatSeasons: new Set<string>(),
      habitatSuitability: new Set<string>(ALL_HABITAT_SUITABILITY),
    };
    const qs = buildQs(original);
    expect(qs).toContain("habitatImportance=");
    expect(qs).toContain("habitatSeasons=");
    const parsed = parseParams(qs);
    expect(parsed.habitatImportance.size).toBe(0);
    expect(parsed.habitatSeasons.size).toBe(0);
  });

  it("omits habitatSuitability from the query string when at its default (everything checked)", () => {
    const qs = buildQs({
      ...baseHabitatDefaultsState,
      habitatImportance: new Set<string>(ALL_HABITAT_IMPORTANCE),
      habitatSeasons: new Set<string>(ALL_HABITAT_SEASONS),
      habitatSuitability: new Set<string>(ALL_HABITAT_SUITABILITY),
    });
    expect(qs).not.toContain("habitatSuitability");
  });

  it("round-trips a restricted habitatSuitability selection", () => {
    const original = {
      ...baseHabitatDefaultsState,
      habitatImportance: new Set<string>(ALL_HABITAT_IMPORTANCE),
      habitatSeasons: new Set<string>(ALL_HABITAT_SEASONS),
      habitatSuitability: new Set(["Suitable"]),
    };
    const qs = buildQs(original);
    const parsed = parseParams(qs);
    expect(parsed.habitatSuitability).toEqual(new Set(["Suitable"]));
  });

  it("round-trips a fully-unchecked habitatSuitability selection (not the same as default)", () => {
    const original = {
      ...baseHabitatDefaultsState,
      habitatImportance: new Set<string>(ALL_HABITAT_IMPORTANCE),
      habitatSeasons: new Set<string>(ALL_HABITAT_SEASONS),
      habitatSuitability: new Set<string>(),
    };
    const qs = buildQs(original);
    expect(qs).toContain("habitatSuitability=");
    const parsed = parseParams(qs);
    expect(parsed.habitatSuitability.size).toBe(0);
  });

  it("round-trips subgroups", () => {
    // Fishes' static children (sharks-rays/ray-finned-fishes) were retired for
    // live class-level drilldown (Phase 8) — use the equivalent dynamic ids.
    const original = {
      viewMode: "reassessments" as const,
      taxa: new Set(["fishes"]),
      subgroups: new Set(["fishes~class:chondrichthyes", "fishes~class:actinopterygii"]),
      categories: new Set<string>(),
      yearRanges: new Set<string>(),
      assessmentYears: new Set<string>(),
      describedYears: new Set<string>(),
      countries: new Set<string>(),
      gbifRanges: emptyGbifRanges(),
      assessmentCounts: new Set<string>(),
      systems: new Set<string>(),
      populationTrends: new Set<string>(),
      movementPatterns: new Set<string>(),
      threats: new Set<string>(),
      criteria: new Set<string>(),
      habitat: new Set<string>(),
      habitatBreadth: null,
      habitatImportance: new Set<string>(ALL_HABITAT_IMPORTANCE),
      habitatSeasons: new Set<string>(ALL_HABITAT_SEASONS),
      habitatSuitability: new Set<string>(ALL_HABITAT_SUITABILITY),
      endemicsOnly: false,
      growthForms: new Set<string>(),
      assessors: new Set<string>(),
      reviewers: new Set<string>(),
      facilitators: new Set<string>(),
      contributors: new Set<string>(),
      institutions: new Set<string>(),
      search: "",
      sortField: null as "year" | "category" | "totalGbif" | "newGbif" | "pctNewGbif" | null,
    sortField2: null as "year" | "category" | "totalGbif" | "newGbif" | "pctNewGbif" | null,
    sortDirection2: "desc" as const,
      sortDirection: "desc" as const,
      species: null as string | null,
      tab: null as "gbif" | "literature" | "redlist" | "wikipedia" | "cites" | "assessors" | null,
    };

    const qs = buildQs(original);
    const parsed = parseParams(qs);
    expect(parsed.subgroups).toEqual(new Set(["fishes~class:chondrichthyes", "fishes~class:actinopterygii"]));
    expect(parsed.taxa).toEqual(new Set(["fishes"]));
  });

  it("round-trips empty subgroups", () => {
    const original = {
      viewMode: "reassessments" as const,
      taxa: new Set<string>(),
      subgroups: new Set<string>(),
      categories: new Set<string>(),
      yearRanges: new Set<string>(),
      assessmentYears: new Set<string>(),
      describedYears: new Set<string>(),
      countries: new Set<string>(),
      gbifRanges: emptyGbifRanges(),
      assessmentCounts: new Set<string>(),
      systems: new Set<string>(),
      populationTrends: new Set<string>(),
      movementPatterns: new Set<string>(),
      threats: new Set<string>(),
      criteria: new Set<string>(),
      habitat: new Set<string>(),
      habitatBreadth: null,
      habitatImportance: new Set<string>(ALL_HABITAT_IMPORTANCE),
      habitatSeasons: new Set<string>(ALL_HABITAT_SEASONS),
      habitatSuitability: new Set<string>(ALL_HABITAT_SUITABILITY),
      endemicsOnly: false,
      growthForms: new Set<string>(),
      assessors: new Set<string>(),
      reviewers: new Set<string>(),
      facilitators: new Set<string>(),
      contributors: new Set<string>(),
      institutions: new Set<string>(),
      search: "",
      sortField: null as "year" | "category" | "totalGbif" | "newGbif" | "pctNewGbif" | null,
    sortField2: null as "year" | "category" | "totalGbif" | "newGbif" | "pctNewGbif" | null,
    sortDirection2: "desc" as const,
      sortDirection: "desc" as const,
      species: null as string | null,
      tab: null as "gbif" | "literature" | "redlist" | "wikipedia" | "cites" | "assessors" | null,
    };

    const qs = buildQs(original);
    const parsed = parseParams(qs);
    expect(parsed.subgroups.size).toBe(0);
  });

  it("round-trips sort=newGbif", () => {
    const original = {
      viewMode: "reassessments" as const,
      taxa: new Set<string>(),
      subgroups: new Set<string>(),
      categories: new Set<string>(),
      yearRanges: new Set<string>(),
      assessmentYears: new Set<string>(),
      describedYears: new Set<string>(),
      countries: new Set<string>(),
      gbifRanges: emptyGbifRanges(),
      assessmentCounts: new Set<string>(),
      systems: new Set<string>(),
      populationTrends: new Set<string>(),
      movementPatterns: new Set<string>(),
      threats: new Set<string>(),
      criteria: new Set<string>(),
      habitat: new Set<string>(),
      habitatBreadth: null,
      habitatImportance: new Set<string>(ALL_HABITAT_IMPORTANCE),
      habitatSeasons: new Set<string>(ALL_HABITAT_SEASONS),
      habitatSuitability: new Set<string>(ALL_HABITAT_SUITABILITY),
      endemicsOnly: false,
      growthForms: new Set<string>(),
      assessors: new Set<string>(),
      reviewers: new Set<string>(),
      facilitators: new Set<string>(),
      contributors: new Set<string>(),
      institutions: new Set<string>(),
      search: "",
      sortField: "newGbif" as const,
      sortDirection: "desc" as const,
      sortField2: null,
      sortDirection2: "desc" as const,
      species: null as string | null,
      tab: null as "gbif" | "literature" | "redlist" | "wikipedia" | "cites" | "assessors" | null,
    };

    const qs = buildQs(original);
    const parsed = parseParams(qs);
    expect(parsed.sortField).toBe("newGbif");
  });
});

describe("mergeParamsIntoSearch", () => {
  const emptyState = {
    viewMode: "reassessments" as const,
    taxa: new Set<string>(),
    categories: new Set<string>(),
    yearRanges: new Set<string>(),
    assessmentYears: new Set<string>(),
    describedYears: new Set<string>(),
    countries: new Set<string>(),
    gbifRanges: emptyGbifRanges(),
    assessmentCounts: new Set<string>(),
    systems: new Set<string>(),
    populationTrends: new Set<string>(),
    movementPatterns: new Set<string>(),
    threats: new Set<string>(),
    criteria: new Set<string>(),
    habitat: new Set<string>(),
    habitatBreadth: null,
    habitatImportance: new Set<string>(ALL_HABITAT_IMPORTANCE),
    habitatSeasons: new Set<string>(ALL_HABITAT_SEASONS),
    habitatSuitability: new Set<string>(ALL_HABITAT_SUITABILITY),
    endemicsOnly: false,
    growthForms: new Set<string>(),
    assessors: new Set<string>(),
    reviewers: new Set<string>(),
    facilitators: new Set<string>(),
    contributors: new Set<string>(),
    institutions: new Set<string>(),
    search: "",
    subgroups: new Set<string>(),
    sortField: null as "year" | "category" | "totalGbif" | "newGbif" | "pctNewGbif" | "describedYear" | null,
    sortDirection: "desc" as const,
    sortField2: null as "year" | "category" | "totalGbif" | "newGbif" | "pctNewGbif" | "describedYear" | null,
    sortDirection2: "desc" as const,
    species: null as string | null,
    tab: null as "gbif" | "literature" | "redlist" | "wikipedia" | "cites" | "assessors" | "reviewers" | "col" | "eol" | null,
  };

  it("replaces the hook's own previous value rather than accumulating it", () => {
    const qs = mergeParamsIntoSearch("?taxa=birds", { ...emptyState, taxa: new Set(["mammals"]) });
    expect(new URLSearchParams(qs).getAll("taxa")).toEqual(["mammals"]);
  });

  it("preserves query params outside this hook's own vocabulary (e.g. utm tracking)", () => {
    const qs = mergeParamsIntoSearch("?taxa=reptiles&utm_source=newsletter", { ...emptyState, taxa: new Set(["birds"]) });
    const params = new URLSearchParams(qs);
    expect(params.get("utm_source")).toBe("newsletter");
    expect(params.get("taxa")).toBe("birds");
  });

  it("clears the hook's own params (e.g. returning to the landing page)", () => {
    const qs = mergeParamsIntoSearch("?taxa=birds&utm_source=newsletter", { ...emptyState, taxa: new Set() });
    const params = new URLSearchParams(qs);
    expect(params.has("taxa")).toBe(false);
    expect(params.get("utm_source")).toBe("newsletter");
  });

  it("drops a retired param from an old link (ui=panes, from when the panes were an option)", () => {
    const qs = mergeParamsIntoSearch("?taxa=birds&ui=panes&utm_source=newsletter", { ...emptyState, taxa: new Set(["birds"]) });
    const params = new URLSearchParams(qs);
    expect(params.has("ui")).toBe(false);
    expect(params.get("taxa")).toBe("birds");
    expect(params.get("utm_source")).toBe("newsletter");
  });

  it("with no foreign params, matches buildQs's own output exactly", () => {
    const state = { ...emptyState, taxa: new Set(["birds"]), categories: new Set(["CR", "EN"]) };
    expect(mergeParamsIntoSearch("", state)).toBe(buildQs(state));
  });
});

describe("OWN_PARAM_NAMES stays in sync with buildQs", () => {
  it("every key buildQs can write is in OWN_PARAM_NAMES", () => {
    // mergeParamsIntoSearch/syncUrl only ever delete this instance's OWN_PARAM_NAMES
    // keys before re-setting from buildQs's output — if a param were ever added to
    // buildQs without adding it here too, its stale value would survive every
    // future write instead of being replaced. This "kitchen sink" state
    // populates every field with a non-default value so buildQs emits every key it
    // knows how to write, then asserts each one is accounted for.
    const kitchenSink = {
      viewMode: "new-assessments" as const,
      layoutMode: "table1a" as const,
      originLayout: "ssc" as const,
      taxa: new Set(["mammals"]),
      subgroups: new Set<string>(),
      categories: new Set(["CR"]),
      yearRanges: new Set(["<1 year"]),
      assessmentYears: new Set(["2023"]),
      describedYears: new Set(["2000-2009"]),
      countries: new Set(["ZA"]),
      gbifRanges: { ...emptyGbifRanges(), "total.georeferenced": new Set(["1-10"]), "pctNew.all": new Set(["<10%"]) },
      assessmentCounts: new Set(["2"]),
      systems: new Set(["Terrestrial"]),
      populationTrends: new Set(["Decreasing"]),
      movementPatterns: new Set(["Migratory"]),
      threats: new Set(["Agriculture"]),
      threatsScope: "all" as const,
      criteria: new Set(["B1"]),
      habitat: new Set(["5.1"]),
      habitatBreadth: "specialist" as const,
      habitatImportance: new Set(["Major"]),
      habitatSeasons: new Set(["Resident"]),
      habitatSuitability: new Set(["Suitable"]),
      breakdown: { nodeId: "n1", rank: "order" as const, name: "Test" },
      endemicsOnly: true,
      growthForms: new Set(["Tree"]),
      assessors: new Set(["Someone"]),
      reviewers: new Set(["Someone Else"]),
      facilitators: new Set<string>(),
      contributors: new Set<string>(),
      institutions: new Set<string>(),
      search: "shrew",
      outdated: "yes" as const,
      sortField: "category" as const,
      sortDirection: "asc" as const,
      sortField2: "newGbif" as const,
      sortDirection2: "desc" as const,
      mapViewMode: "list" as const,
      mapSortKey: "outdated" as const,
      mapSortDirection: "asc" as const,
      species: "sis-12345",
      tab: "literature" as const,
      triage: { rects: [{ x0: 10, x1: 15.5, y0: 3, y1: 5 }], add: ["sis-1"], del: ["sis-2"] },
      triageKey: "pctNew.all" as const,
      triageNeMode: "georeferenced" as const,
    };

    const qs = buildQs(kitchenSink);
    const writtenKeys = [...new URLSearchParams(qs).keys()];
    // Sanity check the fixture itself is actually exercising things, so this test
    // can't silently pass by writing nothing.
    expect(writtenKeys.length).toBeGreaterThan(20);

    const ownNames = new Set(OWN_PARAM_NAMES);
    const missing = writtenKeys.filter((k) => !ownNames.has(k));
    expect(missing).toEqual([]);
  });
});

describe("query-string readability (prettifyQs)", () => {
  // Base off parseParams("") rather than a hand-written literal: it returns a
  // complete default state by construction, so a field added to buildQs later
  // can't make these tests fail for an unrelated reason.
  const stateWith = (over: Record<string, unknown>) =>
    buildQs({ ...parseParams(""), ...over } as unknown as Parameters<typeof buildQs>[0]);

  // URLSearchParams form-encodes ~ : and , even though RFC 3986 allows them bare in
  // a query. Leaving them encoded is most of why a drilled-in URL reads badly.
  it("writes ~ : and , bare rather than percent-encoded", () => {
    const qs = stateWith({
      subgroups: new Set(["pl-flowering_plants~order:dioscoreales~family:dioscoreaceae"]),
      countries: new Set(["BR", "PE"]),
    });
    expect(qs).toContain("taxa=flowering_plants~dioscoreales~dioscoreaceae");
    expect(qs).toContain("countries=BR,PE");
    expect(qs).not.toContain("%7E");
    expect(qs).not.toContain("%3A");
    expect(qs).not.toContain("%2C");
  });

  // The whole point is that this is cosmetic — every value must survive unchanged.
  it.each([
    "a+b",            // literal plus: decoding %2B would silently become a space
    "a&b=c",          // delimiters must stay encoded
    "Müller's shrew", // multi-byte UTF-8: per-escape decodeURIComponent would throw
    "50–60 years",
    "100%",
    "a,b:c~d",
  ])("round-trips the search value %j unchanged", (value) => {
    const qs = stateWith({ search: value });
    expect(new URLSearchParams(qs).get("search")).toBe(value);
  });

  it("is left alone by the browser's own URL parser", () => {
    const qs = stateWith({
      subgroups: new Set(["mammals~order:rodentia~family:muridae"]),
      countries: new Set(["BR", "PE"]),
    });
    expect(new URL(`https://x.test/${qs}`).search).toBe(qs);
  });
});

describe("view mode inferred from the species key", () => {
  // A col- key is a Not Evaluated species by construction (assessed rows always key
  // on sis-), so a link carrying one but no `view` can only have meant the NE list.
  it("infers new-assessments from a col- species key when view is absent", () => {
    expect(parseParams("?species=col-35VNR").viewMode).toBe("new-assessments");
  });

  it("leaves a sis- key in the assessed view", () => {
    expect(parseParams("?species=sis-15951").viewMode).toBe("reassessments");
  });

  it("still defaults to reassessments with no species at all", () => {
    expect(parseParams("?taxa=mammals").viewMode).toBe("reassessments");
  });

  // `view` is the list's own mode and stays authoritative — it has to work with no
  // species selected at all, which is the common case.
  it("lets an explicit view win over the inference", () => {
    expect(parseParams("?species=col-35VNR&view=reassessments").viewMode).toBe("reassessments");
    expect(parseParams("?view=new-assessments").viewMode).toBe("new-assessments");
  });

  it("does not infer from a legacy bare-number species param", () => {
    expect(parseParams("?species=15951").viewMode).toBe("reassessments");
  });
});

describe("bd= breakdown param", () => {
  const bd = (v: string) => parseParams(`?bd=${encodeURIComponent(v)}`).breakdown;

  it("parses a static node id", () => {
    expect(bd("ssc-small-mammal:order:rodentia")).toEqual({
      nodeId: "ssc-small-mammal", rank: "order", name: "rodentia",
    });
  });

  // A live-drilldown node id contains the delimiter, so splitting left-to-right made
  // nodeId="mammals~order" and rank="rodentia" — not a rank, so the whole param was
  // rejected and the breakdown narrowing silently vanished, showing the full node
  // list instead of the one row that was clicked.
  it.each([
    ["mammals~order:rodentia:family:Muridae", "mammals~order:rodentia", "family", "Muridae"],
    ["inv-molluscs~class:gastropoda~order:stylommatophora:family:Helicidae",
     "inv-molluscs~class:gastropoda~order:stylommatophora", "family", "Helicidae"],
  ])("parses a dynamic node id whose own id contains colons: %s", (raw, nodeId, rank, name) => {
    expect(bd(raw)).toEqual({ nodeId, rank, name });
  });

  it.each([
    ["ssc-small-mammal:order:rodentia:only:1,2,3", { nodeId: "ssc-small-mammal", rank: "order", name: "rodentia", onlyIds: [1, 2, 3] }],
    ["mammals~order:rodentia:family:Muridae:excl:4,5", { nodeId: "mammals~order:rodentia", rank: "family", name: "Muridae", excludeIds: [4, 5] }],
  ])("keeps the only/excl id-list suffix: %s", (raw, expected) => {
    expect(bd(raw)).toEqual(expected);
  });

  it.each([
    "mammals~order:rodentia:notarank:Muridae",
    "justonefield",
    "nodeid:order",
  ])("rejects a malformed value rather than half-applying it: %s", (raw) => {
    expect(bd(raw)).toBeNull();
  });

  // The three-field form must not mistake its own rank for an only/excl mode.
  it("does not treat a 3-field value's rank as a mode", () => {
    expect(bd("ssc-small-mammal:order:only")).toEqual({
      nodeId: "ssc-small-mammal", rank: "order", name: "only",
    });
  });

  it.each([
    { nodeId: "ssc-small-mammal", rank: "order" as const, name: "rodentia" },
    { nodeId: "mammals~order:rodentia", rank: "family" as const, name: "Muridae" },
    { nodeId: "mammals~order:rodentia", rank: "family" as const, name: "Muridae", onlyIds: [7, 8] },
  ])("round-trips through buildQs: %j", (breakdown) => {
    const qs = buildQs({ ...parseParams(""), breakdown } as unknown as Parameters<typeof buildQs>[0]);
    expect(parseParams(qs).breakdown).toEqual(breakdown);
  });
});

// A taxa / sub-group navigation is a fresh browse: everything scoped to the
// species you were previously looking at goes with it, in the same atomic state
// update. Before this, clicking another taxa row from a species search kept
// `species=`/`search=` in the URL, so the new taxon's table came up narrowed to
// (and expanded on) a species that isn't even in it.
describe("SPECIES_SCOPED_RESET", () => {
  // The header search bar's own URL push: one species, its detail panel open,
  // the taxon it sits in selected, and its name left in `search=`.
  const searched = "?taxa=mammals~family:Felidae&search=Panthera+leo&species=sis-15951&tab=redlist";

  it("names exactly the species-scoped fields", () => {
    expect(Object.keys(SPECIES_SCOPED_RESET).sort()).toEqual(["breakdown", "search", "species", "tab"]);
  });

  it("drops species, tab, search and bd= from a searched-species URL", () => {
    const next = { ...parseParams(searched), taxa: new Set(["birds"]), subgroups: new Set<string>(), ...SPECIES_SCOPED_RESET };
    const params = new URLSearchParams(buildQs(next as unknown as Parameters<typeof buildQs>[0]));
    expect(params.get("species")).toBeNull();
    expect(params.get("tab")).toBeNull();
    expect(params.get("search")).toBeNull();
    expect(params.get("bd")).toBeNull();
    expect(params.get("taxa")).toBe("birds");
  });

  it("removes those params from the live URL, not just from the new state", () => {
    const next = { ...parseParams(searched), taxa: new Set(["birds"]), subgroups: new Set<string>(), ...SPECIES_SCOPED_RESET };
    const qs = mergeParamsIntoSearch(searched, next as unknown as Parameters<typeof buildQs>[0]);
    expect(qs).not.toContain("species=");
    expect(qs).not.toContain("search=");
    expect(qs).not.toContain("tab=");
  });

  it("leaves the rest of the filter state alone", () => {
    const withFilters = parseParams(searched + "&categories=CR,EN&sort=totalGbif");
    const next = { ...withFilters, taxa: new Set(["birds"]), subgroups: new Set<string>(), ...SPECIES_SCOPED_RESET };
    const parsed = parseParams(buildQs(next as unknown as Parameters<typeof buildQs>[0]));
    expect(parsed.categories).toEqual(new Set(["CR", "EN"]));
    expect(parsed.sortField).toBe("totalGbif");
  });

  it("clears the species drill-down on its own, keeping the taxon and sub-group", () => {
    // What clearSpeciesDrilldown does — re-clicking the group you're already in.
    const next = { ...parseParams(searched), ...SPECIES_SCOPED_RESET };
    const parsed = parseParams(buildQs(next as unknown as Parameters<typeof buildQs>[0]));
    expect(parsed.species).toBeNull();
    expect(parsed.search).toBe("");
    expect(parsed.taxa).toEqual(new Set(["mammals"]));
    expect(parsed.subgroups).toEqual(new Set(["mammals~family:Felidae"]));
  });

  it("leaves the landing page's own empty state at the landing page", () => {
    // "All Species" from a drill-down: taxa cleared AND the species drill-down
    // with it, so the URL is bare — exactly what a fresh visit produces.
    const next = { ...parseParams(searched), taxa: new Set<string>(), subgroups: new Set<string>(), ...SPECIES_SCOPED_RESET };
    expect(buildQs(next as unknown as Parameters<typeof buildQs>[0])).toBe("");
  });
});

describe("triage selection in the URL", () => {
  it("round-trips boxes, ⌘-clicked dots and the y axes", () => {
    const qs = "?taxa=mammals&tbox=10.25,15.5,3,5.125;1,2,0,1&tadd=sis-1,sis-2&tdel=sis-3&ty=pctNew.all&tyn=all";
    const parsed = parseParams(qs);
    expect(parsed.triage).toEqual({
      rects: [{ x0: 10.25, x1: 15.5, y0: 3, y1: 5.125 }, { x0: 1, x1: 2, y0: 0, y1: 1 }],
      add: ["sis-1", "sis-2"],
      del: ["sis-3"],
    });
    expect(parsed.triageKey).toBe("pctNew.all");
    expect(parsed.triageNeMode).toBe("all");
    const out = new URLSearchParams(buildQs(parsed));
    expect(out.get("tbox")).toBe("10.25,15.5,3,5.125;1,2,0,1");
    expect(out.get("tadd")).toBe("sis-1,sis-2");
    expect(out.get("tdel")).toBe("sis-3");
    expect(out.get("ty")).toBe("pctNew.all");
  });

  it("rounds boxes to 3 decimals and drops malformed ones", () => {
    const parsed = parseParams("?tbox=1.23456,2,0,1;bad;1,2,3");
    expect(parsed.triage?.rects).toEqual([{ x0: 1.23456, x1: 2, y0: 0, y1: 1 }]);
    expect(new URLSearchParams(buildQs(parsed)).get("tbox")).toBe("1.235,2,0,1");
  });

  it("is null with nothing in it, keeps dots ⌘-clicked out alone, and ignores an unknown y axis", () => {
    expect(parseParams("?taxa=mammals").triage).toBeNull();
    // Dots taken out of the reassessment triage's filters, with no box of their own.
    expect(parseParams("?tdel=sis-1").triage).toEqual({ rects: [], add: [], del: ["sis-1"] });
    expect(parseParams("?ty=nonsense").triageKey).toBeUndefined();
  });

  it("round-trips a people y axis (tyg), ignores an unknown one, and clears it when unset", () => {
    const parsed = parseParams("?taxa=mammals&tyg=assessors&tbox=9,12,15,20");
    expect(parsed.triageGroup).toBe("assessors");
    expect(new URLSearchParams(buildQs(parsed)).get("tyg")).toBe("assessors");
    expect(parseParams("?tyg=nonsense").triageGroup).toBeUndefined();
    // The GBIF records axis, chosen over the default people axis, is kept.
    expect(parseParams("?tyg=gbif").triageGroup).toBe("gbif");
    expect(new URLSearchParams(buildQs({ ...parseParams(""), triageGroup: "gbif" })).get("tyg")).toBe("gbif");
    // Switching back to GBIF records drops it from the URL.
    expect(mergeParamsIntoSearch("?taxa=mammals&tyg=assessors", { ...parsed, triageGroup: undefined, triage: null })).toBe("?taxa=mammals");
  });

  it("survives a taxa change's species reset (home's box carries to All Species)", () => {
    // A taxa navigation's SPECIES_SCOPED_RESET leaves it (home → All Species
    // keeps a box made on home); RedListView's clearAllFilters drops it.
    expect(Object.keys(SPECIES_SCOPED_RESET)).not.toContain("triage");
  });
});

// The region scope applies to the taxon view only (scopeAppliesTo).
describe("region scope by layout", () => {
  it("reads scope= in the taxon view", () => {
    expect(parseParams("?scope=Europe").assessmentScope).toBe("Europe");
  });
  it.each(["ssc", "country", "table1a"])("ignores scope= under layout=%s", (layout) => {
    expect(parseParams(`?layout=${layout}&scope=Europe`).assessmentScope).toBeNull();
  });
  it("applies only to no layout", () => {
    expect(scopeAppliesTo(null)).toBe(true);
    expect(scopeAppliesTo("ssc")).toBe(false);
    expect(scopeAppliesTo("country")).toBe(false);
    expect(scopeAppliesTo("table1a")).toBe(false);
  });
});

// A link with every kind of filter set, for the resets below.
const FILTERED = "?taxa=mammals&categories=CR&years=10-20+years&countries=BR&threats=5&threatsScope=all"
  + "&match=flagged&outdated=yes&sort=category&sort2=totalGbif"
  + "&habitat=1&endemics=1&assessors=Smith&search=leo&species=sis-1&tab=redlist&tbox=1,2,3,4";

describe("clearedFilters", () => {
  it("leaves no filter in the URL when applied over a filtered state", () => {
    const cleared = { ...parseParams(FILTERED), ...clearedFilters() };
    expect(buildQs(cleared)).toBe("?taxa=mammals");
  });

  it("puts every filter back to what an empty URL parses to", () => {
    const empty = parseParams("");
    const cleared = clearedFilters();
    for (const key of Object.keys(cleared) as (keyof typeof cleared)[]) {
      expect(cleared[key], key).toEqual(empty[key]);
    }
  });

  it("does not touch the taxa, the view, the layout or the record mode", () => {
    const keys = Object.keys(clearedFilters());
    for (const kept of ["taxa", "viewMode", "layoutMode", "assessmentScope", "gbifRecordMode", "gbifChartKey", "mapViewMode"]) {
      expect(keys).not.toContain(kept);
    }
  });
});

describe("viewSwitchReset", () => {
  it("is Clear all's list less what the switch keeps, and nothing else", () => {
    const all = Object.keys(clearedFilters());
    const expected = all.filter((k) => !(VIEW_SWITCH_KEEPS as readonly string[]).includes(k));
    expect(Object.keys(viewSwitchReset()).sort()).toEqual(expected.sort());
  });

  it("clears the filters the hand-kept list had missed", () => {
    // outdated=yes carried into First Assessments put "Needs updating" over
    // species that have never been assessed.
    const next = { ...parseParams(FILTERED), ...viewSwitchReset() };
    expect(next.outdated).toBe(null);
    expect(next.match.size).toBe(0);
    expect(next.sortField2).toBe(null);
    expect(next.threatsScope).toBe("threatened");
    expect(next.categories.size).toBe(0);
  });

  it("keeps the countries picked, and resets endemics and realm, which the Awaiting view can't always show or clear", () => {
    const before = parseParams("?taxa=flowering_plants&countries=CO,EC&endemics=1&systems=Terrestrial&categories=CR");
    const next = { ...before, ...viewSwitchReset() };
    expect([...next.countries].sort()).toEqual(["CO", "EC"]);
    expect(next.endemicsOnly).toBe(false);
    expect(next.systems.size).toBe(0);
    expect(next.categories.size).toBe(0);
  });

  it("keeps the sub-group, its breakdown row and the searched species", () => {
    const before = parseParams("?taxa=rodentia&bd=mammals~order:rodentia:family:Muridae&search=Mus+musculus&species=sis-1&tab=redlist");
    const next = { ...before, ...viewSwitchReset() };
    expect(next.subgroups).toBe(before.subgroups);
    expect(next.breakdown).toEqual(before.breakdown);
    expect(next.search).toBe("Mus musculus");
    expect(next.species).toBe("sis-1");
    expect(next.tab).toBe("redlist");
    expect(next.taxa).toBe(before.taxa);
  });
});

describe("filterKey", () => {
  const key = (qs: string) => filterKey(parseParams(qs));

  it("is the same for the same filters, whatever order their values are in", () => {
    expect(key("?taxa=mammals&categories=CR,EN")).toBe(key("?categories=EN,CR&taxa=mammals"));
  });

  it("changes with every filter Clear all resets, and with the taxa", () => {
    const base = key("?taxa=mammals");
    for (const qs of [
      "?taxa=birds", "?taxa=mammals&categories=CR", "?taxa=mammals&years=10-20+years", "?taxa=mammals&countries=BR",
      "?taxa=mammals&threats=5", "?taxa=mammals&threats=5&threatsScope=all", "?taxa=mammals&criteria=B1",
      "?taxa=mammals&habitat=1", "?taxa=mammals&habitatBreadth=specialist", "?taxa=mammals&habitatSeasons=Resident",
      "?taxa=mammals&match=flagged",
      "?taxa=mammals&checklist=2144",
      "?taxa=mammals&outdated=yes", "?taxa=mammals&endemics=1", "?taxa=mammals&growthForms=Tree", "?taxa=mammals&specialistGroups=ssc-cat",
      "?taxa=mammals&facilitators=Smith", "?taxa=mammals&institutions=Kew", "?taxa=mammals&search=leo",
      "?taxa=mammals&gbifTotal=1-10", "?taxa=mammals&tbox=1,2,3,4", "?taxa=mammals&assessmentCounts=2",
    ]) {
      expect(key(qs), qs).not.toBe(base);
    }
  });

  it("is unchanged by opening a species, switching its tab, or sorting", () => {
    const base = key("?taxa=mammals&categories=CR");
    expect(key("?taxa=mammals&categories=CR&species=sis-1&tab=redlist")).toBe(base);
    expect(key("?taxa=mammals&categories=CR&sort=category&dir=asc&sort2=totalGbif")).toBe(base);
  });
});

// One sample (a value off its default) per schema field, with whatever other
// field its URL form needs beside it. Typed over every field, so a filter added
// to the schema fails to compile here until it has a sample, and from then on
// is covered by each test below without being named in any of them.
const SCHEMA_SAMPLES: { [K in keyof FilterState]: Partial<FilterState> & Pick<FilterState, K> } = {
  viewMode: { viewMode: "new-assessments" },
  layoutMode: { layoutMode: "ssc" },
  originLayout: { originLayout: "country" },
  taxa: { taxa: new Set(["mammals"]) },
  subgroups: { taxa: new Set(["mammals"]), subgroups: new Set(["ssc-small-mammal"]) },
  categories: { categories: new Set(["CR", "EN"]) },
  yearRanges: { yearRanges: new Set(["10-20 years"]) },
  assessmentYears: { assessmentYears: new Set(["2019"]) },
  describedYears: { describedYears: new Set(["2010-2019"]) },
  countries: { countries: new Set(["BR", "MG"]) },
  gbifRanges: { gbifRanges: { ...emptyGbifRanges(), "new.georeferenced": new Set(["1-10"]) } },
  literatureRanges: { literatureRanges: { ...emptyLiteratureRanges(), "new.bhl": new Set(["1-5", "100+"]) } },
  assessmentCounts: { assessmentCounts: new Set(["2"]) },
  systems: { systems: new Set(["Marine"]) },
  populationTrends: { populationTrends: new Set(["Decreasing"]) },
  movementPatterns: { movementPatterns: new Set(["Full Migrant"]) },
  text: { text: "limestone quarr*" },
  textFuzzy: { text: "limestone", textFuzzy: true },
  // With a taxon: a landing page's address carries no place.
  place: { place: { place: { kind: "park", lat: -24.995, lng: 31.592, siteId: "873" }, name: "Kruger National Park" }, taxa: new Set(["mammals"]), originLayout: "place" },
  threats: { threats: new Set(["5"]) },
  threatsScope: { threatsScope: "all" },
  criteria: { criteria: new Set(["B1"]) },
  match: { match: new Set(["flagged"]) },
  checklists: { checklists: new Set(["2144", "1130"]) },
  habitat: { habitat: new Set(["1"]) },
  habitatBreadth: { habitatBreadth: "specialist" },
  habitatImportance: { habitatImportance: new Set(["Major"]) },
  habitatSeasons: { habitatSeasons: new Set(["Resident"]) },
  habitatSuitability: { habitatSuitability: new Set(["Suitable"]) },
  breakdown: { breakdown: { nodeId: "mammals~order:rodentia", rank: "family", name: "Muridae" } },
  endemicsOnly: { endemicsOnly: true },
  assessmentScope: { assessmentScope: "Europe" },
  growthForms: { growthForms: new Set(["Tree"]) },
  specialistGroups: { specialistGroups: new Set(["ssc-cat", "ssc-other-mammals"]) },
  assessors: { assessors: new Set(["Smith, J.", "Jones, A."]) },
  reviewers: { reviewers: new Set(["Smith, J."]) },
  facilitators: { facilitators: new Set(["Smith, J."]) },
  contributors: { contributors: new Set(["Smith, J."]) },
  institutions: { institutions: new Set(["Royal Botanic Gardens, Kew"]) },
  search: { search: "Panthera leo" },
  outdated: { outdated: "yes" },
  species: { species: "sis-15951" },
  tab: { species: "sis-15951", tab: "redlist" },
  sortField: { sortField: "category" },
  sortDirection: { sortDirection: "asc" },
  sortField2: { sortField2: "totalGbif" },
  sortDirection2: { sortField2: "totalGbif", sortDirection2: "asc" },
  groupsView: { groupsView: "table" },
  mapViewMode: { mapViewMode: "list" },
  speciesView: { speciesView: "scatter" },
  listColumns: { listColumns: "literature" },
  gbifRecordMode: { gbifRecordMode: "georeferenced" },
  gbifChartKey: { gbifChartKey: "pctNew.all" },
  literatureChartKey: { literatureChartKey: "new.bhl" },
  mapSortKey: { mapSortKey: "outdated" },
  mapSortDirection: { mapSortDirection: "asc" },
  triage: { triage: { rects: [{ x0: 10, x1: 15.5, y0: 3, y1: 5 }], add: ["sis-1"], del: ["sis-2"] } },
  triageKey: { triageKey: "pctNew.all" },
  triageNeMode: { triageNeMode: "georeferenced" },
  triageGroup: { triageGroup: "countries" },
};

describe("place", () => {
  it("is read with a taxon or in the Place view, and not on any other landing page", () => {
    expect(parseParams("taxa=mammals&place=1,2,10").place).not.toBeNull();
    expect(parseParams("layout=place&place=1,2,10").place).not.toBeNull();
    expect(parseParams("place=1,2,10&placeName=Home").place).toBeNull();
    expect(parseParams("layout=country&place=1,2,10").place).toBeNull();
  });

  it("is where the reader is only while there is one", () => {
    expect(parseParams("taxa=all&origin=place&place=1,2,10").originLayout).toBe("place");
    expect(parseParams("taxa=all&origin=place").originLayout).toBeNull();
    expect(parseParams("taxa=all&origin=place&place=nowhere").originLayout).toBeNull();
  });

  it("is where the reader is however it was set: an address without origin= reads the same", () => {
    expect(parseParams("taxa=fungi&place=1,2,10").originLayout).toBe("place");
    // A taxon reached in a country stays there: the place is a filter of it.
    expect(parseParams("taxa=fungi&origin=country&countries=ZA&place=1,2,10").originLayout).toBe("country");
    // The Place view is on a place, not in one.
    expect(parseParams("layout=place&place=1,2,10").originLayout).toBeNull();
  });
});

describe("the place through the dashboard's steps", () => {
  const kruger: PlaceFilter = { place: { kind: "park", lat: -24, lng: 31.5, siteId: "873" }, name: "Kruger National Park" };
  const at = (qs: string) => parseParams(qs);

  it("a filter card's place puts the taxon in the place, and clearing it takes it out", () => {
    const set = placeRule({ ...at("taxa=fungi&categories=EN"), place: kruger });
    expect(set.originLayout).toBe("place");
    expect([...set.categories]).toEqual(["EN"]);
    expect(placeRule({ ...set, place: null }).originLayout).toBeNull();
  });

  it("the map's pick opens All Species in the place with no other filter", () => {
    const next = openPlaceStep(at("layout=place&categories=EN"), kruger);
    expect(buildQs(next)).toBe(buildQs(at("taxa=all&origin=place&place=-24,31.5,wdpa873&placeName=Kruger+National+Park")));
  });

  it("Clear all keeps the place and drops the rest", () => {
    const next = clearAllStep(at("taxa=fungi&place=1,2,10&categories=EN&countries=ZA"));
    expect(next.place).not.toBeNull();
    expect(next.originLayout).toBe("place");
    expect(next.categories.size).toBe(0);
    expect(next.countries.size).toBe(0);
  });

  it("Clear all still keeps the countries of the Country view, and their taxon's subgroups when asked", () => {
    const next = clearAllStep(at("taxa=fungi&origin=country&countries=ZA&categories=EN"), true);
    expect([...next.countries]).toEqual(["ZA"]);
    expect(next.categories.size).toBe(0);
  });

  it("a taxon change keeps the place; the way home drops it", () => {
    const inPlace = at("taxa=fungi&place=1,2,10");
    expect(placeRule({ ...inPlace, taxa: new Set(["mammals"]) }).place).not.toBeNull();
    const home = placeRule({ ...clearAllStep(inPlace), taxa: new Set<string>() });
    expect(home.place).toBeNull();
    expect(home.originLayout).toBeNull();
  });

  it("the Place view opens on the place a taxon was in, without the taxon or its filters", () => {
    const next = placeViewStep(at("taxa=fungi&place=1,2,10&categories=EN"));
    expect(next.layoutMode).toBe("place");
    expect(next.place).not.toBeNull();
    expect(next.originLayout).toBeNull();
    expect(next.taxa.size).toBe(0);
    expect(next.categories.size).toBe(0);
  });

  it("in a country the place is a filter: Clear all drops it and keeps the country, and clearing it changes nothing else", () => {
    const inCountry = at("taxa=fungi&origin=country&countries=ZA&place=1,2,10&categories=EN");
    const cleared = clearAllStep(inCountry);
    expect(cleared.place).toBeNull();
    expect(cleared.originLayout).toBe("country");
    expect([...cleared.countries]).toEqual(["ZA"]);
    expect(placeRule({ ...inCountry, place: null }).originLayout).toBe("country");
  });

  it("changes nothing where no rule applies", () => {
    const plain = at("taxa=fungi&categories=EN");
    expect(placeRule(plain)).toBe(plain);
  });
});

describe("every schema field", () => {
  const fields = Object.keys(FILTER_SCHEMA) as (keyof FilterState)[];
  const empty = parseParams("");

  it("has a sample that is off its default", () => {
    expect(Object.keys(SCHEMA_SAMPLES).sort()).toEqual([...fields].sort());
    for (const field of fields) expect(SCHEMA_SAMPLES[field][field], field).not.toEqual(empty[field]);
  });

  it.each(fields)("%s survives the URL: written, read back the same", (field) => {
    const qs = buildQs(SCHEMA_SAMPLES[field]);
    expect(qs, field).not.toBe("");
    const back = parseParams(qs);
    expect(back[field]).toEqual(SCHEMA_SAMPLES[field][field]);
    // And nothing else moved: every other field is the sample's own or the default.
    expect(back).toEqual({ ...empty, ...SCHEMA_SAMPLES[field] });
    expect(buildQs(back)).toBe(qs);
  });

  it.each(fields)("%s writes only parameters the schema lists for it, all of them owned", (field) => {
    // mergeParamsIntoSearch deletes OWN_PARAM_NAMES before writing: a parameter
    // written but not owned would survive being cleared.
    const alone = new Set(new URLSearchParams(buildQs(SCHEMA_SAMPLES[field])).keys());
    for (const other of Object.keys(SCHEMA_SAMPLES[field]) as (keyof FilterState)[]) {
      if (other === field) continue;
      for (const k of new URLSearchParams(buildQs({ [other]: SCHEMA_SAMPLES[field][other] })).keys()) alone.delete(k);
    }
    // sort/sort2 write their direction's parameter, so the pair's names count together.
    const pair: Partial<Record<keyof FilterState, keyof FilterState>> = { sortField: "sortDirection", sortField2: "sortDirection2", sortDirection: "sortField", sortDirection2: "sortField2", subgroups: "taxa" };
    const allowed = [...FILTER_SCHEMA[field].names, ...(pair[field] ? FILTER_SCHEMA[pair[field]!].names : [])];
    for (const name of alone) {
      expect(allowed, `${field} wrote ${name}`).toContain(name);
      expect(OWN_PARAM_NAMES).toContain(name);
    }
  });

  it.each(fields)("%s is reset by Clear all, counted as a filter and kept by a view switch as its role says", (field) => {
    const { role, keptOnViewSwitch } = FILTER_SCHEMA[field] as { role: string; keptOnViewSwitch?: boolean };
    const state = { ...empty, ...SCHEMA_SAMPLES[field] };
    const cleared = { ...state, ...clearedFilters() };
    const clears = role === "filter" || role === "session";
    if (clears) expect(cleared[field]).toEqual(empty[field]);
    else expect(cleared[field]).toBe(state[field]);

    const switched = { ...state, ...viewSwitchReset() };
    if (clears && !keptOnViewSwitch) expect(switched[field]).toEqual(empty[field]);
    else expect(switched[field]).toBe(state[field]);

    const isFilter = role === "filter" || role === "taxa";
    const base = { ...empty, ...SCHEMA_SAMPLES[field], [field]: empty[field] };
    if (isFilter) expect(filterKey(state)).not.toBe(filterKey(base));
    else expect(filterKey(state)).toBe(filterKey(base));
  });

  it("the parameters the schema lists are exactly the ones the URL can carry", () => {
    const all: Partial<FilterState> = Object.assign({}, ...fields.map((f) => SCHEMA_SAMPLES[f]), {
      gbifRanges: Object.fromEntries(Object.keys(emptyGbifRanges()).map((k) => [k, new Set(["1-10"])])),
      literatureRanges: Object.fromEntries(Object.keys(emptyLiteratureRanges()).map((k) => [k, new Set(["1-5"])])),
    });
    const written = [...new URLSearchParams(buildQs(all)).keys()];
    // Read, never written: legacy links' `subgroups=`, the `region=` shorthand, and the
    // retired CoL-differences card's params (read as match keys).
    const readOnly = ["subgroups", "region", "colMatch", "colReasons"];
    // Neither read nor written, but still the dashboard's to drop from an old
    // link: `ui=panes`, from when the panes were an option.
    const retired = ["ui"];
    expect([...written, ...readOnly, ...retired].sort()).toEqual([...OWN_PARAM_NAMES].sort());
  });
});

describe("dashboardHref", () => {
  it("is the bare path for the default state", () => {
    expect(dashboardHref({})).toBe("/");
  });

  it("names only the fields given, in buildQs' own form", () => {
    expect(dashboardHref({ search: "Panthera leo" })).toBe("/?search=Panthera+leo");
    expect(dashboardHref({ taxa: new Set(["mammals"]), species: "sis-15951", tab: "gbif" })).toBe("/?taxa=mammals&species=sis-15951");
    const state = parseParams("?view=new-assessments&taxa=rodentia&categories=CR&species=col-ABC&tab=redlist");
    expect(dashboardHref(state)).toBe(`/${buildQs(state)}`);
  });

  it("links to a node of the taxa tree by its internal id", () => {
    // A display root is its own selection; a node below one is the root plus
    // itself as the sub-group, written as the one flat token.
    expect(dashboardHref(taxaSelectionForNode("mammals"))).toBe("/?taxa=mammals");
    expect(dashboardHref(taxaSelectionForNode("inv-corals"))).toBe("/?taxa=corals");
    expect(dashboardHref(taxaSelectionForNode("mammals~order:rodentia"))).toBe("/?taxa=mammals~rodentia");
    expect(dashboardHref({ viewMode: "new-assessments", ...taxaSelectionForNode("ssc-small-mammal"), species: "col-ABC" }))
      .toBe("/?view=new-assessments&taxa=ssc-small-mammal&species=col-ABC");
    // What the link selects is what clicking the row selects.
    expect(parseParams("?taxa=corals")).toMatchObject(taxaSelectionForNode("inv-corals"));
  });

  it("carries a breakdown row, with its id list", () => {
    const row = { nodeId: "mammals~order:rodentia", rank: "family" as const, name: "Muridae" };
    expect(serializeBreakdown(row)).toBe("mammals~order:rodentia:family:Muridae");
    expect(serializeBreakdown({ ...row, onlyIds: [1, 2] })).toBe("mammals~order:rodentia:family:Muridae:only:1,2");
    expect(serializeBreakdown({ ...row, onlyIds: [], excludeIds: [3] })).toBe("mammals~order:rodentia:family:Muridae:excl:3");
    const href = dashboardHref({ ...taxaSelectionForNode(row.nodeId), breakdown: { ...row, onlyIds: [1, 2] } });
    expect(href).toBe("/?taxa=mammals~rodentia&bd=mammals~order:rodentia:family:Muridae:only:1,2");
    expect(parseParams(href.slice(1)).breakdown).toEqual({ ...row, onlyIds: [1, 2] });
  });

  it("links to a taxa token with a credit filter (the candidates table's rows)", () => {
    const href = dashboardHref({ ...taxaSelectionForToken("mammals~rodentia"), assessors: new Set(["Smith, J."]) });
    expect(href).toBe("/?taxa=mammals~rodentia&assessors=Smith,+J.");
    expect([...parseParams(href.slice(1)).assessors]).toEqual(["Smith, J."]);
  });
});

describe("systems= (realms)", () => {
  it("reads a realm in any case as its proper name, and drops unknown ones", () => {
    const s = parseParams("?systems=freshwater,MARINE,Inland,Terrestrial");
    expect([...s.systems]).toEqual(["Freshwater", "Marine", "Terrestrial"]);
    expect(buildQs(s)).toBe("?systems=Freshwater,Marine,Terrestrial");
  });

  it("reads nothing at all from an unknown value", () => {
    expect(parseParams("?layout=realm&systems=freshwatr").systems.size).toBe(0);
  });
});
