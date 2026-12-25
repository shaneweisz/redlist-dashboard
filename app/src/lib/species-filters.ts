/**
 * The dashboard's species filters as pure functions: which species a set of
 * filters keeps. RedListView binds them to the URL state (useFilterParams'
 * `filters`) and every chart, chip count and the species table ask the one
 * predicate, so they cannot disagree about what a filter means.
 *
 * Adding a filter: its schema entry (lib/filter-params.ts) puts it in
 * `filters`; its clause goes in speciesFilter below, with an axis name if a
 * chart needs to leave it out.
 */
import { THREATENED_CATEGORIES } from "@/config/taxa";
import type { RedListSpecies } from "@/hooks/useRedListSpeciesQuery";
import { inAssessmentSelection } from "@/lib/assessment-date-range";
import { creditMatcher } from "@/lib/credit-match";
import { parseCriteriaCodes } from "@/lib/criteria";
import { inPlaces } from "@/lib/fao-areas";
import type { FilterState } from "@/lib/filter-params";
import { matchesMatchFilter } from "@/lib/gbif-match";
import { matchesGbifRanges, type GbifRangeKey } from "@/lib/gbif-records";
import { matchesHabitatFilter } from "@/lib/habitat-filter";
import { matchesLiteratureRanges, type LiteratureRangeKey } from "@/lib/literature";
import { yearsSince } from "@/lib/outdated";
import { parseAssessors, parseInstitutions } from "@/lib/parseAssessors";
import { checklistOf } from "@/lib/col-sources";
import { inRealms } from "@/lib/realms";

/**
 * The species table's name filter: a case-insensitive substring of the
 * scientific or the common name. The query is lower-cased here, once, rather
 * than by whoever sets it: the header search bar writes `search=Panthera leo`
 * as the name is spelt, and a link can carry any casing, and matching used to
 * wait on the filter box's debounce to lower-case it (or never match, where
 * the box isn't shown).
 */
export function nameSearchPredicate(
  query: string,
): (s: { scientific_name: string; common_name?: string | null }) => boolean {
  const needle = query.toLowerCase();
  if (!needle) return () => true;
  return (s) =>
    s.scientific_name.toLowerCase().includes(needle) ||
    !!s.common_name?.toLowerCase().includes(needle);
}

/** The Years Since Assessed chart's bars, oldest last. */
export const YEAR_RANGES = [
  { range: "<1 year", shortRange: "<1y", minYear: 0 },
  { range: "1-5 years", shortRange: "1-5y", minYear: 1 },
  { range: "5-10 years", shortRange: "5-10y", minYear: 5 },
  { range: "10-20 years", shortRange: "10-20y", minYear: 10 },
  { range: "20+ years", shortRange: ">20y", minYear: 20 },
] as const;

export type YearRange = (typeof YEAR_RANGES)[number]["range"];

/**
 * Which bar a number of years since assessment falls in: each bar runs from
 * its minYear up to, not including, the next one's. The chart's counts and the
 * filter a bar click applies both ask this, so a bar selects what it counts.
 * null for NaN (an unparseable date).
 */
export function yearRangeOf(years: number): YearRange | null {
  if (Number.isNaN(years)) return null;
  let found: YearRange = YEAR_RANGES[0].range;
  for (const r of YEAR_RANGES) if (years >= r.minYear) found = r.range;
  return found;
}

/**
 * Does an assessment date fall in one of the selected Years Since Assessed
 * bars? Years are counted to `asOf` (the data's sync date), like the Outdated
 * toggle and the summary table's counts: the "10-20 years" bar and Outdated
 * then agree on which side of ten years a species is, where counting to today
 * moved species between bars as the days since the last sync went by. No
 * selection matches everything; no date matches no bar.
 */
export function matchesYearRanges(assessmentDate: string | null, ranges: ReadonlySet<string>, asOf: Date | undefined): boolean {
  if (ranges.size === 0) return true;
  if (!assessmentDate) return false;
  const range = yearRangeOf(yearsSince(assessmentDate, asOf));
  return range != null && ranges.has(range);
}

/**
 * Was the assessment made in one of the selected values? They are calendar
 * years (the chart's bars) or month ranges (a triage box): lib/assessment-date-range.
 */
export function matchesAssessmentYears(assessmentDate: string | null, years: ReadonlySet<string>): boolean {
  if (years.size === 0) return true;
  if (!assessmentDate) return false;
  return inAssessmentSelection(assessmentDate, years);
}

/**
 * A species' number of assessments as a chart-bar label. 5+ collapses the long
 * tail (a handful of species have 8-9 historical assessments) into one bar.
 */
export function assessmentCountBucket(count: number | null | undefined): string {
  const n = count ?? 1;
  return n >= 5 ? "5+" : String(n);
}

/** CR/EN/VU, for the threat filter's "threatened only" scope. */
const THREATENED: ReadonlySet<string> = new Set(THREATENED_CATEGORIES);

/**
 * The threat filter. Two parts:
 *  - the code match itself: prefix-based, so picking a top-level category
 *    ("11") matches every sub-threat under it ("11.1", "11.4", …);
 *  - the scope: under the default "threatened" scope a threat selection ALSO
 *    excludes non-threatened species. IUCN's feedback is that threat coding is
 *    only reliable for CR/EN/VU assessments, so filtering by a threat shouldn't
 *    surface species whose threat data isn't trustworthy — and the Threats
 *    chart's bars then count exactly the species that clicking them selects.
 *    "All species" opts back in to the fuller data.
 * Inert while nothing is selected: the scope narrows the threat axis, it is
 * not a standing "threatened only" filter on the whole dashboard.
 */
export function matchesThreats(
  s: Pick<RedListSpecies, "category" | "threat_codes">,
  threats: ReadonlySet<string>,
  scope: FilterState["threatsScope"],
): boolean {
  if (threats.size === 0) return true;
  if (scope === "threatened" && !THREATENED.has(s.category)) return false;
  return s.threat_codes?.some(tc => Array.from(threats).some(sel => tc === sel || tc.startsWith(sel + "."))) ?? false;
}

/**
 * Endemic: in one country or, for a plant awaiting assessment, in one WCVP area
 * shared between countries (Borneo), which doesn't say which of them it is in.
 */
export function isEndemic(s: Pick<RedListSpecies, "countries" | "native_one_area">): boolean {
  return s.countries.length === 1 || !!s.native_one_area;
}

/**
 * The criteria filter: a species matches a selected code when its criteria
 * string satisfies it or anything beneath it ("B1" matches "B1ab(iii)").
 */
export function matchesCriteria(criteria: string | null | undefined, selected: ReadonlySet<string>): boolean {
  if (selected.size === 0) return true;
  return parseCriteriaCodes(criteria).some(code => Array.from(selected).some(sel => code === sel || code.startsWith(sel)));
}

/** The five credit lines of an assessment, by their filter's name. */
export const CREDIT_AXES = ["assessors", "reviewers", "facilitators", "contributors", "institutions"] as const;
export type CreditAxis = (typeof CREDIT_AXES)[number];

/**
 * The names on each credit line of a species' latest assessment. These are
 * denormalized inline on the species list, so the filters work without the
 * full history array (which is fetched lazily for the detail panel).
 * Institutions are organisations, not people — see parseInstitutions.
 */
export const creditNames: Record<CreditAxis, (s: CreditedSpecies) => string[]> = {
  assessors: (s) => parseAssessors(s.latest_assessors),
  reviewers: (s) => parseAssessors(s.latest_reviewers),
  facilitators: (s) => parseAssessors(s.latest_facilitators),
  contributors: (s) => parseAssessors(s.latest_contributors),
  institutions: (s) => parseInstitutions(s.latest_institutions),
};
type CreditedSpecies = Pick<RedListSpecies,
  "latest_assessors" | "latest_reviewers" | "latest_facilitators" | "latest_contributors" | "latest_institutions">;

/**
 * A credit filter: a species passes when one of its names does. How a name
 * matches is lib/credit-match's creditMatcher: a selection that is someone's
 * full name matches only them, any other text as a case-insensitive
 * substring, so a hand-written ?assessors= link can name a person without
 * their full spelling. Which selections are full names depends on the names
 * credited across the taxon, so the view builds `test` from those; without
 * one every selection is a substring.
 */
export function creditPredicate(
  axis: CreditAxis,
  selected: ReadonlySet<string>,
  test: (name: string) => boolean = creditMatcher(selected, null),
): (s: CreditedSpecies) => boolean {
  if (selected.size === 0) return () => true;
  const names = creditNames[axis];
  return (s) => names(s).some(test);
}

/**
 * The filter axes a cross-filter chart can opt out of — see speciesFilter.
 * Naming follows the URL params where they exist, so a skip set reads against
 * the address bar.
 */
export type FilterAxis =
  | "search" | "categories" | "countries" | "years" | "assessmentYears" | "obs"
  | "assessmentCounts" | "systems" | "trends" | "movement" | "threats" | "criteria"
  | "habitat" | "endemics" | "growthForms" | "specialistGroups" | CreditAxis | "revision" | "checklist" | "priority" | "text" | "place" | "literature"
  // The GBIF selection the reassessment triage plots (its own y axis).
  | "triageGbif";

/** The URL-state fields the predicate reads (a subset of useFilterParams' `filters`). */
export type SpeciesFilters = Pick<FilterState,
  | "search" | "categories" | "countries" | "yearRanges" | "assessmentYears" | "gbifRanges"
  | "assessmentCounts" | "systems" | "populationTrends" | "movementPatterns" | "threats" | "threatsScope"
  | "criteria" | "habitat" | "habitatBreadth" | "habitatImportance" | "habitatSeasons" | "habitatSuitability"
  | "endemicsOnly" | "growthForms" | "specialistGroups" | CreditAxis | "match" | "checklists" | "literatureRanges">;

/** What the predicate needs beside the filters themselves. */
export interface SpeciesFilterContext {
  /** The data's sync date: what "years since assessed" is counted to. */
  asOf: Date | undefined;
  /** The GBIF Records chart's own selection key: what skipping "obs" leaves out. */
  gbifChartKey: GbifRangeKey;
  /** The Literature chart's own selection key: what skipping "literature" leaves out. */
  literatureChartKey?: LiteratureRangeKey;
  /** The key the reassessment triage plots: what skipping "triageGbif" leaves out. */
  triageGbifKey?: GbifRangeKey;
  /** Each credit filter's name test, from the names credited across the taxon (see creditPredicate). */
  creditTests?: Partial<Record<CreditAxis, (name: string) => boolean>>;
  /** The triage scatter's selection ("priority"), which is the view's to work out. */
  matchesTriage?: (s: RedListSpecies) => boolean;
  /**
   * The Assessment text filter ("text"): whether the species' assessment is
   * among those its query matched — server-answered, so the view passes it in.
   */
  matchesText?: (s: RedListSpecies) => boolean;
  /**
   * The Place filter ("place"): whether GBIF has records of the species in the
   * place picked (docs/specs/place.md), likewise server-answered.
   */
  matchesPlace?: (s: RedListSpecies) => boolean;
}

export interface SpeciesFilter {
  /** Does the species pass every filter, except the axes in `skip`? */
  matches(s: RedListSpecies, skip: ReadonlySet<FilterAxis>): boolean;
  /** Each credit filter on its own: the credits chart applies the other four itself. */
  credit: Record<CreditAxis, (s: RedListSpecies) => boolean>;
}

/**
 * One filter predicate for every cross-filter chart.
 *
 * Each chart shows what WOULD match if you clicked a bar, so each applies
 * every filter except the axis it is itself the control for — Threats applies
 * everything but the threat selection, and so on. That used to be twelve
 * hand-maintained copies of the same clause list, which drifted: the
 * taxonomic-revision filter was added to all twelve and still missed the
 * credits chart, which then reported unfiltered counts until it was spotted.
 *
 * The clause list lives once, here, and each caller passes the axes it skips,
 * so "what does this chart deliberately ignore?" is a visible argument rather
 * than an absence you have to notice.
 */
export function speciesFilter(f: SpeciesFilters, ctx: SpeciesFilterContext): SpeciesFilter {
  const matchesSearch = nameSearchPredicate(f.search);
  const credit: SpeciesFilter["credit"] = {
    assessors: creditPredicate("assessors", f.assessors, ctx.creditTests?.assessors),
    reviewers: creditPredicate("reviewers", f.reviewers, ctx.creditTests?.reviewers),
    facilitators: creditPredicate("facilitators", f.facilitators, ctx.creditTests?.facilitators),
    contributors: creditPredicate("contributors", f.contributors, ctx.creditTests?.contributors),
    institutions: creditPredicate("institutions", f.institutions, ctx.creditTests?.institutions),
  };
  const habitat = {
    selectedHabitat: f.habitat,
    breadth: f.habitatBreadth,
    importance: f.habitatImportance,
    seasons: f.habitatSeasons,
    suitability: f.habitatSuitability,
  };
  const matchesTriage = ctx.matchesTriage;
  const matchesText = ctx.matchesText;
  const matchesPlace = ctx.matchesPlace;

  const matches = (s: RedListSpecies, skip: ReadonlySet<FilterAxis>): boolean => {
    if (!skip.has("search") && !matchesSearch(s)) return false;
    if (!skip.has("categories") && f.categories.size > 0 && !f.categories.has(s.category)) return false;
    if (!skip.has("countries") && f.countries.size > 0 && !inPlaces(s, f.countries)) return false;
    // Year filters are gated on NE throughout: an unassessed species has no
    // assessment date to compare against.
    if (!skip.has("years") && s.category !== "NE" && !matchesYearRanges(s.assessment_date, f.yearRanges, ctx.asOf)) return false;
    if (!skip.has("assessmentYears") && s.category !== "NE" && !matchesAssessmentYears(s.assessment_date, f.assessmentYears)) return false;
    // Every GBIF Records selection (six: Total / New / % New, each all records
    // or georeferenced) must hold, the way assessors and reviewers combine.
    // Skipping "obs" leaves out only the chart's own key, so its bars keep
    // showing what clicking would select.
    // The reassessment triage likewise leaves out the key it plots ("triageGbif").
    if (!matchesGbifRanges(s, f.gbifRanges, skip.has("obs") ? ctx.gbifChartKey : skip.has("triageGbif") ? ctx.triageGbifKey : undefined)) return false;
    // The Literature chart's four selections the same way: its own key is the one it skips.
    if (!matchesLiteratureRanges(s, f.literatureRanges, skip.has("literature") ? ctx.literatureChartKey : undefined)) return false;
    if (!skip.has("assessmentCounts") && f.assessmentCounts.size > 0 && !f.assessmentCounts.has(assessmentCountBucket(s.assessment_count))) return false;
    if (!skip.has("systems") && !inRealms(s.systems, f.systems)) return false;
    if (!skip.has("trends") && f.populationTrends.size > 0 && (!s.population_trend || !f.populationTrends.has(s.population_trend))) return false;
    if (!skip.has("movement") && f.movementPatterns.size > 0 && (!s.movement_pattern || !f.movementPatterns.has(s.movement_pattern))) return false;
    if (!skip.has("threats") && !matchesThreats(s, f.threats, f.threatsScope)) return false;
    if (!skip.has("criteria") && !matchesCriteria(s.criteria, f.criteria)) return false;
    if (!skip.has("endemics") && f.endemicsOnly && !isEndemic(s)) return false;
    if (!skip.has("growthForms") && f.growthForms.size > 0 && !s.growth_forms?.some(gf => f.growthForms.has(gf))) return false;
    if (!skip.has("specialistGroups") && f.specialistGroups.size > 0 && !f.specialistGroups.has(s.specialist_group ?? "")) return false;
    if (!skip.has("assessors") && !credit.assessors(s)) return false;
    // The five habitat filters as one predicate, since importance/season both
    // need the full parsed entry list: cheaper to parse once per species.
    if (!skip.has("habitat") && !matchesHabitatFilter(s.habitat_codes, habitat)) return false;
    if (!skip.has("reviewers") && !credit.reviewers(s)) return false;
    if (!skip.has("facilitators") && !credit.facilitators(s)) return false;
    if (!skip.has("contributors") && !credit.contributors(s)) return false;
    if (!skip.has("institutions") && !credit.institutions(s)) return false;
    // "revision": the GBIF matching card's filter (lib/gbif-match.ts); the card's own tally skips it.
    if (!skip.has("revision") && !matchesMatchFilter(s, f.match)) return false;
    // Not Evaluated species only, as the Described Year filter: an assessed species' checklist is its match's.
    if (!skip.has("checklist") && s.category === "NE" && f.checklists.size > 0 && !f.checklists.has(checklistOf(s) ?? "")) return false;
    if (!skip.has("priority") && matchesTriage && !matchesTriage(s)) return false;
    if (!skip.has("text") && matchesText && !matchesText(s)) return false;
    if (!skip.has("place") && matchesPlace && !matchesPlace(s)) return false;
    return true;
  };

  return { matches, credit };
}
