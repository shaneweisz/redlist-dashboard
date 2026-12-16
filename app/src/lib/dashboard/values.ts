/**
 * The dashboard view's own vocabulary and small pure helpers: which detail
 * tabs exist, what each chart leaves out of the filter, where a species sits
 * on the triage, and how a few values are worded.
 */
import type React from "react";
import { gbifRecordCount, gbifRecordsSinceAssessment, type GbifRecordMode, gbifKeyParts, gbifMetricValue, type GbifRangeKey, type GbifMetric } from "@/lib/gbif-records";
import { THREATENED_CATEGORIES } from "@/config/taxa";
import { type FilterAxis } from "@/lib/species-filters";
import { COL_RELEASE_PLAIN, COL_RELEASE_URL } from "@/lib/taxonomy-utils";
import { describedListsFor } from "@/config/described-lists";
import { TAXON_GROUP_NAMES } from "@/config/taxonomy-groups";
import { type TriageGroup } from "@/hooks/useFilterParams";
import { type RedListSpecies } from "@/hooks/useRedListSpeciesQuery";
import { yearsSince } from "@/lib/outdated";

import type { CreditRole } from "@/lib/credit-candidates";

// Species list is served by the DuckDB/Parquet-backed /api/redlist/species route.
export const SPECIES_API = "/api/redlist/species";

export type DetailTab = "gbif" | "literature" | "redlist" | "wikipedia" | "cites" | "candidates" | "col" | "eol" | "links";

/** Tab names that appear in shared links but are no longer tabs of their own. */
export type LegacyDetailTab = DetailTab | "assessors" | "reviewers";

// Encyclopedia of Life tab is hidden for now. The tab, its panel and the
// /api/eol routes are all still here — flip this back to true to bring it back.
export const SHOW_EOL_TAB = false;

// Wikipedia tab is hidden for now. The tab, its panel and the WikipediaSummary
// component are all still here — flip this back to true to bring it back.
export const SHOW_WIKIPEDIA_TAB = false;

// A ?tab=eol link (or a stale one) shouldn't strand the user on a tab with no
// button in the bar, so fall back to the default tab while EoL is hidden.
export function visibleTab(tab: LegacyDetailTab | null | undefined): DetailTab {
  if (!tab) return "gbif";
  // The Suggested Assessors and Suggested Reviewers tabs merged into one tab with
  // a credit-line toggle; a link naming either still opens it (on that role — see
  // roleFromLegacyTab).
  if (tab === "assessors" || tab === "reviewers") return "candidates";
  if (tab === "eol" && !SHOW_EOL_TAB) return "gbif";
  if (tab === "wikipedia" && !SHOW_WIKIPEDIA_TAB) return "gbif";
  return tab;
}

/** The credit line a legacy ?tab= asked for, so such a link lands where it meant to. */
export function roleFromLegacyTab(tab: LegacyDetailTab | null | undefined): CreditRole | null {
  return tab === "assessors" || tab === "reviewers" ? tab : null;
}

// Use RedListSpecies from the hook; alias for convenience
export type Species = RedListSpecies;

/**
 * A species as the view shows it in a GBIF record mode: the count and the
 * since-assessment count for that mode, and for a Not Evaluated species the
 * countries its records come from (its countries are GBIF's, unlike an assessed
 * species' Red List range). The cached rows are left as they arrived, so
 * switching mode re-derives from them.
 */
export function inGbifMode(s: Species, mode: GbifRecordMode): Species {
  // Kept per cached row and mode: copying ~175k rows (All Species) took
  // seconds, and a row's copy never changes, so each is made once.
  const memo = inGbifModeMemo[mode];
  let out = memo.get(s);
  if (!out) {
    out = {
      ...s,
      gbif_records: gbifRecordCount(s, mode),
      gbif_records_since_assessment: gbifRecordsSinceAssessment(s, mode),
      countries: mode === "all" && s.category === "NE" && s.gbif_all_records_countries ? s.gbif_all_records_countries : s.countries,
    };
    memo.set(s, out);
  }
  return out;
}

export const inGbifModeMemo: Record<GbifRecordMode, WeakMap<Species, Species>> = { all: new WeakMap(), georeferenced: new WeakMap() };

// Season chip options for the Habitat card's season multi-select — full IUCN
// labels (used for matching and as the button title) paired with a shorter
// display label so five chips fit in a narrow card.
export const HABITAT_SEASON_OPTIONS: { value: string; short: string }[] = [
  { value: "Resident", short: "Resident" },
  { value: "Breeding Season", short: "Breeding" },
  { value: "Non-Breeding Season", short: "Non-breeding" },
  { value: "Passage", short: "Passage" },
  { value: "Seasonal Occurrence Unknown", short: "Unknown" },
];

// Importance dropdown options — same checkbox-multi-select shape as season,
// covering all 3 possible parseHabitatEntries().importance values.
export type CreditChartMode = "assessors" | "reviewers" | "facilitators" | "contributors" | "institutions";

export const HABITAT_IMPORTANCE_OPTIONS: { value: string; short: string }[] = [
  { value: "Major", short: "Major" },
  { value: "Not major", short: "Minor" },
  { value: "Unknown", short: "Unknown" },
];

// Suitability dropdown options — same checkbox-multi-select shape as importance,
// covering all 3 possible parseHabitatEntries().suitability values.
export const HABITAT_SUITABILITY_OPTIONS: { value: string; short: string }[] = [
  { value: "Suitable", short: "Suitable" },
  { value: "Marginal", short: "Marginal" },
  { value: "Unknown", short: "Unknown" },
];

export const skipSet = (...axes: FilterAxis[]): ReadonlySet<FilterAxis> => new Set(axes);

// A chart's own axis, so its bars keep showing what clicking them would select.
export const SKIP_YEARS = skipSet("years", "assessmentYears");

export const SKIP_OBS = skipSet("obs");

export const SKIP_LITERATURE = skipSet("literature");

export const SKIP_PRIORITY = skipSet("priority");

// The Assessment text card counts what its query leaves of everything else.
export const SKIP_TEXT = skipSet("text");

// The reassessment triage skips the filters on its own axes, so it can show
// (dimmed) what they leave out: a box there sets the Assessment Year filter
// and, on the GBIF y axis, the GBIF selection it plots.
export const SKIP_TRIAGE = skipSet("priority", "assessmentYears", "triageGbif");

export const SKIP_TRIAGE_ROWS = skipSet("priority", "assessmentYears");


export const SKIP_ASSESSMENT_COUNTS = skipSet("assessmentCounts");

export const SKIP_COUNTRIES = skipSet("countries");

// The charts and chip rows that used to carry their own copy of the clause
// list, each leaving out only its own axis; and the species table, which
// leaves out nothing.
export const SKIP_CATEGORIES = skipSet("categories");

export const SKIP_SYSTEMS = skipSet("systems");

export const SKIP_TRENDS = skipSet("trends");

export const SKIP_MOVEMENT = skipSet("movement");

export const SKIP_CHECKLIST = skipSet("checklist");

export const SKIP_GROWTH_FORMS = skipSet("growthForms");

export const SKIP_NONE = skipSet();

// Threats, Criteria and Habitat additionally ignore the endemics and growth-form
// toggles. That is inherited behaviour, not a principle — preserved here so this
// refactor changes no number, and now at least visible rather than buried in
// three separately-drifting copies of the clause list.
export const SKIP_THREATS = skipSet("threats", "endemics", "growthForms");

// CR/EN/VU as a Set, for the Threats chart's "threatened only" scope.
export const THREATENED_SET = new Set<string>(THREATENED_CATEGORIES);

export const SKIP_CRITERIA = skipSet("criteria", "endemics", "growthForms");

export const SKIP_HABITAT = skipSet("habitat", "endemics", "growthForms");

// The credits chart cross-filters against the OTHER credit types itself (see
// buildCreditChart), so it skips all five here.
export const SKIP_CREDITS = skipSet("assessors", "reviewers", "facilitators", "contributors", "institutions");

// The revision chart's own two axes are one filter (matchesColFilter). It
// inherits the same endemics/growth-form blind spot as the three above, having
// been written from the Criteria chart's clause list.
export const SKIP_REVISION = skipSet("revision", "endemics", "growthForms");

// yearsSince per assessment date, for today: ~175k species share a few thousand
// dates, and the triage scatter asks for every one on each metric switch.
export let yearsCacheDay = -1;

export const yearsCache = new Map<string, number>();

export function cachedYearsSince(date: string): number {
  const today = Math.floor(Date.now() / 86_400_000); // the UTC day, cheaply
  if (today !== yearsCacheDay) { yearsCache.clear(); yearsCacheDay = today; }
  let y = yearsCache.get(date);
  if (y === undefined) { y = yearsSince(date); yearsCache.set(date, y); }
  return y;
}

/** The full names a credit field holds across a taxon (lower case), for a
 *  filter's exact matches (lib/credit-match's creditMatcher); null with no selection. */
export function knownCredits(selected: Set<string>, get: (s: Species) => string[], species: readonly Species[]): Set<string> | null {
  if (selected.size === 0) return null;
  const known = new Set<string>();
  for (const s of species) for (const n of get(s)) known.add(n.toLowerCase());
  return known;
}

/** Years since an assessed species' latest assessment (0 for one dated after
 *  the sync); null for not evaluated or undated. The triage's x. */
export function assessedYearsAgo(s: Species): number | null {
  if (s.category === "NE" || !s.assessment_date) return null;
  const years = cachedYearsSince(s.assessment_date);
  return isNaN(years) ? null : Math.max(0, years);
}

/** Where a species sits on the triage scatter for a y-axis key; null when it has no date or no value. */
export function priorityOf(s: Species, key: GbifRangeKey): { years: number; value: number } | null {
  if (s.category === "NE" || !s.assessment_date) return null;
  const years = cachedYearsSince(s.assessment_date);
  if (isNaN(years)) return null;
  let value = gbifMetricValue(s, key);
  // An assessment dated after the sync has no "since assessment" window yet
  // (the sync leaves New empty, and the table shows "—"). On the scatter it
  // belongs where a just-assessed species sits: nothing new, at 0 years.
  if (value == null && years < 0 && gbifRecordCount(s, gbifKeyParts(key).mode) != null) value = 0;
  return value == null ? null : { years: Math.max(0, years), value };
}

export const compactNumber = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

/** A single species' GBIF value for the chart's metric: "7.3K" records, or "16%" new. */
export function formatSingleGbif(value: number | null, metric: GbifMetric): string {
  if (value == null) return "—";
  return metric === "pctNew" ? `${Math.round(value)}%` : compactNumber.format(value);
}

/** Time since a single species' assessment, exactly: "1.5 years", or months under a year. */
export function formatTimeSince(date: string, now = new Date()): string {
  const years = yearsSince(date, now);
  if (years < 1) {
    const months = Math.max(0, Math.floor(years * 12));
    return months === 0 ? "<1 month" : `${months} month${months === 1 ? "" : "s"}`;
  }
  const y = years.toFixed(1).replace(/\.0$/, "");
  return `${y} year${y === "1" ? "" : "s"}`;
}

/** A chip click: select just this one (or clear it if it was the only one); cmd/ctrl-click toggles it in a multi-selection. */
export function chipSelection<T>(prev: Set<T>, value: T, e: React.MouseEvent): Set<T> {
  if (e.metaKey || e.ctrlKey) {
    const next = new Set(prev);
    if (next.has(value)) next.delete(value); else next.add(value);
    return next;
  }
  if (prev.size === 1 && prev.has(value)) return new Set();
  return new Set([value]);
}

export const GBIF_METRICS: readonly GbifMetric[] = ["total", "new", "pctNew"];

/** The triage scatter's y metric, spelt out (its axis title is "GBIF records: [this ▾]"). */
export const TRIAGE_METRIC_LABEL: Record<GbifMetric, string> = { total: "Total", new: "New since assessment", pctNew: "% new since assessment" };

/** Selected years as runs of consecutive years, newest first, each newest first: {2014..2016, 2021} → [["2021"], ["2016", "2015", "2014"]]. */
export function yearRuns(years: Iterable<string>): string[][] {
  const sorted = [...years].sort((a, b) => Number(b) - Number(a));
  const runs: string[][] = [];
  for (const y of sorted) {
    const last = runs[runs.length - 1];
    if (last && Number(last[last.length - 1]) - Number(y) === 1) last.push(y);
    else runs.push([y]);
  }
  return runs;
}

/** 1234 → "1.2K", 250000 → "250K": a triage chip's record counts. */
export const compactCount = (n: number) => new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);

/** The reassessment triage's categorical y axes, as its picker names them, and their rows' noun. */
export const TRIAGE_GROUP_LABEL: Record<TriageGroup, string> = {
  assessors: "Assessor", reviewers: "Reviewer", facilitators: "Facilitator", institutions: "Institution",
  countries: "Country", ocean: "Ocean (FAO area)", realm: "Realm", specialistGroups: "Specialist Group",
};

export const TRIAGE_GROUP_NOUN_ONE: Record<TriageGroup, string> = {
  assessors: "assessor", reviewers: "reviewer", facilitators: "facilitator", institutions: "institution",
  countries: "country", ocean: "FAO area", realm: "realm", specialistGroups: "specialist group",
};

export const TRIAGE_GROUP_NOUN: Record<TriageGroup, string> = {
  assessors: "assessors", reviewers: "reviewers", facilitators: "facilitators", institutions: "institutions",
  countries: "countries", ocean: "FAO areas", realm: "realms", specialistGroups: "specialist groups",
};

/** Rows per page on a categorical y axis: fewer in home's shorter panel. */
/** Rows a page on a categorical axis, everywhere: few, so each is tall and the page doesn't overwhelm. */
export const TRIAGE_ROWS_PER_PAGE = 10;

/** Realms in their usual order, not by count. */
export const REALM_ORDER = ["Terrestrial", "Freshwater", "Marine"];

/** The first-assessment triage's one colour (every dot is not evaluated):
 *  the Year Described chart's blue, so the two read as the same data. */
export const NE_TRIAGE_COLORS: Record<string, string> = { NE: "#3b82f6" };

/** Red List categories in the triage legend, in severity order. RE and NA
 *  exist only in regional assessments (lib/region-scope.ts): shown when plotted. */
export const TRIAGE_LEGEND = ["EX", "EW", "RE", "CR", "EN", "VU", "NT", "LC", "DD", "NA"] as const;

export const REGIONAL_ONLY_CATEGORIES: ReadonlySet<string> = new Set(["RE", "NA"]);

// Info note on the toggle's Not Evaluated count.
export const NE_COUNT_NOTE = `Counted according to the taxonomy of ${COL_RELEASE_PLAIN}.`;

/**
 * The note for these groups' Awaiting count: whose list it is counted by. The
 * Catalogue of Life's, unless a group has its own (src/config/described-lists.ts).
 */
export function neCountNote(taxonGroups: readonly string[], realm = false): string {
  const lists = describedListsFor(taxonGroups, { label: COL_RELEASE_PLAIN, url: COL_RELEASE_URL });
  const groupNames = (gs: string[]) => gs.map((g) => (TAXON_GROUP_NAMES[g] ?? g).toLowerCase()).join(", ");
  const own = lists.filter((l) => l.kind !== "col");
  if (own.length === 0) return realm ? NE_REALM_COUNT_NOTE : NE_COUNT_NOTE;
  if (lists.length === 1) {
    const l = lists[0];
    if (l.kind === "redlist") return "None: the Red List follows BirdLife International's checklist, and every species on it is assessed.";
    const matched = l.kind === "mdd" ? " An unassessed species is one no assessment matches by name, synonym or spelling." : "";
    return `Counted according to ${l.label}, the list IUCN's Red List Table 1a counts ${groupNames(l.groups)} by.${matched}`;
  }
  return `Counted according to the taxonomy of ${COL_RELEASE_PLAIN}, except ${own.map((l) => `${groupNames(l.groups)}, by ${l.label}`).join("; ")}.`;
}
/** The same under a realm: an unassessed species' realm is CoL's (issue #634). */
export const NE_REALM_COUNT_NOTE = `Counted according to the taxonomy of ${COL_RELEASE_PLAIN}, in the realm its environment field gives each species; a few species it gives none are left out.`;

/** What a species' table row and its detail panel both work from. `gbifUrl`
 *  is the row's lazily fetched GBIF page, the key's source for a species the
 *  list has no key for. */
export function speciesRowFacts(s: Species, gbifUrl?: string | null) {
  const assessmentDateObj = s.assessment_date ? new Date(s.assessment_date) : null;
  const assessmentYear = assessmentDateObj ? assessmentDateObj.getFullYear() : null;
  const yearsSinceAssessment = assessmentDateObj
    ? Math.floor(yearsSince(assessmentDateObj))
    : null;
  const gbifSpeciesKey = s.gbif_species_key || gbifUrl?.split('/').pop() || null;
  // Suggested Assessors/Reviewers rank people over THIS species' own
  // lineage (its taxon group down to its genus), not over whatever taxon
  // is selected — so the ranking is the same wherever you reached the
  // species from. See getCreditCandidates.
  const candidateSpecies = {
    taxonGroup: s.taxon_group,
    scientificName: s.scientific_name,
    className: s.class_name,
    orderName: s.order_name,
    family: s.family,
    countries: s.countries,
  };
  return { assessmentYear, yearsSinceAssessment, gbifSpeciesKey, candidateSpecies };
}
