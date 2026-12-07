"use client";

import { withRegion } from "@/lib/region-scope";
import { loadAssessment } from "@/lib/redlist/assessment";
import { loadThumbnail } from "@/lib/redlist/inat-thumbnail";
import React, { useState, useEffect, useRef, useMemo, useCallback, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import TaxaSummary, { type SelectedRow } from "./TaxaSummary";
import { taxonRankName } from "@/lib/taxon-rank-name";
import { parseDynamicNodeId } from "@/lib/dynamic-taxon";
import LiteratureTimeline from "../LiteratureTimeline";
import { literatureColumnNote, literatureSearchUrl, literatureLinkHref, LITERATURE_LINK_NOTE } from "@/lib/literature";
import { GBIF_CHECKLIST_KEY, gbifOccurrenceParams } from "@/lib/gbif";
import { DEFAULT_GBIF_RECORD_MODE, GBIF_RECORD_MODES, GBIF_RECORD_MODE_LABEL, gbifRecordCount, gbifRecordsSinceAssessment, sinceAssessmentStart, type GbifRecordMode,
  GBIF_RANGE_KEYS, GBIF_METRIC_LABEL, gbifRangeKeyLabel, gbifKeyParts, gbifBucketsFor, gbifBucket, gbifMetricValue, matchesGbifRanges, hasGbifRanges, gbifSelectedBuckets, gbifSelectionLabel, gbifSelectionInterval, gbifValueRangeToken, inGbifSelection, parseGbifValueRange, type GbifRangeKey, type GbifMetric } from "@/lib/gbif-records";
import { assessmentRangeForYearsAgo, assessmentSelectionYears, assessmentValueLabel, assessmentValueYearsAgo, inAssessmentSelection, parseAssessmentRange } from "@/lib/assessment-date-range";
import { countNoteText } from "@/lib/count-note";
import { MATCH_BARS, GROUP_COLOR, GROUP_TITLE, matchesMatchFilter, newMatchTally, tallyMatch, isFlagged as isMatchFlagged, isExact as isExactMatch, barLabel, barGroup, assessedHere, checklistBankUrl, type SpeciesMatch, type MatchGroup, type MatchReview, type SuggestedRecord } from "@/lib/gbif-match";
import { DATA_VERSIONS } from "@/lib/data/data-versions";
import RedListAssessments from "../RedListAssessments";
import ScopedRedListAssessments, { loadAssessmentScopes, loadScopeHistory } from "./ScopedRedListAssessments";
import CitesSummary from "../CitesSummary";
import WikipediaSummary from "../WikipediaSummary";
import EolSummary from "../EolSummary";
import TaxaIcon from "../TaxaIcon";
import PhotoCredit from "../PhotoCredit";
import { MdScatterPlot } from "react-icons/md";
import { FaInfoCircle } from "react-icons/fa";
import { LuMaximize2, LuZoomIn, LuZoomOut, LuPanelRightClose, LuPanelRightOpen, LuCircleHelp, LuDroplet, LuMapPin, LuMountain, LuMountainSnow, LuMoveRight, LuRoute, LuShuffle, LuTrendingDown, LuTrendingUp, LuWaves } from "react-icons/lu";
import type { IconType } from "react-icons";
import { type CountryStats } from "../WorldMap";
import { ALPHA2_TO_NAME } from "@/lib/countries";
import { creditMatcher } from "@/lib/credit-match";
import { faoAreaLabel, inPlaces, isFaoCode, placesOf, pickPlace, placeName } from "@/lib/fao-areas";
import { CATEGORY_COLORS, TAXA, TAXA_BY_ID, THREATENED_CATEGORIES } from "@/config/taxa";
import { speciesMatchesNode, getNodeDef, getViewRootForNode, findNode, matchesBreakdownName, breakdownDisplayName, COL_RELEASE_PLAIN } from "@/lib/taxonomy-utils";
import { dynamicNodeDisplayName } from "@/lib/dynamic-taxon";
import { search } from "@/lib/search-shards/client";
import ReviewerChart from "./ReviewerChart";
import PriorityScatter, { inTriageRowSelection, toPlotY, triageXExtent, inTriageSelection, rowY, triageTest, type PriorityBox, type PriorityPoint, type TriageRect, type TriageRow, type TriageSelection, type TriageZoom, type YScale } from "./PriorityScatter";
import { CHART_SELECT_CLASS, CHART_SEGMENTED_CLASS, ChartChip, ChartPager, chartControlClass, chartSegmentClass, CHART_MENU_PANEL_CLASS } from "./chart-controls";
import { ColLink, linkNames, NoMatchLine } from "@/components/redlist/revision-links";
import { REVISION_BARS, visibleBars, barForReason, acceptedNameSentence, GENUS_DIFFERS_REASON, RENAMED_REASON, REVISION_REASON_SHORT, REVISION_REASON_SUMMARY, revisionReasons, matchesRevisionFilter, isFlagged, colUrl, colDatasetUrl, colTaxonUrl, splitSummary, lumpSentence, type SplitSummary, newRevisionTally, tallyRevision, barTotal, REVISION_CAVEAT, colReleaseNote, type ColRevision } from "@/lib/col-revision";
import COL_RELEASE from "@/config/col-release.json";
import type { ColProvenance } from "@/app/api/col/provenance/route";
import { parseAssessors, parseInstitutions } from "@/lib/parseAssessors";
import { iucnRegionCountries, matchingRegions } from "@/lib/regions";
import { useFilterParams, isScopeLayout, TRIAGE_GROUPS, type SortField, type TriageGroup } from "@/hooks/useFilterParams";
import { HABITAT_CATEGORIES } from "@/lib/habitat-classification";
import { parseHabitatEntries, matchesHabitatFilter as matchesHabitatCriteria, coarseKnownCategories, isRestrictiveSelection, ALL_HABITAT_SEASONS, ALL_HABITAT_IMPORTANCE, ALL_HABITAT_SUITABILITY } from "@/lib/habitat-filter";
import { type RedListSpecies } from "@/hooks/useRedListSpeciesQuery";
import { useSpeciesCache } from "@/contexts/SpeciesCacheContext";
import { isOutdated, outdatedCutoffDate, yearsSince } from "@/lib/outdated";

import CandidatesTable from "../CandidatesTable";
import type { CreditRole } from "@/lib/credit-candidates";
import { getLastSearchResult, clearLastSearchResult, type SearchResult } from "../SpeciesSearchBar";
import { migratePinnedSpecies } from "@/lib/species-row-key";

// Species list is served by the DuckDB/Parquet-backed /api/redlist/species route.
const SPECIES_API = "/api/redlist/species";

type DetailTab = "gbif" | "literature" | "redlist" | "wikipedia" | "cites" | "candidates" | "col" | "eol";
/** Tab names that appear in shared links but are no longer tabs of their own. */
type LegacyDetailTab = DetailTab | "assessors" | "reviewers";

// Encyclopedia of Life tab is hidden for now. The tab, its panel and the
// /api/eol routes are all still here — flip this back to true to bring it back.
const SHOW_EOL_TAB = false;

// Wikipedia tab is hidden for now. The tab, its panel and the WikipediaSummary
// component are all still here — flip this back to true to bring it back.
const SHOW_WIKIPEDIA_TAB = false;

// A ?tab=eol link (or a stale one) shouldn't strand the user on a tab with no
// button in the bar, so fall back to the default tab while EoL is hidden.
function visibleTab(tab: LegacyDetailTab | null | undefined): DetailTab {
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
function roleFromLegacyTab(tab: LegacyDetailTab | null | undefined): CreditRole | null {
  return tab === "assessors" || tab === "reviewers" ? tab : null;
}

// Dynamically import OccurrenceMapRow to avoid SSR issues with Leaflet
const OccurrenceMapRow = dynamic(
  () => import("@/components/mapping/OccurrenceMapRow"),
  { ssr: false }
);

// iNat-only observations panel, shown when a species has no GBIF backbone match
const InatObservationsPanel = dynamic(
  () => import("../InatObservationsPanel"),
  { ssr: false }
);

// Dynamically import WorldMap to avoid SSR issues
const WorldMap = dynamic(
  () => import("../WorldMap"),
  { ssr: false }
);

// Dynamically import FilterBarChart to reduce initial bundle size (recharts is ~200KB)
const FilterBarChart = dynamic(
  () => import("./FilterBarChart"),
  { ssr: false, loading: () => <div className="h-full animate-pulse bg-zinc-200 dark:bg-zinc-800 rounded" /> }
);

// Dedicated vertical bar chart for "Year of Latest Assessment" view
const YearBarChart = dynamic(
  () => import("./YearBarChart"),
  { ssr: false, loading: () => <div className="h-full animate-pulse bg-zinc-200 dark:bg-zinc-800 rounded" /> }
);

// Simple spinner component for loading states
function Spinner({ className = "" }: { className?: string }) {
  return (
    <svg
      className={`animate-spin h-5 w-5 text-zinc-400 ${className}`}
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
    >
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
    </svg>
  );
}

// Use RedListSpecies from the hook; alias for convenience
type Species = RedListSpecies;

/**
 * A species as the view shows it in a GBIF record mode: the count and the
 * since-assessment count for that mode, and for a Not Evaluated species the
 * countries its records come from (its countries are GBIF's, unlike an assessed
 * species' Red List range). The cached rows are left as they arrived, so
 * switching mode re-derives from them.
 */
function inGbifMode(s: Species, mode: GbifRecordMode): Species {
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
const inGbifModeMemo: Record<GbifRecordMode, WeakMap<Species, Species>> = { all: new WeakMap(), georeferenced: new WeakMap() };

/** IUCN threat classification hierarchy */
const THREAT_CATEGORIES: { code: string; label: string; children: { code: string; label: string }[] }[] = [
  { code: "1", label: "Development", children: [
    { code: "1.1", label: "Housing & urban areas" }, { code: "1.2", label: "Commercial & industrial areas" }, { code: "1.3", label: "Tourism & recreation areas" },
  ]},
  { code: "2", label: "Agriculture", children: [
    { code: "2.1", label: "Crops" }, { code: "2.2", label: "Wood & pulp plantations" }, { code: "2.3", label: "Livestock farming & ranching" }, { code: "2.4", label: "Aquaculture" },
  ]},
  { code: "3", label: "Energy & Mining", children: [
    { code: "3.1", label: "Oil & gas drilling" }, { code: "3.2", label: "Mining & quarrying" }, { code: "3.3", label: "Renewable energy" },
  ]},
  { code: "4", label: "Transport", children: [
    { code: "4.1", label: "Roads & railroads" }, { code: "4.2", label: "Utility & service lines" }, { code: "4.3", label: "Shipping lanes" }, { code: "4.4", label: "Flight paths" },
  ]},
  { code: "5", label: "Harvesting", children: [
    { code: "5.1", label: "Hunting & trapping" }, { code: "5.2", label: "Gathering plants" }, { code: "5.3", label: "Logging & wood harvesting" }, { code: "5.4", label: "Fishing & harvesting" },
  ]},
  { code: "6", label: "Disturbance", children: [
    { code: "6.1", label: "Recreational activities" }, { code: "6.2", label: "War & military" }, { code: "6.3", label: "Work & other activities" },
  ]},
  { code: "7", label: "System modifications", children: [
    { code: "7.1", label: "Fire & fire suppression" }, { code: "7.2", label: "Dams & water management" }, { code: "7.3", label: "Other modifications" },
  ]},
  { code: "8", label: "Invasive species", children: [
    { code: "8.1", label: "Invasive non-native species" }, { code: "8.2", label: "Problematic native species" }, { code: "8.3", label: "Introduced genetic material" }, { code: "8.4", label: "Unknown origin species" }, { code: "8.5", label: "Viral/prion diseases" }, { code: "8.6", label: "Diseases of unknown cause" },
  ]},
  { code: "9", label: "Pollution", children: [
    { code: "9.1", label: "Domestic & urban waste water" }, { code: "9.2", label: "Industrial & military effluents" }, { code: "9.3", label: "Agricultural & forestry effluents" },
    { code: "9.4", label: "Garbage & solid waste" }, { code: "9.5", label: "Air-borne pollutants" }, { code: "9.6", label: "Excess energy (light, thermal, noise)" },
  ]},
  { code: "10", label: "Geological events", children: [
    { code: "10.1", label: "Volcanoes" }, { code: "10.2", label: "Earthquakes/tsunamis" }, { code: "10.3", label: "Avalanches/landslides" },
  ]},
  { code: "11", label: "Climate change", children: [
    { code: "11.1", label: "Habitat shifting & alteration" }, { code: "11.2", label: "Droughts" }, { code: "11.3", label: "Temperature extremes" }, { code: "11.4", label: "Storms & flooding" }, { code: "11.5", label: "Other impacts" },
  ]},
  { code: "12", label: "Other", children: [
    { code: "12.1", label: "Other threat" },
  ]},
];


interface CriteriaNode {
  code: string;
  label: string;
  children: CriteriaNode[];
}

// Roman-numeral sub-items shared by B1b/B1c/B2b/B2c ("continuing decline in" /
// "extreme fluctuations in" — same list of 5 parameters either way).
const ROMAN_NUMERAL_LABELS: Record<string, string> = {
  i: "extent of occurrence",
  ii: "area of occupancy",
  iii: "area, extent, and/or quality of habitat",
  iv: "number of locations or subpopulations",
  v: "number of mature individuals",
};
function romanChildren(prefix: string, numerals: readonly string[]): CriteriaNode[] {
  return numerals.map(r => ({ code: `${prefix}(${r})`, label: `${prefix}(${r}) — ${ROMAN_NUMERAL_LABELS[r]}`, children: [] }));
}
const B_ROMANS = ["i", "ii", "iii", "iv", "v"] as const;
function bSubclauses(num: string): CriteriaNode[] {
  return [
    { code: `B${num}a`, label: `B${num}a — Severely fragmented or few locations`, children: [] },
    { code: `B${num}b`, label: `B${num}b — Continuing decline in`, children: romanChildren(`B${num}b`, B_ROMANS) },
    { code: `B${num}c`, label: `B${num}c — Extreme fluctuations in`, children: romanChildren(`B${num}c`, B_ROMANS) },
  ];
}
function aSubclauses(num: string): CriteriaNode[] {
  return [
    { code: `A${num}a`, label: `A${num}a — Direct observation`, children: [] },
    { code: `A${num}b`, label: `A${num}b — Index of abundance`, children: [] },
    { code: `A${num}c`, label: `A${num}c — Decline in area of occupancy, extent of occurrence, and/or habitat quality`, children: [] },
    { code: `A${num}d`, label: `A${num}d — Levels of exploitation`, children: [] },
    { code: `A${num}e`, label: `A${num}e — Effects of introduced taxa, hybridization, pathogens, pollutants, competitors, or parasites`, children: [] },
  ];
}

// IUCN Red List criteria (A-E), their numbered sub-criteria (A1-A4/B1-B2/C1-C2/D1-D2/E),
// and — where the framework defines them — the sub-clause letters and roman-numeral
// qualifiers beneath those. Depth varies genuinely by branch, not just by how far someone
// bothered to fill it in: A's a-e are evidence types with no further split; B1/B2's a/b/c
// share one vocabulary, with only b/c carrying the 5 roman-numeral "declining/fluctuating
// in ___" qualifiers; C1 and D1/D2/E have no sub-clauses at all; C2's a/b differ from B's
// a/b/c entirely (population structure vs. extreme fluctuations), with only a(i)/a(ii)
// going one level deeper. See https://www.iucnredlist.org/resources/categories-and-criteria.
const CRITERIA_CATEGORIES: CriteriaNode[] = [
  { code: "A", label: "A — Population reduction", children: [
    { code: "A1", label: "A1 — Past reduction, reversible & understood & ceased", children: aSubclauses("1") },
    { code: "A2", label: "A2 — Past reduction, may not be reversible", children: aSubclauses("2") },
    { code: "A3", label: "A3 — Future reduction projected", children: aSubclauses("3") },
    { code: "A4", label: "A4 — Reduction, past and future", children: aSubclauses("4") },
  ]},
  { code: "B", label: "B — Small range", children: [
    { code: "B1", label: "B1 — Extent of occurrence", children: bSubclauses("1") },
    { code: "B2", label: "B2 — Area of occupancy", children: bSubclauses("2") },
  ]},
  { code: "C", label: "C — Small population & decline", children: [
    { code: "C1", label: "C1 — Continuing decline (quantified rate)", children: [] },
    { code: "C2", label: "C2 — Continuing decline (fragmented/fluctuating/subpopulations)", children: [
      { code: "C2a", label: "C2a — Population structure", children: [
        { code: "C2a(i)", label: "C2a(i) — No subpopulation estimated to contain more than X mature individuals", children: [] },
        { code: "C2a(ii)", label: "C2a(ii) — ~100% of individuals in one subpopulation", children: [] },
      ]},
      { code: "C2b", label: "C2b — Extreme fluctuations in number of mature individuals", children: [] },
    ]},
  ]},
  { code: "D", label: "D — Very small or restricted population", children: [
    { code: "D1", label: "D1 — Very small population", children: [] },
    { code: "D2", label: "D2 — Restricted area of occupancy / very few locations", children: [] },
  ]},
  { code: "E", label: "E — Quantitative analysis", children: [] },
];

function findCriteriaNode(nodes: CriteriaNode[], code: string): CriteriaNode | null {
  for (const node of nodes) {
    if (node.code === code) return node;
    const found = findCriteriaNode(node.children, code);
    if (found) return found;
  }
  return null;
}

// Splits a criteria string on top-level "; " or ", " separators — real assessment data
// uses both inconsistently (e.g. "B1+2c, D2" alongside "A3c; B2b(iii)") — without
// splitting on commas *inside* a roman-numeral group like "(i,ii,iii)".
function splitCriteriaTopLevel(criteria: string): string[] {
  const segments: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of criteria) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if ((ch === ";" || ch === ",") && depth === 0) {
      segments.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  if (current) segments.push(current);
  return segments.map(s => s.trim()).filter(Boolean);
}

// Parses a raw IUCN criteria string into every code it satisfies, at every level: top
// letter, number (B1), sub-clause (B1a), and roman-numeral qualifier (B1b(iii)). E.g.
// "B1ab(iii)+2ab(iii)" -> ["B1","B1a","B1b","B1b(iii)","B2","B2a","B2b","B2b(iii)"].
// Handles two real-world conventions for "+N" continuations (both seen in production
// data): full repetition ("B1ab(iii)+2ab(iii)", sub-clauses spelled out for each number)
// and B's compact form ("B1+2c", sub-clauses given once for the whole chain) — the
// compact form is only safe to assume for B, since B1/B2 share one sub-clause vocabulary,
// unlike e.g. C1/C2 which don't (so "C1+2a(i)" must NOT retroactively give C1 a sub-clause
// it doesn't have).
function parseCriteriaCodes(criteria: string | null | undefined): string[] {
  if (!criteria) return [];
  const codes = new Set<string>();
  for (const segment of splitCriteriaTopLevel(criteria)) {
    const parts = segment.split("+").map(p => p.trim()).filter(Boolean);
    if (parts.length === 0) continue;
    let letter: string | null = null;
    const parsed: { numberCode: string; rest: string }[] = [];
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const headMatch = i === 0 ? part.match(/^([A-E])(\d*)/) : part.match(/^(\d+)/);
      if (!headMatch) { if (i === 0) break; else continue; }
      if (i === 0) letter = headMatch[1];
      if (!letter) continue;
      const num = i === 0 ? headMatch[2] : headMatch[1];
      parsed.push({ numberCode: letter + num, rest: part.slice(headMatch[0].length) });
    }
    if (letter === "B") {
      const withRest = parsed.filter(p => p.rest !== "");
      if (withRest.length === 1 && parsed.length > 1) {
        const shared = withRest[0].rest;
        for (const p of parsed) p.rest = shared;
      }
    }
    for (const { numberCode, rest } of parsed) {
      codes.add(numberCode);
      const subRe = /([a-e])(?:\(([^)]*)\))?/g;
      let sm: RegExpExecArray | null;
      while ((sm = subRe.exec(rest)) !== null) {
        const subCode = numberCode + sm[1];
        codes.add(subCode);
        if (sm[2]) {
          for (const numeral of sm[2].split(",").map(x => x.trim()).filter(Boolean)) {
            codes.add(`${subCode}(${numeral})`);
          }
        }
      }
    }
  }
  return [...codes];
}

// Season chip options for the Habitat card's season multi-select — full IUCN
// labels (used for matching and as the button title) paired with a shorter
// display label so five chips fit in a narrow card.
const HABITAT_SEASON_OPTIONS: { value: string; short: string }[] = [
  { value: "Resident", short: "Resident" },
  { value: "Breeding Season", short: "Breeding" },
  { value: "Non-Breeding Season", short: "Non-breeding" },
  { value: "Passage", short: "Passage" },
  { value: "Seasonal Occurrence Unknown", short: "Unknown" },
];

// Importance dropdown options — same checkbox-multi-select shape as season,
// covering all 3 possible parseHabitatEntries().importance values.
type CreditChartMode = "assessors" | "reviewers" | "facilitators" | "contributors" | "institutions";

const CATEGORY_ORDER: Record<string, number> = {
  EX: 0, EW: 1, CR: 2, EN: 3, VU: 4, NT: 5, LC: 6, DD: 7, NE: 8,
};

/**
 * Ascending comparison of two species on one sortable column.
 *
 * Shared by the primary and the user-chosen secondary sort so "sort by X then
 * within that by Y" orders on Y exactly the way sorting by Y alone would.
 * Direction is applied by the caller (negating this) rather than passed in, so
 * the two levels can carry independent directions.
 *
 * Missing values compare as -1 throughout, which parks them at the bottom under
 * the desc default — matching how the table reads "no data" as "least".
 */
/** A date string's time, parsed once per distinct date: sorting ~175k rows
 *  compares millions of times, over only a few thousand dates. 0 for none. */
const dateMsCache = new Map<string, number>();
function dateMs(date: string | null | undefined): number {
  if (!date) return 0;
  let t = dateMsCache.get(date);
  if (t === undefined) { t = new Date(date).getTime(); dateMsCache.set(date, t); }
  return t;
}
function compareBy(field: SortField, a: Species, b: Species): number {
  switch (field) {
    case "year":
      return dateMs(a.assessment_date) - dateMs(b.assessment_date);
    case "category":
      return (CATEGORY_ORDER[a.category] ?? 99) - (CATEGORY_ORDER[b.category] ?? 99);
    case "totalGbif":
      return (a.gbif_records ?? -1) - (b.gbif_records ?? -1);
    case "newGbif":
      return (a.gbif_records_since_assessment ?? -1) - (b.gbif_records_since_assessment ?? -1);
    case "pctNewGbif": {
      const pct = (s: Species) =>
        (s.gbif_records && s.gbif_records > 0 && s.gbif_records_since_assessment != null)
          ? s.gbif_records_since_assessment / s.gbif_records : -1;
      return pct(a) - pct(b);
    }
    case "describedYear":
      return (a.described_year ?? -1) - (b.described_year ?? -1);
    case "openalexWorks":
      return (a.openalex_works ?? -1) - (b.openalex_works ?? -1);
    case "bhlWorks":
      return (a.bhl_works ?? -1) - (b.bhl_works ?? -1);
  }
}

const HABITAT_IMPORTANCE_OPTIONS: { value: string; short: string }[] = [
  { value: "Major", short: "Major" },
  { value: "Not major", short: "Minor" },
  { value: "Unknown", short: "Unknown" },
];

// Suitability dropdown options — same checkbox-multi-select shape as importance,
// covering all 3 possible parseHabitatEntries().suitability values.
const HABITAT_SUITABILITY_OPTIONS: { value: string; short: string }[] = [
  { value: "Suitable", short: "Suitable" },
  { value: "Marginal", short: "Marginal" },
  { value: "Unknown", short: "Unknown" },
];

interface InatDefaultImage {
  squareUrl: string | null;
  mediumUrl: string | null;
  /** iNaturalist's credit line, licence included. */
  attribution?: string | null;
}

interface GbifMatchStatus {
  matchType: string;
  matchedName?: string;
  matchedRank?: string;
}

interface SpeciesDetails {
  criteria: string | null;
  commonName: string | null;
  gbifUrl: string | null;
  gbifMatchStatus: GbifMatchStatus | null;
  // undefined = still loading (show spinner), null = fetched, no image
  inatDefaultImage: InatDefaultImage | null | undefined;
  // Whether criteria/gbifMatchStatus have been fetched (to avoid re-fetching on null)
  criteriaFetched?: boolean;
  gbifMatchFetched?: boolean;
}

// A search hit as a species row: everything the search index knows, with the
// assessment-only fields (trend, criteria, threats, assessors, …) left empty — the same
// shape and the same absent-field handling as a Not-Evaluated row from the species list.
// Lets the searched species be rendered before (or without) the taxon's own list.
// Null for a search hit the table can't address — a GBIF species with no CoL link,
// which is in no node's NE list to be previewed into. The search still navigates to
// it by name; only the auto-opened detail panel is skipped.
function previewFromSearchResult(r: SearchResult): RedListSpecies | null {
  if (!r.species_key) return null;
  return {
    species_key: r.species_key,
    sis_taxon_id: r.sis_taxon_id,
    col_id: r.col_id,
    assessment_id: r.assessment_id,
    scientific_name: r.scientific_name,
    common_name: r.common_name,
    family: r.family,
    category: r.category,
    assessment_date: r.assessment_date,
    year_published: null,
    population_trend: null,
    countries: r.countries,
    class_name: r.class_name,
    order_name: r.order_name,
    taxon_group: r.taxon_group,
    taxon_id: r.taxon_id,
    described_year: null,
    gbif_species_key: r.gbif_species_key,
    gbif_georeferenced_records_count: r.gbif_georeferenced_records_count,
    gbif_georeferenced_records_since_assessment: null,
    latest_assessors: null,
    latest_reviewers: null,
    latest_facilitators: null,
    latest_contributors: null,
    latest_institutions: null,
    previous_assessments: [],
    systems: [],
    growth_forms: [],
    movement_pattern: null,
    possibly_extinct: false,
    possibly_extinct_in_the_wild: false,
    criteria: null,
    threat_codes: [],
    habitat_codes: [],
    assessment_count: null,
  };
}

// Debounced search input — manages own state for instant typing, debounces parent updates.
// Filters the currently-visible species table by name in place, composing with whatever
// pill filters are already active (e.g. Mammals + EN + Mexico, then narrow to "mouse") —
// distinct from the page header's SpeciesSearchBar, which navigates to a taxon/species
// instead of narrowing the current view. Placeholder text keeps the two from reading as
// duplicates of each other.
function DebouncedSearchInput({
  onSearch,
  initialValue = "",
  placeholder = "Filter by name...",
  className,
}: {
  onSearch: (value: string) => void;
  initialValue?: string;
  placeholder?: string;
  className?: string;
}) {
  const [localValue, setLocalValue] = useState(initialValue);

  useEffect(() => {
    setLocalValue(initialValue);
  }, [initialValue]);

  useEffect(() => {
    const timer = setTimeout(() => {
      onSearch(localValue.toLowerCase());
    }, 200);
    return () => clearTimeout(timer);
  }, [localValue, onSearch]);

  return (
    <input
      type="text"
      value={localValue}
      onChange={(e) => setLocalValue(e.target.value)}
      placeholder={placeholder}
      className={className}
    />
  );
}

/**
 * The filter axes a cross-filter chart can opt out of — see matchesFilters.
 * Naming follows the URL params where they exist, so a skip set reads against
 * the address bar.
 */
type FilterAxis =
  | "search" | "categories" | "countries" | "years" | "assessmentYears" | "obs"
  | "assessmentCounts" | "systems" | "trends" | "movement" | "threats" | "criteria"
  | "habitat" | "endemics" | "growthForms" | "assessors" | "reviewers" | "facilitators"
  | "contributors" | "institutions" | "revision" | "priority"
  // The GBIF selection the reassessment triage plots (priorityKey), its own y axis.
  | "triageGbif";

// Species-table column classes. Deliberately the same treatment as the taxa summary
// table above it (TaxaSummary's numericThClasses and friends): sentence-case bold
// headers rather than the small-caps tracked ones this table used, so the two read as
// one system instead of two unrelated tables stacked on a page.
//
// No column rules, where that table has them: its cells are composites (count, bar,
// percent), so a rule is what shows where one column's three parts end, while every
// cell here is a single value that alignment and padding already separate. Ruling them
// only laid a grid over the data.
//
// Written out in full rather than composed from fragments — Tailwind only sees class
// names it can read literally in the source.
const SPECIES_TH = "px-2 md:px-4 py-3 text-sm font-bold text-zinc-600 dark:text-zinc-300";
const SPECIES_TH_SORTABLE = "cursor-pointer hover:text-zinc-900 dark:hover:text-zinc-100 select-none";
// Spelled-out headers ("GBIF Records Since Assessment") are wider than the numbers
// under them, and six nowrap headers pushed the table past its container on a normal
// laptop — a horizontal scrollbar to read a column title, while the data itself fits.
// So the long ones wrap inside a width the values still fit in, which costs a header
// line and buys back ~250px. The taxa summary table wraps its own headers the same way
// (numericThWrapClasses). Short ones (Category) keep one line.
//
// A fixed width, not a max: as a max it was only an upper bound, so once the table came
// under width pressure the column squeezed below it and "GBIF Records Since Assessment"
// broke onto a third line.
//
// Each label carries its own width — the narrowest box that still fits the wider of the
// two lines it should break into, measured at this size and weight:
//
//   Assessment / Date               84   ("Assessment" 83)
//   Total / New / % New           one line each, under the GBIF Records heading
//   Year Described                  104  (one line, 102 — new-assessments has the room)
//
// One shared width would have to be the largest of them, which is what left Assessment
// Date and Total GBIF Records ~50px wider than their text and put a gutter of dead space
// between the date and the number beside it.
const SPECIES_TH_LABEL = "leading-tight";
const SPECIES_TH_NOWRAP = "whitespace-nowrap";

const skipSet = (...axes: FilterAxis[]): ReadonlySet<FilterAxis> => new Set(axes);

// A chart's own axis, so its bars keep showing what clicking them would select.
const SKIP_YEARS = skipSet("years", "assessmentYears");
const SKIP_OBS = skipSet("obs");
const SKIP_PRIORITY = skipSet("priority");
// The reassessment triage skips the filters on its own axes, so it can show
// (dimmed) what they leave out: a box there sets the Assessment Year filter
// and, on the GBIF y axis, the GBIF selection it plots.
const SKIP_TRIAGE = skipSet("priority", "assessmentYears", "triageGbif");
const SKIP_TRIAGE_ROWS = skipSet("priority", "assessmentYears");
/** Wide enough for the Reassessment Triage sidebar beside a main column of ~900px
 *  or more. 1400px takes in common laptops (1440, 1470, 1512 CSS px); narrower,
 *  the chart stays in More Filters. Keep in step with the min-[1400px] widths
 *  in the grid below and page.tsx. */
const SIDEBAR_QUERY = "(min-width: 1400px)";
const SKIP_ASSESSMENT_COUNTS = skipSet("assessmentCounts");
const SKIP_COUNTRIES = skipSet("countries");
// Threats, Criteria and Habitat additionally ignore the endemics and growth-form
// toggles. That is inherited behaviour, not a principle — preserved here so this
// refactor changes no number, and now at least visible rather than buried in
// three separately-drifting copies of the clause list.
const SKIP_THREATS = skipSet("threats", "endemics", "growthForms");

// CR/EN/VU as a Set, for the Threats chart's "threatened only" scope.
const THREATENED_SET = new Set<string>(THREATENED_CATEGORIES);
const SKIP_CRITERIA = skipSet("criteria", "endemics", "growthForms");
const SKIP_HABITAT = skipSet("habitat", "endemics", "growthForms");
// The credits chart cross-filters against the OTHER credit types itself (see
// buildCreditChart), so it skips all five here.
const SKIP_CREDITS = skipSet("assessors", "reviewers", "facilitators", "contributors", "institutions");
// The revision chart's own two axes are one filter (matchesColFilter). It
// inherits the same endemics/growth-form blind spot as the three above, having
// been written from the Criteria chart's clause list.
const SKIP_REVISION = skipSet("revision", "endemics", "growthForms");


/** A select only as wide as its chosen option (CSS field-sizing; not yet in every browser's types). */
const FIT_CONTENT = { fieldSizing: "content" } as React.CSSProperties;

// yearsSince per assessment date, for today: ~175k species share a few thousand
// dates, and the triage scatter asks for every one on each metric switch.
let yearsCacheDay = -1;
const yearsCache = new Map<string, number>();
function cachedYearsSince(date: string): number {
  const today = Math.floor(Date.now() / 86_400_000); // the UTC day, cheaply
  if (today !== yearsCacheDay) { yearsCache.clear(); yearsCacheDay = today; }
  let y = yearsCache.get(date);
  if (y === undefined) { y = yearsSince(date); yearsCache.set(date, y); }
  return y;
}

/** The full names a credit field holds across a taxon (lower case), for a
 *  filter's exact matches (lib/credit-match's creditMatcher); null with no selection. */
function knownCredits(selected: Set<string>, get: (s: Species) => string[], species: readonly Species[]): Set<string> | null {
  if (selected.size === 0) return null;
  const known = new Set<string>();
  for (const s of species) for (const n of get(s)) known.add(n.toLowerCase());
  return known;
}

/** Years since an assessed species' latest assessment (0 for one dated after
 *  the sync); null for not evaluated or undated. The triage's x. */
function assessedYearsAgo(s: Species): number | null {
  if (s.category === "NE" || !s.assessment_date) return null;
  const years = cachedYearsSince(s.assessment_date);
  return isNaN(years) ? null : Math.max(0, years);
}

/** Where a species sits on the triage scatter for a y-axis key; null when it has no date or no value. */
function priorityOf(s: Species, key: GbifRangeKey): { years: number; value: number } | null {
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

// Explain IUCN Red List criteria codes
// See: https://www.iucnredlist.org/resources/categories-and-criteria
function explainCriteria(criteria: string): string {
  if (!criteria) return "";

  const explanations: string[] = [];

  // Criterion A: Population size reduction
  if (criteria.includes("A1")) explanations.push("past population reduction, reversible");
  else if (criteria.includes("A2")) explanations.push("past population reduction, may not be reversible");
  else if (criteria.includes("A3")) explanations.push("future population reduction projected");
  else if (criteria.includes("A4")) explanations.push("population reduction past & future");
  else if (criteria.startsWith("A")) explanations.push("population reduction");

  // Criterion B: Geographic range (small range + fragmented/declining/fluctuating)
  if (criteria.includes("B1")) explanations.push("restricted extent of occurrence");
  if (criteria.includes("B2")) explanations.push("restricted area of occupancy");

  // Criterion C: Small population size and decline
  if (criteria.startsWith("C") || criteria.includes("+C")) explanations.push("small declining population");

  // Criterion D: Very small or restricted population
  if (criteria.startsWith("D") || criteria.includes("+D")) explanations.push("very small/restricted population");

  // Criterion E: Quantitative analysis
  if (criteria.startsWith("E") || criteria.includes("+E")) explanations.push("extinction probability analysis");

  return explanations.length > 0 ? ` (${explanations.join("; ")})` : "";
}

// The shared enlarged-photo preview (#image-preview, rendered once at the
// bottom of RedListView). Placed above the anchor, or below it when
// preferBelow and there's room. The photo's credit isn't here: it's the ©
// on the photo itself (PhotoCredit), since this preview can't be clicked.
function showImagePreview(anchor: DOMRect, src: string, preferBelow = false) {
  const box = document.getElementById("image-preview");
  const img = box?.querySelector("img");
  if (!box || !img) return;
  // One <img> is reused for every hover, and changing its src keeps painting
  // the old bitmap until the new one decodes — so the previous species
  // flashed up first. Hide it until the new src has loaded (an empty box beats
  // the wrong species); the guard drops a late load from an earlier hover.
  if (img.getAttribute("src") !== src) {
    img.style.visibility = "hidden";
    img.onload = () => {
      if (img.getAttribute("src") === src) img.style.visibility = "visible";
    };
    img.src = src;
    if (img.complete && img.naturalWidth > 0) img.style.visibility = "visible";
  }
  box.style.display = "block";
  box.style.left = `${anchor.left}px`;
  const h = box.offsetHeight;
  const below = preferBelow && anchor.bottom + h + 8 < window.innerHeight;
  box.style.top = below ? `${anchor.bottom + 8}px` : `${Math.max(8, anchor.top - h - 8)}px`;
}

function hideImagePreview() {
  const box = document.getElementById("image-preview");
  if (box) box.style.display = "none";
}

// Quick hover tooltip using portal
function HoverTooltip({ children, text }: { children: React.ReactNode; text: string }) {
  const [isHovered, setIsHovered] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const triggerRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (isHovered && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      setPosition({
        top: rect.top - 8,
        left: rect.left + rect.width / 2,
      });
    }
  }, [isHovered]);

  return (
    <span
      ref={triggerRef}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {children}
      {isHovered && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed z-[99999] px-2 py-1 text-xs bg-zinc-800 text-zinc-200 rounded shadow-lg max-w-[250px] text-center"
          style={{
            top: position.top,
            left: position.left,
            transform: 'translateX(-50%) translateY(-100%)',
          }}
        >
          {text}
        </div>,
        document.body
      )}
    </span>
  );
}


// Beside a GBIF count whose match isn't one plain name, once a GBIF-match bar is selected: ⚑ (amber) when it is
// flagged, else a faint ⓘ that darkens on row hover. Either opens the bare facts:
// the Red List name, the CoL records involved (each linked to the release the sync
// used) with how many records each holds, linked to them on GBIF.
function MatchFlag({ s }: { s: SpeciesMatch & { gbif_species_key?: string | null; col_id?: string | null; scientific_name?: string;
  sis_taxon_id?: number | null; assessment_id?: number | null } }) {
  const link = "underline decoration-dotted decoration-zinc-500 hover:decoration-current hover:text-white";
  // The Red List side: its name and authority, linked to the assessment.
  const redListUrl = s.sis_taxon_id ? `https://www.iucnredlist.org/species/${s.sis_taxon_id}${s.assessment_id ? `/${s.assessment_id}` : ""}` : null;
  const redListName = <><i>{s.scientific_name}</i>{s.redlist_authority ? ` ${s.redlist_authority}` : ""}</>;
  const flagged = isMatchFlagged(s);
  const cbl = (id: string, label: React.ReactNode) =>
    <a className={link} href={checklistBankUrl(COL_RELEASE.key, id)} target="_blank" rel="noopener noreferrer">{label}</a>;
  // An NE species an assessed one is part of, or shares its name with: a note, not a flag.
  const here = s.assessed_here?.length ? (
    <div className="text-zinc-300">
      {s.assessed_here.map(assessedHere).map(({ name, kind }) => (
        <div key={`${name}-${kind}`}>
          {kind === "part of"
            ? <><a className={link} href={`/?search=${encodeURIComponent(name)}`}><i>{name}</i></a>, assessed, is part of it in CoL; only the records under its own name count for it.</>
            : <>The Red List&apos;s <a className={link} href={`/?search=${encodeURIComponent(name)}`}><i>{name}</i></a> has this name; its citation points to another CoL record.</>}
        </div>
      ))}
    </div>
  ) : null;
  let content: React.ReactNode;
  if (s.may_be_assessed?.length) {
    content = (
      <div className="text-left space-y-1">
        <div className="font-semibold">⚑ May be an assessed species</div>
        <div>
          Red List: {s.may_be_assessed.map((n, i) => (
            <span key={n}>{i > 0 ? ", " : ""}<a className={link} href={`/?search=${encodeURIComponent(n)}`}><i>{n}</i></a></span>
          ))} <span className="text-zinc-400">· its match is in doubt, and this may be it</span>
        </div>
        {here}
        {s.col_id && cbl(s.col_id, `This species in CoL (${COL_RELEASE.alias}) ↗`)}
      </div>
    );
  } else if (here) {
    content = (
      <div className="text-left space-y-1 max-w-[360px]">
        <div className="font-semibold">Not Evaluated, with a note</div>
        {here}
        {s.col_id && cbl(s.col_id, `This species in CoL (${COL_RELEASE.alias}) ↗`)}
      </div>
    );
  } else if (s.match === "plain" && !s.match_records?.length && !s.match_doubt_keys?.length) {
    // One name, accepted under it in CoL, nothing else counted: nothing to explain.
    return null;
  } else {
    // Every doubt is a pill of its own, flagged first, then how it was matched and what the count includes.
    const kinds = [...new Set([...(s.match_doubt_keys ?? []), s.match, ...(s.match_counts_keys ?? [])])]
      .filter((k): k is NonNullable<typeof k> => !!k && k !== "plain" && k !== "none");
    const records = s.match_records?.length ? s.match_records
      : s.gbif_species_key ? [{ id: s.gbif_species_key, name: s.scientific_name ?? "", authorship: null, status: "", species: null, role: "counted" as const }] : [];
    const split = records.some(r => r.records != null);
    const gbif = (id: string) => `/api/gbif-link?key=${encodeURIComponent(id)}`;
    const section = "text-[10px] uppercase tracking-wide text-zinc-400";
    content = (
      <div className="text-left w-[360px] max-w-full divide-y divide-zinc-700">
        {/* What kind of match: the bar labels, the doubt first. */}
        <div className="pb-1.5 flex flex-wrap gap-1">
          {(kinds.length ? kinds : ["plain" as const]).map((k) => {
            const doubt = barGroup(k) === "flagged";
            return (
              <span key={k} className={`px-1.5 py-px rounded text-[11px] font-medium ${doubt ? "bg-amber-500/20 text-amber-300" : "bg-zinc-700 text-zinc-200"}`}>
                {doubt ? "⚑ " : ""}{k === "plain" ? "Matched" : barLabel(k)}
              </span>
            );
          })}
        </div>
        {/* The Red List side. */}
        <div className="py-1.5">
          <div className={section}>Red List</div>
          <div>{redListUrl ? <a className={link} href={redListUrl} target="_blank" rel="noopener noreferrer">{redListName}</a> : redListName}</div>
          {!!s.redlist_synonyms?.length && (
            <div className="text-[11px] text-zinc-400">lists as synonyms: {s.redlist_synonyms.map((n, i) => <span key={n}>{i > 0 ? ", " : ""}<i>{n}</i></span>)}</div>
          )}
        </div>
        {/* CoL's records: each with its status beneath, and the records it holds on the right. */}
        {records.length > 0 && (
          <div className="pt-1.5">
            <div className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 items-baseline">
              <div className={section}>In CoL ({COL_RELEASE.alias})</div>
              <div className={`${section} text-right`}>{split ? "All records" : ""}</div>
              {records.map(r => (
                <React.Fragment key={`${r.id}-${r.role}`}>
                  <div className={`min-w-0 ${r.role === "not" ? "opacity-50" : ""}`}>
                    <div>{cbl(r.id, <><i>{r.name}</i>{r.authorship ? ` ${r.authorship}` : ""}</>)}</div>
                    {r.status && <div className="text-[11px] text-zinc-400">{r.status}{r.species && r.species !== r.name ? <> of <i>{r.species}</i></> : null}</div>}
                  </div>
                  <div className="text-right tabular-nums whitespace-nowrap">
                    {r.role === "not"
                      ? <span className="text-zinc-500" title="Not counted">—</span>
                      : <a className={`${link} text-amber-300`} href={gbif(r.id)} target="_blank" rel="noopener noreferrer" title="Its records on GBIF">
                          {r.records != null ? r.records.toLocaleString() : "counted"} ↗</a>}
                  </div>
                </React.Fragment>
              ))}
            </div>
          </div>
        )}
        {/* What the AI taxonomic reviewers said, with each one's transcript. */}
        {s.match_review && <ReviewSection review={s.match_review} sis={s.sis_taxon_id} section={section} link={link} />}
      </div>
    );
  }
  return (
    <SelectableHoverTooltip content={content}>
      {flagged
        ? <span className="ml-1 text-amber-600 dark:text-amber-500 cursor-help" aria-label="Flagged match">⚑</span>
        : <span className="ml-1 text-[10px] text-zinc-300 group-hover:text-zinc-500 dark:text-zinc-600 dark:group-hover:text-zinc-400 cursor-help" aria-label="How this count is made">ⓘ</span>}
    </SelectableHoverTooltip>
  );
}

/**
 * The AI taxonomic reviewers' answers in the match tooltip: whether they agree
 * with the records above, and where they don't, what each would count instead
 * and why. The count always follows the rules.
 */
function ReviewSection({ review, sis, section, link }: { review: MatchReview; sis?: number | null; section: string; link: string }) {
  const rs = review.reviewers;
  const key = (r: MatchReview["reviewers"][number]) => `${r.finding}|${r.records.map((x) => `${x.label}:${x.relation}`).join(",")}`;
  const same = rs.length > 1 && rs.every((r) => key(r) === key(rs[0]));
  const both = rs.length === 2 ? "Both reviewers" : "All reviewers";
  const transcript = (r: MatchReview["reviewers"][number], label: string) => r.transcript
    ? <a className={link} href={`/ai-review/${r.transcript}${sis ? `?sis=${sis}` : ""}`} target="_blank" rel="noopener noreferrer">{label} ↗</a> : label;
  const records = (xs: SuggestedRecord[]) => xs.length === 0 ? <div className="text-[11px] text-zinc-300">Nothing: none of these CoL records is this species.</div> : (
    <div className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 items-baseline text-[11px]">
      {xs.map((x) => (
        <React.Fragment key={`${x.label}-${x.relation}`}>
          <div className="min-w-0 text-zinc-200">
            {x.relation === "part of"
              ? <><i>{x.label}</i><span className="text-zinc-400">, only the records under this name{x.species ? <>, which CoL files under <i>{x.species}</i></> : null}</span></>
              : <><span className="text-zinc-400">all of CoL&apos;s </span><i>{x.label}</i></>}
          </div>
          <div className="text-right tabular-nums whitespace-nowrap text-zinc-300">{x.records.toLocaleString()}</div>
        </React.Fragment>
      ))}
    </div>
  );
  const verdict = (r: MatchReview["reviewers"][number]) =>
    r.finding === "agrees" ? "agrees with these records" : r.finding === "can't tell" ? "couldn't tell" : "would count instead:";
  return (
    <div className="pt-1.5 space-y-1">
      <div className={section}>AI taxonomic review <span className="normal-case tracking-normal">({review.model}, {review.date})</span></div>
      {same ? (
        <>
          <div className="text-[11px] text-zinc-300">
            {rs[0].finding === "agrees" ? `${both} agree with these records.` : rs[0].finding === "can't tell" ? "Neither reviewer could tell." : `${both} would count instead:`}
          </div>
          {rs[0].finding === "other records" && records(rs[0].records)}
          {rs.map((r, i) => (
            <div key={i} className="text-[11px] text-zinc-400">{transcript(r, `Reviewer ${i + 1}`)}{r.finding !== "agrees" && r.reason ? `: ${r.reason}` : ""}</div>
          ))}
        </>
      ) : rs.map((r, i) => (
        <div key={i} className="space-y-0.5">
          <div className="text-[11px] text-zinc-300">{transcript(r, `Reviewer ${i + 1}`)} {verdict(r)}</div>
          {r.finding === "other records" && records(r.records)}
          {r.finding !== "agrees" && r.reason && <div className="text-[11px] text-zinc-400">{r.reason}</div>}
        </div>
      ))}
      {rs.some((r) => r.finding === "other records") && <div className="text-[11px] text-zinc-500">The count follows the matching rules, shown above.</div>}
    </div>
  );
}

// A HoverTooltip you can move the pointer INTO — so its content can be read at
// leisure, selected and copied, and so links inside it are clickable. HoverTooltip closes the moment the pointer
// leaves the trigger, which makes the gap between trigger and panel
// uncrossable; this keeps the panel open while the pointer is over either, with
// a short grace period covering the transit. Separate from HoverTooltip rather
// than replacing it: this one costs a timer and a second set of handlers per
// instance, and the ~40 plain tooltips (icons, badges, column headers) hold
// nothing worth selecting.
/** How long the panel will wait for `prepare` before opening regardless. Long
 *  enough for a warm ChecklistBank call (~90ms) plus slack, short enough that a
 *  slow or dead one never holds the tooltip hostage. */
const PREPARE_MAX_WAIT_MS = 400;

function SelectableHoverTooltip({ children, content, prepare }: {
  children: React.ReactNode;
  content: React.ReactNode;
  /** Warm anything the panel needs before it opens, so nothing lands late and
   *  reflows it. Bounded by PREPARE_MAX_WAIT_MS; failure is not a blocker. */
  prepare?: () => Promise<unknown>;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0, maxHeight: 0 });
  const triggerRef = useRef<HTMLSpanElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Bumped on every enter/leave so a resolving prepare() from an earlier hover
  // can't open a panel the pointer has already left.
  const hoverToken = useRef(0);

  const open = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    if (triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      // The panel grows upward from the trigger, so its ceiling is the room above
      // it. Paging keeps content bounded, but a full page opened from a row near
      // the top of the viewport can still outgrow that — clamp so it can never
      // render off-screen.
      setPosition({ top: rect.top - 6, left: rect.left + rect.width / 2, maxHeight: Math.max(140, rect.top - 16) });
    }
    setIsOpen(true);
  };

  const enter = () => {
    const token = ++hoverToken.current;
    if (!prepare || isOpen) { open(); return; }
    // Position now (the trigger's box is what it is), but hold the reveal until
    // the panel's content is settled — otherwise the provenance block lands a
    // beat later and shoves everything taller under the pointer.
    let done = false;
    const reveal = () => {
      if (done || hoverToken.current !== token) return;
      done = true;
      open();
    };
    void prepare().then(reveal, reveal);
    setTimeout(reveal, PREPARE_MAX_WAIT_MS);
  };

  // Grace period, not an immediate close: the pointer has to cross a few px of
  // dead space to reach the panel, and every one of those frames is a mouseleave.
  const scheduleClose = () => {
    hoverToken.current++;
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setIsOpen(false), 220);
  };
  useEffect(() => () => { if (closeTimer.current) clearTimeout(closeTimer.current); }, []);

  return (
    <span ref={triggerRef} onMouseEnter={enter} onMouseLeave={scheduleClose}>
      {children}
      {isOpen && typeof document !== "undefined" && createPortal(
        <div
          role="tooltip"
          onMouseEnter={open}
          onMouseLeave={scheduleClose}
          className="fixed z-[99999] px-2 py-1.5 text-xs leading-relaxed bg-zinc-800 text-zinc-200 rounded shadow-lg max-w-[400px] text-left select-text cursor-text overflow-y-auto overscroll-contain"
          style={{ top: position.top, left: position.left, maxHeight: position.maxHeight, transform: "translateX(-50%) translateY(-100%)" }}
        >
          {content}
        </div>,
        document.body
      )}
    </span>
  );
}


// The ≠ tooltip's body. Every species it names links to that species' own
// Catalogue of Life record — those names are the actionable part ("what is
// Hedlundia minima?"), and a link per name beats one link on the flag, which
// could only ever point at a single record.
/** Provenance per CoL record, cached for the page's lifetime — the tooltip
 *  unmounts on every close, so without this a second hover refetches. */
const colProvenanceCache = new Map<string, ColProvenance | null>();
const colProvenanceInFlight = new Map<string, Promise<void>>();

/**
 * Warm the cache for one CoL record. Awaited by the tooltip BEFORE it opens, so
 * the provenance block is there from the first frame rather than appearing a
 * moment later and shoving the panel taller — see SelectableHoverTooltip's
 * `prepare`. Never rejects: a failed lookup caches null and the block is simply
 * absent.
 */
function prefetchColProvenance(colId: string): Promise<void> {
  if (colProvenanceCache.has(colId)) return Promise.resolve();
  const existing = colProvenanceInFlight.get(colId);
  if (existing) return existing;
  const p = fetch(`/api/col/provenance?colId=${encodeURIComponent(colId)}`)
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)
    .then((d: ColProvenance | null) => { colProvenanceCache.set(colId, d); })
    .finally(() => { colProvenanceInFlight.delete(colId); });
  colProvenanceInFlight.set(colId, p);
  return p;
}

/**
 * Warm the cache for every ≠ on the current table page, a few lookups at a
 * time, so a hover opens the panel complete. Uncached, the route takes
 * 0.3-0.75s on prod (three ChecklistBank hops), longer than the tooltip will
 * wait, and a source block landing after the panel opened grew it upward under
 * the pointer. Only runs while the flags are shown (the CoL filter is on),
 * which caps it at one page of rows; `isCancelled` stops a page the reader
 * has already left from queueing more.
 */
const COL_PROVENANCE_PREFETCH_CONCURRENCY = 3;
async function prefetchColProvenanceAll(colIds: string[], isCancelled: () => boolean): Promise<void> {
  const queue = colIds.filter((id) => !colProvenanceCache.has(id));
  const worker = async () => {
    while (queue.length > 0 && !isCancelled()) await prefetchColProvenance(queue.shift()!);
  };
  await Promise.all(Array.from({ length: COL_PROVENANCE_PREFETCH_CONCURRENCY }, worker));
}

/**
 * Where CoL's record came from — scrutiny, source dataset, and the record on the
 * source's own site. Usually `prepare` has already filled the cache before the
 * panel opened. When the lookup outran PREPARE_MAX_WAIT_MS (a cold API route or
 * a slow ChecklistBank), the panel opens without it and this block fills in
 * once the fetch lands: a late reflow beats the source never appearing until
 * the second hover, which is what reading the cache alone did.
 */
function ColProvenanceBlock({ colId }: { colId: string }) {
  const [, rerender] = useState(0);
  useEffect(() => {
    if (colProvenanceCache.has(colId)) return;
    let live = true;
    void prefetchColProvenance(colId).then(() => { if (live) rerender((n) => n + 1); });
    return () => { live = false; };
  }, [colId]);
  const data = colProvenanceCache.get(colId);
  if (!data) return null;
  const source = [data.sourceAlias, data.sourceTitle].filter(Boolean).join(": ");
  // Name only: CoL's scrutinizerDate is a batch timestamp, not the date this
  // record was vetted, so pairing the two states something untrue.
  const scrutiny = data.scrutinizer;
  if (!source && !scrutiny && !data.link) return null;

  const link = (href: string, text: string) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      className="text-blue-300 hover:text-blue-200 underline"
    >
      {text}
    </a>
  );
  // The full URL wraps to two or three lines and says less than its host does.
  let recordHost = "";
  if (data.link) {
    try { recordHost = new URL(data.link).hostname.replace(/^www\./, ""); } catch { recordHost = data.link; }
  }

  // A two-column grid rather than inline text: the label column sizes to the
  // longest label, so the values line up instead of starting at three different
  // places.
  return (
    <div className="mt-2 pt-2 border-t border-zinc-600/60 grid grid-cols-[max-content_1fr] gap-x-2 gap-y-0.5 text-[11px] text-zinc-400">
      {scrutiny && (
        <>
          {/* Not CoL's own page label, "Taxonomic scrutiny" — that names the
              activity and reads as a fragment once its date is gone. ColDP
              defines the field as "the person who is the latest scrutinizer who
              revised or reviewed the taxonomic concept", which is a person, so
              the label is a person's. */}
          <span className="text-zinc-500">Reviewed by:</span>
          <span>{scrutiny}</span>
        </>
      )}
      {source && (
        <>
          <span className="text-zinc-500">Source:</span>
          <span>{data.sourceKey != null ? link(colDatasetUrl(data.sourceKey), source) : source}</span>
        </>
      )}
      {data.link && (
        <>
          <span className="text-zinc-500">Original record:</span>
          <span>{link(data.link, recordHost)}</span>
        </>
      )}
    </div>
  );
}


/** Split-off species per tooltip page. A handful of aggregates run long —
 *  Rubus fruticosus has 73 — and the list names every one of them rather than
 *  standing in for the tail, so it pages instead of growing without bound.
 *  Five keeps the panel to a glanceable height: entries wrap to two lines once
 *  the old name is long, which a page of ten often is. */
const SPLIT_PAGE_SIZE = 5;

function RevisionTooltipContent({ flag, name, category }: { flag: ColRevision; name: string; category?: string }) {
  // Resets to the first page on every open: the panel is only mounted while the
  // tooltip is up, so there is no stale page to come back to.
  const [splitPage, setSplitPage] = useState(0);
  // colLink/linkNames now live in revision-links.tsx, shared with the SSC
  // panel's Explanation column so the same finding links the same way in both.
  const colLink = (text: string, colId?: string) => <ColLink text={text} colId={colId} />;
  // The row's own species is a link too, wherever its name appears in the
  // sentence — for reasons that name no second species ("provisional",
  // "extinct flag") it is the only record there is to open, and even where a
  // second species IS named, "what does CoL say about THIS one" is the question
  // the flag raises. A lump's lead also names the CoL species the group is filed
  // under, which is the most useful target in it, so that gets linked too.
  const linkSubject = (text: string): React.ReactNode => linkNames(text, [
    { name, href: colTaxonUrl(flag, name) },
    // For a lump, CoL's accepted name for the shared record — flag.colId IS that
    // record, so it is the right target even when the name is nobody's own.
    ...(flag.lumpedUnder && flag.colId ? [{ name: flag.lumpedUnder, href: colUrl(flag.colId) }] : []),
  ]);

  // A listed group — split-off species, or the other assessments sharing a
  // lumped CoL record. Both name several species, both page, and in both the
  // second name on each row is the evidence, so they render the same way.
  const renderList = (key: string, summary: SplitSummary) => {
    const pages = Math.ceil(summary.entries.length / SPLIT_PAGE_SIZE);
    const from = splitPage * SPLIT_PAGE_SIZE;
    const to = Math.min(from + SPLIT_PAGE_SIZE, summary.entries.length);
    const step = (delta: number) => (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setSplitPage((p) => Math.min(pages - 1, Math.max(0, p + delta)));
    };
    const arrow = "px-1 text-zinc-300 hover:text-white disabled:text-zinc-600 disabled:hover:text-zinc-600";
    return (
      <span key={key}>
        {linkSubject(summary.lead)}
        <ul className="mt-1 space-y-0.5">
          {summary.entries.slice(from, to).map((e) => (
            <li key={e.name} className="flex gap-1.5">
              <span aria-hidden className="text-zinc-500">•</span>
              <span>
                {colLink(e.name, e.colId)}
                {e.category && <span className="text-zinc-400"> ({e.category})</span>}
                {/* The old infraspecific name that now resolves to this species
                    IS the evidence for the split, and CoL only shows it from
                    this side — so link it too. */}
                {e.previousName && (
                  <span className="text-zinc-400"> — previously {colLink(e.previousName, e.previousColId)}</span>
                )}
              </span>
            </li>
          ))}
        </ul>
        {summary.entries.length > SPLIT_PAGE_SIZE && (
          <div className="mt-1.5 flex items-center gap-1 text-[11px] text-zinc-400">
            <button type="button" onClick={step(-1)} disabled={splitPage === 0} className={arrow} aria-label="Previous species">‹</button>
            <span>{from + 1}–{to} of {summary.entries.length}</span>
            <button type="button" onClick={step(1)} disabled={splitPage >= pages - 1} className={arrow} aria-label="More species">›</button>
          </div>
        )}
      </span>
    );
  };

  // The three signals are independent, so each renders on its own terms — a
  // lumped species no longer carries a `reason` at all (see revisionReasons),
  // which is why the lump list can't hang off one.
  //
  // Each carries the code it came from so the block can be headed with the same
  // label the chart uses. Without it the tooltip states a finding without saying
  // which finding, and a reader who filtered by a bar has no way to tell which
  // sentence is the one they clicked.
  const sentences: { code: string; node: React.ReactNode }[] = [];
  const lump = lumpSentence(flag, name, category);
  if (lump) {
    sentences.push({ code: "lumped", node: (
      <span key="lump">
        {lump.before}
        {lump.members.map((m, i) => (
          <React.Fragment key={m.name}>
            {i > 0 && (i === lump.members.length - 1 ? " and " : ", ")}
            {colLink(m.name, m.colId)}
            {m.category && <span className="text-zinc-400"> ({m.category})</span>}
          </React.Fragment>
        ))}
        {lump.mid}
        {lump.under && <>{", "}{colLink(lump.under.name, lump.under.colId)}</>}
        {lump.after}
      </span>
    ) });
  }
  // NOT `else`: see revisionSentences. A species can be lumped AND carry a
  // no-match reason, and its tooltip has to show every finding its own flag is
  // filterable by, or a bar returns a row that never explains itself.
  if (flag.reason != null && !(lump && flag.reason === "lumped")) {
    sentences.push({ code: flag.reason, node: (
      <span key="no-match">
        <NoMatchLine
          flag={flag}
          subject={name}
          extraTargets={flag.lumpedUnder && flag.colId ? [{ name: flag.lumpedUnder, href: colUrl(flag.colId) }] : []}
        />
      </span>
    ) });
  }
  const accepted = acceptedNameSentence(flag, name);
  if (accepted) {
    sentences.push({ code: flag.genusDiffers ? GENUS_DIFFERS_REASON : RENAMED_REASON, node: (
      <span key="accepted">
        {linkSubject(accepted.before)}
        {colLink(accepted.detail, flag.acceptedColId)}
        {accepted.after}
      </span>
    ) });
  }
  const split = splitSummary(flag, name);
  if (split) sentences.push({ code: "split", node: renderList("split", split) });

  return (
    <>
      {/* One block per signal: a species can be both lumped and split, and the
          two are separate findings rather than one running sentence. */}
      <div className="space-y-2.5">
        {sentences.map(({ code, node }, i) => (
          <div key={i}>
            <div className="text-[10px] font-semibold uppercase tracking-wide text-violet-300/90">
              {/* The BAR's words, not the reason's: a reader who filtered by
                  "No 1:1 CoL match" has to recognise the block it returned.
                  The sentence under it still gives the specific reason. */}
              {barForReason(code)?.label ?? REVISION_REASON_SHORT[code] ?? code}
            </div>
            <div className="mt-0.5">{node}</div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[11px] italic leading-snug text-zinc-400">{REVISION_CAVEAT}</p>
      <p className="mt-1 text-[11px] italic leading-snug text-zinc-400">{colReleaseNote(COL_RELEASE)}</p>
      {flag.colId && <ColProvenanceBlock colId={flag.colId} />}
    </>
  );
}


/**
 * Georeferenced / All records: which GBIF records every count on the page
 * counts. Kept in the URL (records=georeferenced), so a shared link shows the same numbers.
 */
/**
 * The GBIF Records chart's controls, two dropdowns in its header: which
 * metric (Total / New / % New) and which records (All records / Georeferenced). Each of the six
 * combinations keeps its own bucket selection, so a filter made under one
 * stays on while another is shown. Independent of the table's toggle. The Not
 * Evaluated list has no assessment, so no metric toggle.
 */
/**
 * A count in the species table that links out (to GBIF). Every row has two, so
 * blue + underline on each made the table a grid of links. In the table's own
 * text colour with a faint dotted underline, it still reads as clickable, and
 * turns blue on hover.
 */
const TABLE_NUMBER_LINK = "text-zinc-700 dark:text-zinc-300 underline decoration-dotted decoration-zinc-300 dark:decoration-zinc-600 underline-offset-2 hover:text-blue-600 dark:hover:text-blue-400 hover:decoration-solid hover:decoration-current";

/** The Realm / Movement / Trend cards: a row of chips beside the title. */
const CHIP_CARD = "flex items-center gap-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3";
const CHIP_CARD_TITLE = "text-sm font-semibold text-zinc-900 dark:text-zinc-100 shrink-0 w-20";
// A single species' own value, where a group's card would show a clickable count chip.
const STATIC_TAG = "inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300";
const SINGLE_EMPTY = "text-sm text-zinc-400 dark:text-zinc-500";
const compactNumber = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
/** A single species' GBIF value for the chart's metric: "7.3K" records, or "16%" new. */
function formatSingleGbif(value: number | null, metric: GbifMetric): string {
  if (value == null) return "—";
  return metric === "pctNew" ? `${Math.round(value)}%` : compactNumber.format(value);
}
/** Time since a single species' assessment, exactly: "1.5 years", or months under a year. */
function formatTimeSince(date: string, now = new Date()): string {
  const years = yearsSince(date, now);
  if (years < 1) {
    const months = Math.max(0, Math.floor(years * 12));
    return months === 0 ? "<1 month" : `${months} month${months === 1 ? "" : "s"}`;
  }
  const y = years.toFixed(1).replace(/\.0$/, "");
  return `${y} year${y === "1" ? "" : "s"}`;
}
const REALM_CHIPS = [
  { value: "Terrestrial", icon: LuMountain, colors: "bg-amber-500 text-white border-amber-500" },
  { value: "Freshwater", icon: LuDroplet, colors: "bg-cyan-500 text-white border-cyan-500" },
  { value: "Marine", icon: LuWaves, colors: "bg-blue-600 text-white border-blue-600" },
] as const;
const MOVEMENT_CHIPS = [
  { value: "Full Migrant", icon: LuRoute, title: "Moves between regions on a regular, predictable cycle" },
  { value: "Altitudinal Migrant", icon: LuMountainSnow, title: "Moves up and down slopes with the seasons" },
  { value: "Nomadic", icon: LuShuffle, title: "Moves irregularly, following resources" },
  { value: "Not a Migrant", icon: LuMapPin, title: "Stays in the same area year-round" },
  { value: "Unknown", icon: LuCircleHelp, title: "Movement pattern not recorded" },
] as const;
const TREND_CHIPS = [
  { value: "Increasing", icon: LuTrendingUp },
  { value: "Stable", icon: LuMoveRight },
  { value: "Decreasing", icon: LuTrendingDown },
  { value: "Unknown", icon: LuCircleHelp },
] as const;
/** A chip click: select just this one (or clear it if it was the only one); cmd/ctrl-click toggles it in a multi-selection. */
function chipSelection<T>(prev: Set<T>, value: T, e: React.MouseEvent): Set<T> {
  if (e.metaKey || e.ctrlKey) {
    const next = new Set(prev);
    if (next.has(value)) next.delete(value); else next.add(value);
    return next;
  }
  if (prev.size === 1 && prev.has(value)) return new Set();
  return new Set([value]);
}

const GBIF_METRICS: readonly GbifMetric[] = ["total", "new", "pctNew"];
/** The triage scatter's y metric, spelt out (its axis title is "GBIF records: [this ▾]"). */
const TRIAGE_METRIC_LABEL: Record<GbifMetric, string> = { total: "Total", new: "New since assessment", pctNew: "% new since assessment" };
/** Selected years as runs of consecutive years, newest first, each newest first: {2014..2016, 2021} → [["2021"], ["2016", "2015", "2014"]]. */
function yearRuns(years: Iterable<string>): string[][] {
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
const compactCount = (n: number) => new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);
/** The reassessment triage's categorical y axes, as its picker names them, and their rows' noun. */
const TRIAGE_GROUP_LABEL: Record<TriageGroup, string> = {
  assessors: "Assessor", reviewers: "Reviewer", facilitators: "Facilitator", institutions: "Institution",
  countries: "Country", ocean: "Ocean (FAO area)", realm: "Realm",
};
const TRIAGE_GROUP_NOUN_ONE: Record<TriageGroup, string> = {
  assessors: "assessor", reviewers: "reviewer", facilitators: "facilitator", institutions: "institution",
  countries: "country", ocean: "FAO area", realm: "realm",
};
const TRIAGE_GROUP_NOUN: Record<TriageGroup, string> = {
  assessors: "assessors", reviewers: "reviewers", facilitators: "facilitators", institutions: "institutions",
  countries: "countries", ocean: "FAO areas", realm: "realms",
};
/** Rows per page on a categorical y axis: fewer in home's shorter panel. */
/** Rows a page on a categorical axis, everywhere: few, so each is tall and the page doesn't overwhelm. */
const TRIAGE_ROWS_PER_PAGE = 10;
/** Realms in their usual order, not by count. */
const REALM_ORDER = ["Terrestrial", "Freshwater", "Marine"];
/** The first-assessment triage's one colour (every dot is not evaluated):
 *  the Year Described chart's blue, so the two read as the same data. */
const NE_TRIAGE_COLORS: Record<string, string> = { NE: "#3b82f6" };
/** Red List categories in the triage legend, in severity order. RE and NA
 *  exist only in regional assessments (lib/region-scope.ts): shown when plotted. */
const TRIAGE_LEGEND = ["EX", "EW", "RE", "CR", "EN", "VU", "NT", "LC", "DD", "NA"] as const;
const REGIONAL_ONLY_CATEGORIES: ReadonlySet<string> = new Set(["RE", "NA"]);
function GbifChartControls({ value, onChange, showMetric, what = "the chart" }: {
  value: GbifRangeKey; onChange: (k: GbifRangeKey) => void; showMetric: boolean;
  /** Names the control's subject in its aria-labels, where a page has two sets ("the scatter's y axis"). */
  what?: string;
}) {
  const { metric, mode } = gbifKeyParts(value);
  return (
    <div className="flex items-center gap-1">
      {showMetric && (
        <select aria-label={`Which GBIF metric ${what} shows`} value={metric} className={CHART_SELECT_CLASS}
          onChange={(e) => onChange(`${e.target.value as GbifMetric}.${mode}`)}>
          {GBIF_METRICS.map((m) => <option key={m} value={m}>{GBIF_METRIC_LABEL[m]}</option>)}
        </select>
      )}
      <select aria-label={`Which GBIF records ${what} counts`} value={mode} className={CHART_SELECT_CLASS}
        onChange={(e) => onChange(`${metric}.${e.target.value as GbifRecordMode}`)}>
        {GBIF_RECORD_MODES.map((m) => <option key={m} value={m}>{GBIF_RECORD_MODE_LABEL[m]}</option>)}
      </select>
    </div>
  );
}

/** A literature count, linked to the source's own search for the name when there is one (and something to find). */
function LiteratureCount({ n, href, title }: { n: number | null | undefined; href: string | null; title: string }) {
  if (n == null) return <>—</>;
  if (!href || n === 0) return <>{n.toLocaleString()}</>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={TABLE_NUMBER_LINK} title={title}
      onClick={(e) => e.stopPropagation()}>
      {n.toLocaleString()}
    </a>
  );
}

function GbifRecordModeToggle({ mode, onChange }: { mode: GbifRecordMode; onChange: (mode: GbifRecordMode) => void }) {
  return (
    <div role="radiogroup" aria-label="Which GBIF records to count"
      className={CHART_SEGMENTED_CLASS}>
      {GBIF_RECORD_MODES.map((m) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={mode === m}
          onClick={() => onChange(m)}
          className={chartSegmentClass(mode === m)}
        >
          {GBIF_RECORD_MODE_LABEL[m]}
        </button>
      ))}
    </div>
  );
}

interface RedListViewProps {
  viewMode?: "reassessments" | "new-assessments";
  // The view switch, shown as the full-width Species Assessed / Awaiting 1st
  // Assessment toggle in the taxon header. Being that prominent, the mode is a
  // persistent choice: browsing to another taxon keeps it.
  onViewModeChange?: (mode: "reassessments" | "new-assessments") => void;
  sharedTaxa?: Set<string>;
  sharedSubgroups?: Set<string>;
  onTaxaChange?: (taxa: Set<string>) => void;
  onSubgroupsChange?: (subgroups: Set<string>) => void;
}

// Info note on the toggle's Not Evaluated count.
const NE_COUNT_NOTE = `Counted according to the taxonomy of ${COL_RELEASE_PLAIN}.`;

export default function RedListView({ viewMode = "reassessments", onViewModeChange, sharedTaxa, sharedSubgroups, onTaxaChange, onSubgroupsChange }: RedListViewProps = {}) {
  const isNewAssessments = viewMode === "new-assessments";
  // The selected taxon row (name + counts), reported by TaxaSummary, for the
  // taxon header beside the wide toggle.
  const [selectedRow, setSelectedRow] = useState<SelectedRow | null>(null);
  // The toggle's ⓘ note, opened by tap; any tap elsewhere closes it.
  const [neNoteOpen, setNeNoteOpen] = useState(false);
  const neNoteRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!neNoteOpen) return;
    const close = (e: PointerEvent) => {
      if (!neNoteRef.current?.contains(e.target as Node)) setNeNoteOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [neNoteOpen]);
  const taxonRank = useMemo(() => (selectedRow ? taxonRankName(selectedRow.id) : null), [selectedRow]);

  // The ">10 yrs old" outdated threshold is computed against this everywhere
  // in this component (species filtering, the by-year chart, the map, the
  // toggle's tooltip) instead of "today" — TaxaSummary's own table numbers
  // (data/taxa-summary.json) are baked in at the last sync, not live, so
  // computing "outdated" against today's wall-clock date here would drift
  // further from the table's counts the longer it's been since the last
  // rebuild. Falls back to isOutdated/outdatedCutoffDate's own `now =
  // new Date()` default until this resolves (same fetch OutdatedInfoIcon
  // in TaxaSummary.tsx already makes, kept independent rather than shared
  // state since it's a one-off, cached-for-an-hour value either component
  // can fetch on its own).
  const [dataAsOf, setDataAsOf] = useState<Date | undefined>(undefined);
  useEffect(() => {
    fetch("/api/data-sync-date")
      .then(res => (res.ok ? res.json() : null))
      .then(data => { if (data?.dataAsOf) setDataAsOf(new Date(data.dataAsOf)); })
      .catch(() => {});
  }, []);

  // The species table scrolls horizontally on narrow screens, so an expanded
  // detail row's `<td colSpan>` is as wide as the (often off-screen) table, not
  // the viewport. Expose the scroll container's *visible* width as a CSS var so
  // the detail panel can size itself to fit the screen instead of overflowing.
  const tableScrollCleanupRef = useRef<(() => void) | null>(null);
  const tableScrollRef = useCallback((el: HTMLDivElement | null) => {
    tableScrollCleanupRef.current?.();
    tableScrollCleanupRef.current = null;
    if (!el) return;
    const update = () => el.style.setProperty("--view-width", `${el.clientWidth}px`);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    tableScrollCleanupRef.current = () => ro.disconnect();
  }, []);
  // Filters synced with URL search params for shareable links
  const {
    layoutMode, setLayoutMode,
    originLayout,
    navigateToTaxonSubgroup,
    exitLayoutModeForTaxon,
    returnToLayoutMode,
    enterCountryDrilldown,
    selectedTaxa, setSelectedTaxa,
    selectedSubgroups, setSelectedSubgroups,
    selectedCategories, setSelectedCategories,
    selectedYearRanges, setSelectedYearRanges,
    selectedAssessmentYears, setSelectedAssessmentYears,
    selectedDescribedYears, setSelectedDescribedYears,
    selectedCountries, setSelectedCountries,
    gbifRanges, setGbifRanges, gbifChartKey: gbifChartKeyParam, setGbifChartKey,
    triageSelection, setTriageSelection, triageKey, triageNeMode, triageGroup, setTriageAxis,
    gbifRecordMode = DEFAULT_GBIF_RECORD_MODE, setGbifRecordMode,
    selectedAssessmentCounts, setSelectedAssessmentCounts,
    selectedSystems, setSelectedSystems,
    selectedPopulationTrends, setSelectedPopulationTrends,
    selectedMovementPatterns, setSelectedMovementPatterns,
    selectedThreats, setSelectedThreats,
    threatsScope, setThreatsScope,
    selectedCriteria, setSelectedCriteria,
    colMatch, setColMatch,
    selectedColReasons, setColReasons,
    selectedMatch, setMatch,
    selectedHabitat, setSelectedHabitat,
    habitatBreadth, setHabitatBreadth,
    selectedHabitatImportance, setSelectedHabitatImportance,
    selectedHabitatSeasons, setSelectedHabitatSeasons,
    selectedHabitatSuitability, setSelectedHabitatSuitability,
    breakdownFilter, setBreakdownFilter,
    endemicsOnly, setEndemicsOnly,
    assessmentScope, setAssessmentScope,
    selectedGrowthForms, setSelectedGrowthForms,
    selectedAssessors, setSelectedAssessors,
    selectedFacilitators, setSelectedFacilitators,
    selectedContributors, setSelectedContributors,
    selectedInstitutions, setSelectedInstitutions,
    sortField2, sortDirection2, setSort2,
    selectedReviewers, setSelectedReviewers,
    searchFilter, setSearchFilter,
    exactFilters, setExactFilters,
    sortField, sortDirection, setSort,
    mapViewMode, mapSortKey, mapSortDirection, setMapViewMode, setMapSort,
    clearAllFilters,
    clearAllFiltersAndTaxa,
    setViewMode: setUrlViewMode,
    species: urlSpecies, tab: urlTab,
    setSpeciesParam, setTabParam,
    fromPopstateRef,
  } = useFilterParams();
  // Not Evaluated species have no assessment, so no New or % New: the chart
  // shows Total there whatever the URL asks for. Nor under a region scope: the
  // since-assessment counts are measured from the global assessment's date.
  const showNewCounts = !isNewAssessments && !assessmentScope;
  const gbifChartKeys = !showNewCounts ? GBIF_RANGE_KEYS.filter((k) => gbifKeyParts(k).metric === "total") : GBIF_RANGE_KEYS;
  // A New / % New choice falls back to Total in the same record mode (all / georeferenced).
  const gbifChartKey: GbifRangeKey = gbifChartKeys.includes(gbifChartKeyParam) ? gbifChartKeyParam : `total.${gbifKeyParts(gbifChartKeyParam).mode}`;

  // Both habitat checkbox-dropdowns default to "everything checked" (see
  // useFilterParams.ts) — only a proper subset actually restricts anything,
  // so "is this filter active" (for badges/gating/chips) checks that, not
  // just `.size > 0`.
  const habitatImportanceActive = isRestrictiveSelection(selectedHabitatImportance, ALL_HABITAT_IMPORTANCE);
  const habitatSeasonsActive = isRestrictiveSelection(selectedHabitatSeasons, ALL_HABITAT_SEASONS);
  const habitatSuitabilityActive = isRestrictiveSelection(selectedHabitatSuitability, ALL_HABITAT_SUITABILITY);

  const cache = useSpeciesCache();
  const speciesApiUrl = useCallback(
    // Under a region scope, that region's assessments (lib/region-scope.ts); the
    // scope is part of the URL, so the cache keeps each scope's rows apart.
    (taxonId: string, categoryParam: string) => withRegion(`${SPECIES_API}?taxon=${encodeURIComponent(taxonId)}${categoryParam}`, assessmentScope),
    [assessmentScope]
  );

  // "Awaiting 1st Assessment" is every described species minus the assessed
  // ones, a global idea: a region scope has only its assessed species.
  useEffect(() => {
    if (assessmentScope && isNewAssessments) onViewModeChange?.("reassessments");
  }, [assessmentScope, isNewAssessments, onViewModeChange]);

  // Country view needs data Not Evaluated species don't have: a per-country
  // location (no assessment means no assessment_locations row) — see the
  // matching disabled-option guard in TaxaSummary's layoutModeSelect. Exit back
  // to the taxonomic default if New Assessments is switched on while in it, rather than leaving an unreachable-but-still-active mode selected.
  useEffect(() => {
    if (isNewAssessments && isScopeLayout(layoutMode)) setLayoutMode(null);
  }, [isNewAssessments, layoutMode, setLayoutMode]);

  // Initialize from shared state on mount (when switching from another view)
  const initializedRef = useRef(false);
  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    if (sharedTaxa && sharedTaxa.size > 0 && selectedTaxa.size === 0) {
      setSelectedTaxa(sharedTaxa);
    }
    if (sharedSubgroups && sharedSubgroups.size > 0 && selectedSubgroups.size === 0) {
      setSelectedSubgroups(sharedSubgroups);
    }
  }, [sharedTaxa, sharedSubgroups, selectedTaxa, selectedSubgroups, setSelectedTaxa, setSelectedSubgroups]);

  // Sync taxa/subgroup changes up to parent
  useEffect(() => {
    onTaxaChange?.(selectedTaxa);
  }, [selectedTaxa, onTaxaChange]);

  useEffect(() => {
    onSubgroupsChange?.(selectedSubgroups);
  }, [selectedSubgroups, onSubgroupsChange]);

  // Sync viewMode prop to URL params (skip initial mount to avoid overwriting URL before page hydrates)
  const viewModeInitializedRef = useRef(false);
  useEffect(() => {
    if (!viewModeInitializedRef.current) {
      viewModeInitializedRef.current = true;
      return;
    }
    setUrlViewMode(viewMode);
  }, [viewMode, setUrlViewMode]);

  // Reset mode-specific filter state when switching between reassessments and
  // new-assessments. The shared species cache (SpeciesCacheContext) is NOT cleared
  // here — it's keyed by the exact request URL, which already differs between modes
  // (`?taxon=X` vs `?taxon=X&category=NE`), so each mode's data survives the switch
  // independently and toggling back to a mode already loaded for the current taxon
  // is instant instead of re-fetching from scratch every time.
  const prevViewModeRef = useRef(viewMode);
  useEffect(() => {
    if (prevViewModeRef.current === viewMode) return;
    prevViewModeRef.current = viewMode;
    // Clear assessment-specific filters (preserve search + species so search-bar navigation survives mode
    // switch; also preserve selectedSubgroups — new-assessments mode fetches a selected sub-group directly
    // (see the fetch effect below), so e.g. toggling Unassessed while viewing an SSC group should stay
    // scoped to that group, not fall back to all of Mammals)
    setSelectedCategories(new Set());
    setSelectedYearRanges(new Set());
    setSelectedAssessmentYears(new Set());
    setSelectedDescribedYears(new Set());
    setSelectedCountries(new Set());
    for (const key of GBIF_RANGE_KEYS) setGbifRanges(key, new Set());
    setSelectedAssessmentCounts(new Set());
    setSelectedSystems(new Set());
    setSelectedPopulationTrends(new Set());
    setSelectedMovementPatterns(new Set());
    setSelectedThreats(new Set());
    setExpandedThreat(new Set());
    setSelectedCriteria(new Set());
    setExpandedCriteria(new Set());
    setSelectedHabitat(new Set());
    setExpandedHabitat(new Set());
    setHabitatBreadth(null);
    setSelectedHabitatImportance(new Set(ALL_HABITAT_IMPORTANCE));
    setSelectedHabitatSeasons(new Set(ALL_HABITAT_SEASONS));
    setSelectedHabitatSuitability(new Set(ALL_HABITAT_SUITABILITY));
    setEndemicsOnly(false);
    setSelectedGrowthForms(new Set());
    setSelectedAssessors(new Set());
    setSelectedReviewers(new Set());
    setSelectedFacilitators(new Set());
    setSelectedContributors(new Set());
    setSelectedInstitutions(new Set());
    setSort(null, "desc");
    setShowOnlyStarred(false);
  }, [viewMode, setSelectedTaxa, setSelectedCategories, setSelectedYearRanges, setSelectedAssessmentYears, setSelectedDescribedYears, setSelectedCountries, setGbifRanges, setSelectedAssessmentCounts, setSelectedSystems, setSelectedPopulationTrends, setSelectedMovementPatterns, setSelectedThreats, setSelectedCriteria, setSelectedHabitat, setHabitatBreadth, setSelectedHabitatImportance, setSelectedHabitatSeasons, setSelectedHabitatSuitability, setEndemicsOnly, setSelectedGrowthForms, setSelectedAssessors, setSelectedReviewers, setSelectedFacilitators, setSelectedContributors, setSelectedInstitutions, setSort]);

  // Set by the navigations that already produce a complete, fully-specified
  // state in one atomic update (a sub-group selection that also moves the view
  // root, "All Species" resetting everything) — the generic per-field reset
  // effect below must not run a second, partial pass over what they just set.
  const skipClearOnTaxaChangeRef = useRef(false);

  // Taxon toggle handler (used by TaxaSummary)
  // Regular click: select only that taxon (or deselect if already sole selection)
  // Cmd/Ctrl+Click on taxon row: multi-select toggle (expands taxa summary to show all rows)
  const handleToggleTaxon = useCallback((taxonId: string, event: React.MouseEvent) => {
    const isMulti = event.metaKey || event.ctrlKey;

    // Clicking a specific taxon row while browsing a scoped bare summary table
    // (Country view, a selection made, no taxon picked yet — see TaxaSummary's
    // countryMode rendering) exits to the full charts+species-table view, still
    // scoped the same way (selectedCountries untouched). Atomic (one history push) via
    // exitLayoutModeForTaxon, so a single "back" press cleanly restores that view's landing page
    // instead of layoutMode and taxa unwinding as separate history entries.
    // The "all" row and multi-select (ctrl/cmd-click) cases fall through to
    // the general path below instead — rarer, and "all" isn't a real taxon
    // drill-down (see its own branch just below).
    if (isScopeLayout(layoutMode) && taxonId !== "all" && !isMulti) {
      exitLayoutModeForTaxon(taxonId, layoutMode);
      return;
    }
    if (isScopeLayout(layoutMode)) setLayoutMode(null);

    // "all" row behavior:
    // - If anything is selected (nested view), return to landing page
    // - Only select "all" when clicking from the landing page itself (nothing selected)
    if (taxonId === "all") {
      if (selectedTaxa.size > 0 || selectedSubgroups.size > 0) {
        if (isScopeLayout(originLayout)) {
          // Came from Country View's landing page via a taxon drill-down
          // (exitLayoutModeForTaxon) — return there instead of the generic
          // default view. See originLayout's own doc in useFilterParams.ts.
          // fromPopstateRef first: this taxa non-empty→empty transition is
          // part of one atomic, fully-specified navigation (countries stays
          // as-is), not a generic "taxon deselected" — without the ref, the
          // "reset filters on taxa change" effect below would immediately
          // clear the very countries this navigation means to keep (see
          // its own comment on enterCountryDrilldown for the same escape hatch).
          fromPopstateRef.current = true;
          returnToLayoutMode(originLayout);
          return;
        }
        // Return to the landing page — the same table a fresh visit lands on,
        // so this drops every filter along with the taxa/sub-group selection,
        // the header search bar's `search=` and any open species panel with
        // them. Atomic (clearAllFiltersAndTaxa is one setState + one history
        // push) rather than a taxa-clear that leaves the reset to the effect
        // below: one back-press then returns to the drill-down instead of
        // unwinding through a half-cleared intermediate. The ref tells that
        // effect this transition is already complete, so it doesn't run a
        // second, redundant pass over it.
        skipClearOnTaxaChangeRef.current = true;
        clearAllFiltersAndTaxa();
        setShowOnlyStarred(false);
        return;
      }
      // On landing page: toggle "all" on/off. In new-assessments the API answers "all"
      // with tooLarge (no rows), so it shows the drill-down prompt rather than ~2M rows.
      setSelectedTaxa(prev => {
        if (prev.has("all")) return new Set<string>();
        return new Set(["all"]);
      });
      return;
    }

    // Single click on already-sole-selected taxon: keep selected (TaxaSummary
    // handles expand/collapse toggle). Clear search/species if active.
    if (!isMulti && selectedTaxa.size === 1 && selectedTaxa.has(taxonId)) {
      if (searchFilter || urlSpecies != null) {
        clearAllFilters();
      }
      return;
    }

    setSelectedTaxa(prev => {
      if (isMulti) {
        // Remove "all" if present when multi-selecting specific taxa
        const next = new Set(prev);
        next.delete("all");
        if (next.has(taxonId)) {
          next.delete(taxonId);
        } else {
          next.add(taxonId);
        }
        return next;
      }
      // Switching to a different taxon — clear subgroups
      setSelectedSubgroups(new Set());
      return new Set([taxonId]);
    });
  }, [setSelectedTaxa, setSelectedSubgroups, selectedTaxa, selectedSubgroups, isNewAssessments, searchFilter, urlSpecies, clearAllFilters, clearAllFiltersAndTaxa, layoutMode, setLayoutMode, exitLayoutModeForTaxon, originLayout, returnToLayoutMode, fromPopstateRef]);

  // Reset all other filters when taxa selection changes
  const prevTaxaRef = useRef(selectedTaxa);
  useEffect(() => {
    const prev = prevTaxaRef.current;
    prevTaxaRef.current = selectedTaxa;
    // Consume the popstate flag up front, before any early return below.
    // parseParams builds a fresh Set on every popstate, so this effect re-runs
    // for each one — but a popstate that doesn't *change* the taxa (searching a
    // species from within the taxon it already sits in) used to bail out at the
    // contents check with the flag still raised, and the next genuine taxon
    // click would then read that stale flag and skip its reset entirely,
    // leaving the previous taxon's filters applied to the new one.
    const fromPopstate = fromPopstateRef.current;
    fromPopstateRef.current = false;
    // Skip if taxa haven't actually changed (same reference or same contents)
    if (prev === selectedTaxa) return;
    if (prev.size === selectedTaxa.size && [...selectedTaxa].every(t => prev.has(t))) return;
    // Skip clearing when taxa changed as a side-effect of subgroup selection
    if (skipClearOnTaxaChangeRef.current) {
      skipClearOnTaxaChangeRef.current = false;
      return;
    }
    // Skip clearing when the taxa change came from URL navigation (popstate) —
    // the URL already contains the complete state (e.g. from search bar navigation).
    if (fromPopstate) return;
    // Skip clearing when going from no taxa to some taxa — this happens during
    // URL hydration (useFilterParams starts empty then populates from URL) and
    // there are no taxa-specific filters to reset when nothing was selected before.
    if (prev.size === 0) return;
    clearAllFilters();
    setShowOnlyStarred(false);
  }, [selectedTaxa, clearAllFilters, fromPopstateRef]);

  const [showOnlyStarred, setShowOnlyStarred] = useState(false);
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false);
  // Reassessment Triage as an ever-present sidebar on wide screens.
  const isWide = useSyncExternalStore(
    (cb) => { const mq = window.matchMedia(SIDEBAR_QUERY); mq.addEventListener("change", cb); return () => mq.removeEventListener("change", cb); },
    () => window.matchMedia(SIDEBAR_QUERY).matches,
    () => false,
  );
  const triageInSidebar = isWide;
  // The window's height, for capping the summary triage panel at it.
  const viewportHeight = useSyncExternalStore(
    (cb) => { window.addEventListener("resize", cb); return () => window.removeEventListener("resize", cb); },
    () => window.innerHeight,
    () => 0,
  );
  // Always starts collapsed: the sidebar is opt-in on every visit, opened
  // from its rail, and not remembered.
  const [triageSidebarCollapsed, setTriageSidebarCollapsed] = useState(true);
  /** The species table's card, for the triage selection's "↓ table" link. */
  const speciesTableRef = useRef<HTMLDivElement>(null);
  // Set, not a single string (like expandedCriteria below) — multi-selecting
  // two top-level threats (cmd-click) should show pills below BOTH, not just
  // whichever was clicked last.
  const [expandedThreat, setExpandedThreat] = useState<Set<string>>(new Set());

  // Keep the threats drill-down in sync with the selection. Whenever an expanded
  // top-level category is no longer represented in the selection — because the
  // threats were cleared (Clear all / chip ×), a child was deselected, or the view
  // was reset — collapse that category's pills so no stale level lingers.
  // Independent per category, mirroring expandedCriteria's effect below.
  useEffect(() => {
    setExpandedThreat(prev => {
      let changed = false;
      const next = new Set(prev);
      for (const ec of prev) {
        const stillSelected = Array.from(selectedThreats).some(c => c === ec || c.startsWith(ec + "."));
        if (!stillSelected) { next.delete(ec); changed = true; }
      }
      return changed ? next : prev;
    });
  }, [selectedThreats]);

  // Set, not a single string, so multiple branches can be drilled into and stay open
  // at once (e.g. B1b AND C2a both expanded simultaneously) — needed for proper
  // multi-select across branches; a single "last expanded" value would collapse
  // whichever branch you weren't currently clicking in.
  const [expandedCriteria, setExpandedCriteria] = useState<Set<string>>(new Set());

  // Mirrors the threats drill-down effect above: collapse each expanded branch once
  // it's no longer represented in the selection (independently — clearing one
  // branch's selection doesn't touch another still-selected branch's expansion).
  useEffect(() => {
    setExpandedCriteria(prev => {
      let changed = false;
      const next = new Set(prev);
      for (const ec of prev) {
        const stillSelected = Array.from(selectedCriteria).some(c => c === ec || c.startsWith(ec));
        if (!stillSelected) { next.delete(ec); changed = true; }
      }
      return changed ? next : prev;
    });
  }, [selectedCriteria]);

  // Habitat drill-down — Set-based like expandedThreat above, for the same
  // reason: multi-selecting two top-level habitats should show pills below
  // both.
  const [expandedHabitat, setExpandedHabitat] = useState<Set<string>>(new Set());

  useEffect(() => {
    setExpandedHabitat(prev => {
      let changed = false;
      const next = new Set(prev);
      for (const ec of prev) {
        const stillSelected = Array.from(selectedHabitat).some(c => c === ec || c.startsWith(ec + "."));
        if (!stillSelected) { next.delete(ec); changed = true; }
      }
      return changed ? next : prev;
    });
  }, [selectedHabitat]);

  // Habitat chart pagination — 18 top-level categories is more than
  // comfortably fits in the card's fixed chart height, so page through them
  // (max 10/page) rather than scroll. Clamped inline (not reset via effect)
  // so a shrinking result set after other filters change just lands on the
  // last valid page instead of an empty one.
  const [habitatPage, setHabitatPage] = useState(0);
  const HABITAT_PAGE_SIZE = 10;

  // Assessors/Reviewers chart: one merged, toggleable chart (like an earlier
  // version of this page had) instead of two permanently side-by-side charts
  // — halves the vertical space these together take up, at the cost of one
  // click to see the other list. Local-only UI state, not URL-synced (same as
  // e.g. habitatPage above) since it's a view toggle, not a filter.
  // Every visitor opens on the same default; nothing is remembered between
  // visits, so everyone sees a consistent view.
  const [assessorReviewerMode, setAssessorReviewerMode] = useState<CreditChartMode>("assessors");
  // Birds open on Facilitators instead: every bird assessment credits
  // "BirdLife International" as the assessor, so the Assessors chart is one
  // bar, and the facilitator line is the one that names people. Swaps only
  // between the two defaults, so a Reviewers/Contributors/Institutions choice
  // survives moving into or out of Birds. selectedTaxa hydrates from the URL
  // after mount, hence an effect rather than an initializer.
  const birdsOnly = selectedTaxa.size === 1 && selectedTaxa.has("birds");
  useEffect(() => {
    setAssessorReviewerMode((mode) =>
      birdsOnly && mode === "assessors" ? "facilitators"
        : !birdsOnly && mode === "facilitators" ? "assessors"
        : mode);
  }, [birdsOnly]);

  // Which credit line the Suggested Experts tab ranks. A legacy
  // ?tab=assessors/reviewers link names a role explicitly. It arrives LATE:
  // useFilterParams hydrates from window.location in its own mount effect, so
  // urlTab is still null on the first pass — hence an effect on urlTab rather
  // than an initializer. Opening the tab then rewrites ?tab= to "candidates",
  // which yields no legacy role and so leaves the chosen role alone.
  // null until someone picks a role: the default then depends on the species,
  // Facilitators for a bird (see birdsOnly above), Assessors otherwise.
  const [candidateRole, setCandidateRole] = useState<CreditRole | null>(null);
  useEffect(() => {
    const legacy = roleFromLegacyTab(urlTab);
    if (legacy) setCandidateRole(legacy);
  }, [urlTab]);

  // Breadth/Importance/Season/Suitability dropdown menus in the Habitat card header
  // (replacing a wall of individual toggle buttons — Breadth is a single-select
  // Specialist/Generalist choice, Exclude minor a single checkbox, Season a
  // multi-select list of all 5 IUCN values).
  // Threats card's scope dropdown (threatened-only vs all species).
  const [threatsScopeMenuOpen, setThreatsScopeMenuOpen] = useState(false);
  const threatsScopeMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!threatsScopeMenuOpen) return;
    const handler = (e: MouseEvent) => {
      if (threatsScopeMenuRef.current && !threatsScopeMenuRef.current.contains(e.target as Node)) {
        setThreatsScopeMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [threatsScopeMenuOpen]);

  const [habitatBreadthMenuOpen, setHabitatBreadthMenuOpen] = useState(false);
  const [habitatImportanceMenuOpen, setHabitatImportanceMenuOpen] = useState(false);
  const [habitatSeasonMenuOpen, setHabitatSeasonMenuOpen] = useState(false);
  const [habitatSuitabilityMenuOpen, setHabitatSuitabilityMenuOpen] = useState(false);
  const habitatBreadthMenuRef = useRef<HTMLDivElement>(null);
  const habitatImportanceMenuRef = useRef<HTMLDivElement>(null);
  const habitatSeasonMenuRef = useRef<HTMLDivElement>(null);
  const habitatSuitabilityMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!habitatBreadthMenuOpen && !habitatImportanceMenuOpen && !habitatSeasonMenuOpen && !habitatSuitabilityMenuOpen) return;
    const handler = (e: MouseEvent) => {
      if (habitatBreadthMenuRef.current && !habitatBreadthMenuRef.current.contains(e.target as Node)) {
        setHabitatBreadthMenuOpen(false);
      }
      if (habitatImportanceMenuRef.current && !habitatImportanceMenuRef.current.contains(e.target as Node)) {
        setHabitatImportanceMenuOpen(false);
      }
      if (habitatSeasonMenuRef.current && !habitatSeasonMenuRef.current.contains(e.target as Node)) {
        setHabitatSeasonMenuOpen(false);
      }
      if (habitatSuitabilityMenuRef.current && !habitatSuitabilityMenuRef.current.contains(e.target as Node)) {
        setHabitatSuitabilityMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [habitatBreadthMenuOpen, habitatImportanceMenuOpen, habitatSeasonMenuOpen, habitatSuitabilityMenuOpen]);

  // Stable callback for debounced search input
  const handleSearch = useCallback((value: string) => {
    setSearchFilter(value);
  }, [setSearchFilter]);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const PAGE_SIZE = pageSize;

  // ── Data fetching ────────────────────────────────────────────────────
  // Species are fetched and cached in the shared SpeciesCacheContext (keyed by
  // the exact request URL, e.g. `/api/redlist/species?taxon=birds`), not local
  // component state, which keeps Assessed vs Not Evaluated data for the same
  // taxon separate, since their URLs differ
  // (`?taxon=birds` vs `?taxon=birds&category=NE`) without needing an explicit
  // mode-prefixed cache key.
  // The home summary (no taxon picked) has the triage rail too. Its dots are
  // All Species', built straight from the cached list (home has no filters):
  // not through the page's own species pipeline, which would compute every
  // chart for 175k species each time the panel opened. Requested on first
  // opening and cached after, so closing and reopening is instant. (Awaiting
  // 1st Assessment can't load "all", too many species, so its home panel
  // offers the groups.)
  // The Country view (its map, or a country's summary table, before a taxon
  // is picked) has it too, the same way: All Species' rows, narrowed to the
  // selected countries. It has no other filters, and no Awaiting view.
  const onHome = selectedTaxa.size === 0 && !isScopeLayout(layoutMode) && urlSpecies == null;
  const onCountryView = selectedTaxa.size === 0 && layoutMode === "country" && urlSpecies == null;
  // Expanded: the triage in a large overlay (triageModal), for room to tell
  // the dots apart; the sidebar keeps a placeholder, so the canvas is drawn
  // once. Without a sidebar (phones), it's where the triage opens.
  const [triageExpanded, setTriageExpanded] = useState(false);
  // Home's triage is sidebar-only: All Species is too large a load for a phone.
  const summaryTriage = triageInSidebar && (onHome || onCountryView);
  const summaryTriageOpen = summaryTriage && !triageSidebarCollapsed && !isNewAssessments;
  const homeAllUrl = speciesApiUrl("all", "");
  useEffect(() => { if (summaryTriageOpen) cache.request(homeAllUrl); }, [summaryTriageOpen, homeAllUrl, cache.request]); // eslint-disable-line react-hooks/exhaustive-deps -- cache.request, as for the fetch effect below
  const homeAllEntry = cache.entries[homeAllUrl];
  const homeAllSpecies = summaryTriage && homeAllEntry && !homeAllEntry.tooLarge ? homeAllEntry.species : null;
  /** The summary triage's species: All Species, or on the Country view those
   *  recorded in a selected country (the summary table's own rule). */
  const summarySpecies = useMemo(() => {
    if (!homeAllSpecies || !onCountryView || selectedCountries.size === 0) return homeAllSpecies;
    return homeAllSpecies.filter((s) => inPlaces(s, selectedCountries));
  }, [homeAllSpecies, onCountryView, selectedCountries]);
  // While the home triage is up, make All Species' record-mode copies
  // (inGbifMode, kept per row) in idle moments, a chunk at a time: a box or a
  // dot then moves to All Species or a group without making them all at once.
  useEffect(() => {
    if (!homeAllSpecies) return;
    const rows = homeAllSpecies;
    let i = 0, cancelled = false;
    const idle = (cb: (d: { timeRemaining(): number }) => void) =>
      typeof window.requestIdleCallback === "function" ? window.requestIdleCallback(cb) : window.setTimeout(() => cb({ timeRemaining: () => 8 }), 1);
    const step = (d: { timeRemaining(): number }) => {
      if (cancelled) return;
      while (i < rows.length && d.timeRemaining() > 1) {
        for (const end = Math.min(i + 500, rows.length); i < end; i++) inGbifMode(rows[i], gbifRecordMode);
      }
      if (i < rows.length) idle(step);
    };
    idle(step);
    return () => { cancelled = true; };
  }, [homeAllSpecies, gbifRecordMode]);
  const error = useMemo(() => {
    if (selectedTaxa.size === 0) return null;
    const fetchSet = isNewAssessments && selectedSubgroups.size > 0 ? [...selectedSubgroups] : [...selectedTaxa];
    const categoryParam = isNewAssessments ? "&category=NE" : "";
    for (const t of fetchSet) {
      const err = cache.errors[speciesApiUrl(t, categoryParam)];
      if (err) return err;
    }
    return null;
  }, [selectedTaxa, selectedSubgroups, isNewAssessments, cache.errors, speciesApiUrl]);

  // Determine which taxa need fetching, and request them from the shared cache
  useEffect(() => {
    if (selectedTaxa.size === 0) return;

    // In new-assessments mode, a drill-down fetches the SUB-GROUP directly so a sub-group of
    // a too-large aggregate (e.g. crustaceans under invertebrates, beetles under insects)
    // loads on its own instead of being filtered out of the parent's empty (tooLarge) result.
    const fetchSet = isNewAssessments && selectedSubgroups.size > 0
      ? [...selectedSubgroups]
      : [...selectedTaxa];
    const categoryParam = isNewAssessments ? "&category=NE" : "";

    // If "all" is already cached, no individual fetches needed — "all" data covers everything.
    // Not a tooLarge "all" (new-assessments): that has no rows, so each taxon is still fetched.
    const allCached = cache.entries[speciesApiUrl("all", categoryParam)];
    if (allCached && !allCached.tooLarge && !selectedTaxa.has("all")) return;

    for (const taxonId of fetchSet) {
      cache.request(speciesApiUrl(taxonId, categoryParam));
    }
  // cache.entries (for the "all" fast-path check above) + cache.request
  // specifically, not the whole cache object: the linter conservatively wants
  // the whole object for any method call off a hook-returned value, but
  // cache.request's identity only ever changes together with cache.entries (see
  // SpeciesCacheContext) — depending on the whole object would additionally
  // re-run this on every loadingUrls/errors-only update.
  }, [selectedTaxa, selectedSubgroups, isNewAssessments, cache.entries, cache.request, speciesApiUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  // "Loading" means one of the currently-relevant URLs is still in flight —
  // deliberately not "is anything in the shared cache loading", which can include
  // requests for a selection the user has already moved on from.
  const speciesLoading = useMemo(() => {
    if (selectedTaxa.size === 0) return false;
    const fetchSet = isNewAssessments && selectedSubgroups.size > 0 ? [...selectedSubgroups] : [...selectedTaxa];
    const categoryParam = isNewAssessments ? "&category=NE" : "";
    return fetchSet.some(t => cache.loadingUrls.has(speciesApiUrl(t, categoryParam)));
  }, [selectedTaxa, selectedSubgroups, isNewAssessments, cache.loadingUrls, speciesApiUrl]);

  // Merge species from all fetched taxa relevant to current selection
  const assessedSpecies = useMemo(() => {
    if (selectedTaxa.size === 0) return [];
    const categoryParam = isNewAssessments ? "&category=NE" : "";
    // If "all" is cached for this mode, use it directly (unless it's a tooLarge "all",
    // which has no rows and so covers nothing).
    const allEntry = cache.entries[speciesApiUrl("all", categoryParam)];
    if (allEntry && !allEntry.tooLarge) return allEntry.species;
    // In new-assessments mode a drill-down is fetched per sub-group, so merge those caches
    // when sub-groups are selected; otherwise merge the per-taxon caches.
    const sourceIds = isNewAssessments && selectedSubgroups.size > 0 ? [...selectedSubgroups] : [...selectedTaxa];
    let merged: RedListSpecies[] = [];
    for (const taxonId of sourceIds) {
      const entry = cache.entries[speciesApiUrl(taxonId, categoryParam)];
      if (entry) merged = merged.concat(entry.species);
    }
    return merged;
  }, [selectedTaxa, selectedSubgroups, cache.entries, isNewAssessments, speciesApiUrl]);

  // assessedSpecies already contains NE species in new-assessments mode (the
  // main fetch above handles that); in Assessed mode it's assessed-only.
  // Every memo below reads the GBIF counts of the record mode in force: the
  // rows are put in it (inGbifMode) after the taxa filter, which reads none of
  // the fields it sets, so a taxon picked from the cached All Species list
  // only copies its own rows.

  // Filter by selected taxa + subgroup only — no other filters applied. This is
  // the "true total" baseline the Country map tooltip shows alongside its fully
  // filtered count (see countryStatsForMapTotal below), since every memo past
  // this point narrows further.
  const taxaFilteredSpeciesBase = useMemo(() => {
    let filtered = assessedSpecies;
    // In new-assessments mode with a sub-group selected, species were fetched per sub-group
    // (taxon_id = the sub-group), so the speciesMatchesNode filter below is authoritative —
    // skip the parent taxon_id filter, which would otherwise drop them.
    if (selectedTaxa.size > 0 && !selectedTaxa.has("all") && !(isNewAssessments && selectedSubgroups.size > 0)) {
      // Display-root entries (the 8 taxa) match by taxon_id. Any selected taxon
      // that isn't a taxonomy node — an arbitrary rank like ?taxa=turdidae or
      // ?taxa=panthera — is matched against the species' own class/order/family/genus
      // (#261). Genus is derived from the leading word of the scientific name, the
      // same way the server's resolveWhere does it (no genus column exists).
      const arbitrary = [...selectedTaxa].filter((t) => t !== "all" && !findNode(t)).map((t) => t.toLowerCase());
      // NE rows come from per-group files stamped with their group's display taxon
      // (lib/species-lists), not the requested taxon as the route once stamped them, so
      // a non-display-root selection (e.g. an SSC root) matches them by node membership.
      const nodeRoots = [...selectedTaxa].filter((t) => t !== "all" && findNode(t));
      filtered = filtered.filter((s) =>
        (s.taxon_id != null && selectedTaxa.has(s.taxon_id)) ||
        (s.category === "NE" && nodeRoots.some((t) => speciesMatchesNode(s, t))) ||
        (arbitrary.length > 0 && arbitrary.some((v) =>
          (s.class_name ?? "").toLowerCase() === v ||
          (s.order_name ?? "").toLowerCase() === v ||
          (s.family ?? "").toLowerCase() === v ||
          matchesBreakdownName(s, "genus", v))),
      );
    }
    if (selectedSubgroups.size > 0) {
      filtered = filtered.filter(s =>
        Array.from(selectedSubgroups).some(sg => speciesMatchesNode(s, sg))
      );
    }
    // Narrow to one breakdown row from a described-species popover (bd= URL param —
    // see TaxaSummary.tsx's BreakdownList). Gated on the filter's own nodeId still
    // being selected: a stale bd= surviving a later, unrelated navigation (any
    // setSelectedSubgroups/setSelectedTaxa call resets it, but this is a second,
    // cheap line of defense) becomes inert instead of silently hiding every species.
    if (breakdownFilter && selectedSubgroups.has(breakdownFilter.nodeId)) {
      filtered = filtered.filter(s => matchesBreakdownName(s, breakdownFilter.rank, breakdownFilter.name, breakdownFilter.nodeId));
      // CoL Match / No CoL Match split within this name's Assessed count (only
      // meaningful for assessed species, which is all `species` is in reassessments
      // mode — the id lists are only ever sent alongside view=reassessments).
      if (breakdownFilter.onlyIds?.length) {
        const ids = new Set(breakdownFilter.onlyIds);
        filtered = filtered.filter(s => s.sis_taxon_id != null && ids.has(s.sis_taxon_id));
      } else if (breakdownFilter.excludeIds?.length) {
        const ids = new Set(breakdownFilter.excludeIds);
        filtered = filtered.filter(s => s.sis_taxon_id == null || !ids.has(s.sis_taxon_id));
      }
    }
    return filtered.map((s) => inGbifMode(s, gbifRecordMode));
  }, [assessedSpecies, gbifRecordMode, selectedTaxa, selectedSubgroups, isNewAssessments, breakdownFilter]);

  // The taxon header's photo. iNaturalist's own default photo for the taxon
  // when it has one (looked up by the rank name, e.g. "Primates"). Otherwise,
  // or for a group that isn't one clade (Fishes), the photo of its
  // most-recorded species (by GBIF records) from its own list, Homo sapiens
  // excluded. That species is chosen once per taxon, so the fallback photo
  // doesn't change when the view switches to a different list.
  // taxonPhoto: undefined while still looking, null when there's none.
  const [repSpeciesByTaxon, setRepSpeciesByTaxon] = useState<Record<string, string>>({});
  // Picked in the same render the list arrives (an effect would leave one
  // render with a list but no pick), then remembered so it sticks.
  const pickedSpecies = useMemo(() => {
    let best: string | null = null;
    let bestN = -1;
    for (const sp of taxaFilteredSpeciesBase) {
      if (sp.scientific_name === "Homo sapiens") continue;
      const n = sp.gbif_all_records_count ?? sp.gbif_georeferenced_records_count ?? 0;
      if (n > bestN) { best = sp.scientific_name; bestN = n; }
    }
    return best;
  }, [taxaFilteredSpeciesBase]);
  const repSpecies = selectedRow ? repSpeciesByTaxon[selectedRow.id] ?? pickedSpecies : null;
  useEffect(() => {
    if (!selectedRow || !pickedSpecies || repSpeciesByTaxon[selectedRow.id]) return;
    setRepSpeciesByTaxon((prev) => ({ ...prev, [selectedRow.id]: pickedSpecies }));
  }, [selectedRow, pickedSpecies, repSpeciesByTaxon]);
  // Whether the current selection's species list has been fetched at all —
  // speciesLoading alone is also false in the render before the fetch starts,
  // which would otherwise read as "no species, show the icon".
  const speciesListFetched = useMemo(() => {
    if (selectedTaxa.size === 0) return false;
    const categoryParam = isNewAssessments ? "&category=NE" : "";
    const allEntry = cache.entries[speciesApiUrl("all", categoryParam)];
    if (allEntry && !allEntry.tooLarge) return true;
    const ids = isNewAssessments && selectedSubgroups.size > 0 ? [...selectedSubgroups] : [...selectedTaxa];
    return ids.every((t) => cache.entries[speciesApiUrl(t, categoryParam)]);
  }, [selectedTaxa, selectedSubgroups, isNewAssessments, cache.entries, speciesApiUrl]);
  // Lookups cached by what was asked ("any:Primates", "sp:Macaca fascicularis"),
  // so a stale result never shows for a new taxon and a photo already showing
  // never flips back to the spinner. undefined = not answered yet, null = none.
  const [photoResults, setPhotoResults] = useState<Record<string, { url: string; credit: string | null } | null>>({});
  const ownKey = taxonRank ? `any:${taxonRank.name}` : null;
  const spKey = repSpecies ? `sp:${repSpecies}` : null;
  const ownPhoto = ownKey ? photoResults[ownKey] : null;
  const needSpecies = !ownKey || ownPhoto === null;
  useEffect(() => {
    const wanted: [string, string, boolean][] = [];
    if (ownKey && !(ownKey in photoResults)) wanted.push([ownKey, taxonRank!.name, true]);
    if (needSpecies && spKey && !(spKey in photoResults)) wanted.push([spKey, repSpecies!, false]);
    for (const [key, name, anyRank] of wanted) {
      loadThumbnail(name, { anyRank }).then((img) => {
        const url = img?.mediumUrl ?? img?.squareUrl ?? null;
        setPhotoResults((prev) => ({ ...prev, [key]: url ? { url, credit: img?.attribution ?? null } : null }));
      });
    }
  }, [ownKey, spKey, needSpecies, photoResults, taxonRank, repSpecies]);
  // Called from the header's render (below neTooLarge's declaration).
  const resolveTaxonPhoto = (): { url: string; credit: string | null } | null | undefined => {
    if (!selectedRow) return null;
    if (ownKey) {
      if (ownPhoto === undefined) return undefined;
      if (ownPhoto) return { url: ownPhoto.url, credit: ownPhoto.credit };
    }
    if (spKey) {
      const sp = photoResults[spKey];
      if (sp === undefined) return undefined;
      return sp ? { url: sp.url, credit: sp.credit } : null;
    }
    // No species picked: the list isn't in yet, or it's empty / too large to load.
    return speciesListFetched || neTooLarge || error ? null : undefined;
  };


  // Outdated is left out of taxaFilteredSpeciesBase (above) so the
  // Range/Year chart (which shares this same "when was this species assessed"
  // dimension) can show the full distribution and mute — not remove — bars that
  // don't match the Outdated toggle, mirroring how the Conservation Status chart
  // mutes bars for selectedCategories rather than dropping them. Every other
  // memo/the table uses this outdated-filtered version, so the Outdated button
  // behaves like a real, dashboard-wide filter everywhere except its own chart.
  const taxaFilteredSpeciesNoPreview = useMemo(() => {
    if (!exactFilters.outdated) return taxaFilteredSpeciesBase;
    const wantOutdated = exactFilters.outdated === "yes";
    return taxaFilteredSpeciesBase.filter(s => isOutdated(s.assessment_date, dataAsOf) === wantOutdated);
  }, [taxaFilteredSpeciesBase, exactFilters.outdated, dataAsOf]);

  // Helper to check if species matches year range filter
  const matchesYearRangeFilter = useCallback((assessmentDate: string | null, yearRanges: Set<string> = selectedYearRanges): boolean => {
    if (yearRanges.size === 0) return true;
    if (!assessmentDate) return false;
    const years = yearsSince(assessmentDate);
    for (const range of yearRanges) {
      switch (range) {
        case "<1 year": if (years < 1) return true; break;
        case "1-5 years": if (years >= 1 && years < 5) return true; break;
        case "5-10 years": if (years >= 5 && years < 10) return true; break;
        case "10-20 years": if (years >= 10 && years < 20) return true; break;
        case "20+ years": if (years >= 20) return true; break;
      }
    }
    return false;
  }, [selectedYearRanges]);

  // Helper to check if species matches specific assessment year(s) filter
  // Its values are years (the chart's bars) or month ranges (a triage box): lib/assessment-date-range.
  const matchesAssessmentYearFilter = useCallback((assessmentDate: string | null, years: Set<string> = selectedAssessmentYears): boolean => {
    if (years.size === 0) return true;
    if (!assessmentDate) return false;
    return inAssessmentSelection(assessmentDate, years);
  }, [selectedAssessmentYears]);

  // Helper to check if species matches GBIF observation range filter
  // Every GBIF Records selection (six: Total / New / % New, each all records or
  // georeferenced) must hold, the way assessors and reviewers combine. `skip`
  // is the chart's own key, so its bars keep showing what clicking would select.
  const matchesGbifFilters = useCallback((s: Species, skip?: GbifRangeKey): boolean =>
    matchesGbifRanges(s, gbifRanges, skip), [gbifRanges]);

  // Bucket a species' assessment_count into a chart-bar label. 5+ collapses the
  // long tail (a handful of species have 8-9 historical assessments) into one bar.
  const assessmentCountBucket = useCallback((count: number | null | undefined): string => {
    const n = count ?? 1;
    return n >= 5 ? "5+" : String(n);
  }, []);

  // Helper to check if species matches the number-of-assessments filter (#423 item 1)
  const matchesAssessmentCountFilter = useCallback((count: number | null | undefined, counts: Set<string> = selectedAssessmentCounts): boolean => {
    if (counts.size === 0) return true;
    return counts.has(assessmentCountBucket(count));
  }, [selectedAssessmentCounts, assessmentCountBucket]);

  // CoL description-year range bucket for a species (NE/new-assessments only).
  // "Unknown" covers names CoL has no datable source for (chiefly plants/fungi,
  // whose author citations omit the year and lack a dated reference).
  const describedYearBucket = useCallback((year: number | null | undefined): string => {
    if (year == null) return "Unknown";
    if (year < 1900) return "pre-1900";
    if (year < 1950) return "1900-1949";
    if (year < 2000) return "1950-1999";
    if (year < 2010) return "2000-2009";
    if (year < 2020) return "2010-2019";
    return "2020+";
  }, []);

  // Helper to check if species matches the described-year bucket filter
  const matchesDescribedYearFilter = useCallback((year: number | null | undefined, buckets: Set<string> = selectedDescribedYears): boolean => {
    if (buckets.size === 0) return true;
    return buckets.has(describedYearBucket(year));
  }, [selectedDescribedYears, describedYearBucket]);

  // Credits from the latest assessment. These are denormalized inline on the
  // species list (latest_assessors/latest_reviewers/latest_facilitators/
  // latest_contributors/latest_institutions) so the filters work without the
  // full history array (which is fetched lazily for the detail panel).
  const getSpeciesAssessors = useCallback((s: Species): string[] => {
    return parseAssessors(s.latest_assessors);
  }, []);

  const getSpeciesReviewers = useCallback((s: Species): string[] => {
    return parseAssessors(s.latest_reviewers);
  }, []);

  // Facilitators are the individuals behind an organisational assessor. Every
  // bird assessment credits "BirdLife International" as the assessor, so the
  // assessor filter cannot pick out one person's work — the facilitator can.
  const getSpeciesFacilitators = useCallback((s: Species): string[] => {
    return parseAssessors(s.latest_facilitators);
  }, []);

  // Contributors are credited without being assessor or reviewer — workshop
  // participants, data providers. The longest of the credit lines by a distance
  // (~8.5 names per assessment), so this is the costliest getter to run.
  const getSpeciesContributors = useCallback((s: Species): string[] => {
    return parseAssessors(s.latest_contributors);
  }, []);

  // Institutions are organisations, not people — see parseInstitutions.
  const getSpeciesInstitutions = useCallback((s: Species): string[] => {
    return parseInstitutions(s.latest_institutions);
  }, []);

  // Track which view is active in the years-since-assessed chart ("range" buckets vs specific year).
  // Defaults to "year" when a specific-year filter is already active (e.g. from URL).
  const [yearsChartMode, setYearsChartMode] = useState<"range" | "year">(
    () => (selectedAssessmentYears.size > 0 ? "year" : "range")
  );
  // If the URL hydrates with specific years, surface the year view, so a shared
  // link opens on the chart its filter applies to.
  useEffect(() => {
    if (selectedAssessmentYears.size > 0) setYearsChartMode("year");
  }, [selectedAssessmentYears]);

  // Paginate the by-year chart: show 10 years at a time, defaulting to the most recent
  const YEARS_PAGE_SIZE = 10;
  const [yearsPage, setYearsPage] = useState(0);

  // Helper to check if species matches the assessors filter.
  // Case-insensitive SUBSTRING match, so a hand-written ?assessors= link can name
  // a person without their full spelling. (A chart click adds a full name, which substring-matches itself; the only
  // difference is the rare case where one full name is a substring of another.)
  // A credit filter's names, as typed or picked: one that is someone's full
  // name (credited somewhere in the taxon) matches only them, so picking
  // "Pitman, N." doesn't also take "Pitman, N.C."; any other text matches as
  // a substring, so a hand-written link can name someone partially.
  const knownAssessors = useMemo(() => knownCredits(selectedAssessors, getSpeciesAssessors, taxaFilteredSpeciesBase), [selectedAssessors, getSpeciesAssessors, taxaFilteredSpeciesBase]);
  const knownReviewers = useMemo(() => knownCredits(selectedReviewers, getSpeciesReviewers, taxaFilteredSpeciesBase), [selectedReviewers, getSpeciesReviewers, taxaFilteredSpeciesBase]);
  const knownFacilitators = useMemo(() => knownCredits(selectedFacilitators, getSpeciesFacilitators, taxaFilteredSpeciesBase), [selectedFacilitators, getSpeciesFacilitators, taxaFilteredSpeciesBase]);
  const knownContributors = useMemo(() => knownCredits(selectedContributors, getSpeciesContributors, taxaFilteredSpeciesBase), [selectedContributors, getSpeciesContributors, taxaFilteredSpeciesBase]);
  const knownInstitutions = useMemo(() => knownCredits(selectedInstitutions, getSpeciesInstitutions, taxaFilteredSpeciesBase), [selectedInstitutions, getSpeciesInstitutions, taxaFilteredSpeciesBase]);
  const assessorTest = useMemo(() => creditMatcher(selectedAssessors, knownAssessors), [selectedAssessors, knownAssessors]);
  const reviewerTest = useMemo(() => creditMatcher(selectedReviewers, knownReviewers), [selectedReviewers, knownReviewers]);
  const facilitatorTest = useMemo(() => creditMatcher(selectedFacilitators, knownFacilitators), [selectedFacilitators, knownFacilitators]);
  const contributorTest = useMemo(() => creditMatcher(selectedContributors, knownContributors), [selectedContributors, knownContributors]);
  const institutionTest = useMemo(() => creditMatcher(selectedInstitutions, knownInstitutions), [selectedInstitutions, knownInstitutions]);
  const matchesAssessorsFilter = useCallback((s: Species): boolean =>
    selectedAssessors.size === 0 || getSpeciesAssessors(s).some(assessorTest), [selectedAssessors, getSpeciesAssessors, assessorTest]);
  const matchesReviewersFilter = useCallback((s: Species): boolean =>
    selectedReviewers.size === 0 || getSpeciesReviewers(s).some(reviewerTest), [selectedReviewers, getSpeciesReviewers, reviewerTest]);
  const matchesFacilitatorsFilter = useCallback((s: Species): boolean =>
    selectedFacilitators.size === 0 || getSpeciesFacilitators(s).some(facilitatorTest), [selectedFacilitators, getSpeciesFacilitators, facilitatorTest]);
  const matchesContributorsFilter = useCallback((s: Species): boolean =>
    selectedContributors.size === 0 || getSpeciesContributors(s).some(contributorTest), [selectedContributors, getSpeciesContributors, contributorTest]);
  const matchesInstitutionsFilter = useCallback((s: Species): boolean =>
    selectedInstitutions.size === 0 || getSpeciesInstitutions(s).some(institutionTest), [selectedInstitutions, getSpeciesInstitutions, institutionTest]);

  // Possible-taxonomic-revision filter (#col-match): `colMatch` is the coarse
  // toggle — "flagged" = this species has no clean 1:1 Catalogue of Life match,
  // "clean" = it does — and `selectedColReasons` narrows the flagged bucket to
  // specific reasons (lumped, subspecies, not-in-checklist…). Selecting a reason
  // implies flagged, so it doesn't need the toggle set as well. Same shape as
  // habitatBreadth + selectedHabitat.
  const matchesRevisionOnly = useCallback(
    (s: Species): boolean => matchesRevisionFilter(s.col_revision, colMatch, selectedColReasons),
    [colMatch, selectedColReasons],
  );
  // The GBIF matching reconciliation card's filter (lib/gbif-match.ts) rides on the same predicate,
  // so every chart's cross-filter applies it; each card's own tally skips its own half.
  const matchesGbifMatch = useCallback((s: Species): boolean => matchesMatchFilter(s, selectedMatch), [selectedMatch]);
  const matchesColFilter = useCallback(
    (s: Species): boolean => matchesRevisionOnly(s) && matchesGbifMatch(s),
    [matchesRevisionOnly, matchesGbifMatch],
  );

  // Is either half of that filter active? The ≠ marker on a species row keys off
  // this — see the row itself for why the flag is opt-in rather than always on.
  const colFilterActive = colMatch != null || selectedColReasons.size > 0;

  // Consolidates all 5 habitat-related filters into one predicate (rather than 5
  // separate inline checks repeated at every filter site) since major/resident both
  // need the full parsed entry list, not just codes — cheaper to parse once per
  // species per call than to re-derive it 2-3x over.
  // The specialists/exclude-minor/season/suitability logic itself lives in
  // @/lib/habitat-filter (a pure function, unit tested) — this just binds it to
  // the component's current filter state.
  const matchesHabitatFilter = useCallback((s: Species): boolean =>
    matchesHabitatCriteria(s.habitat_codes, {
      selectedHabitat,
      breadth: habitatBreadth,
      importance: selectedHabitatImportance,
      seasons: selectedHabitatSeasons,
      suitability: selectedHabitatSuitability,
    }),
  [selectedHabitat, habitatBreadth, selectedHabitatImportance, selectedHabitatSeasons, selectedHabitatSuitability]);

  // The threat filter, in one place — every chart's cross-filtered count and the
  // species table itself run this, so they can't disagree about what a selected
  // threat means. Two parts:
  //  - the code match itself: prefix-based, so picking a top-level category
  //    ("11") matches every sub-threat under it ("11.1", "11.4", …);
  //  - the scope: under the default "threatened" scope a threat selection ALSO
  //    excludes non-threatened species. IUCN's feedback is that threat coding is
  //    only reliable for CR/EN/VU assessments, so filtering by a threat shouldn't
  //    surface species whose threat data isn't trustworthy — and the Threats
  //    chart's bars (see threatCounts) then count exactly the species that
  //    clicking them selects. "All species" opts back in to the fuller data.
  // Inert while nothing is selected: the scope narrows the threat axis, it is
  // not a standing "threatened only" filter on the whole dashboard.
  const matchesThreatFilter = useCallback((s: Species): boolean => {
    if (selectedThreats.size === 0) return true;
    if (threatsScope === "threatened" && !THREATENED_SET.has(s.category)) return false;
    return s.threat_codes?.some(tc => Array.from(selectedThreats).some(sel => tc === sel || tc.startsWith(sel + "."))) ?? false;
  }, [selectedThreats, threatsScope]);

  // Species details cache (images, criteria, common names)
  const [speciesDetails, setSpeciesDetails] = useState<Record<string, SpeciesDetails>>({});
  // Lazy assessment-history cache, keyed by sis_taxon_id. The species list no
  // longer carries the full history array; it's fetched when a detail row opens.
  const [assessmentHistory, setAssessmentHistory] = useState<Record<number, Species["previous_assessments"]>>({});
  // Catalogue of Life synonyms for the open species (detail panel's CoL tab), fetched lazily.
  type SynInfo = { col_id: string | null; accepted_name: string | null; accepted_authorship: string | null; synonyms: { name: string; authorship: string | null; status: string }[];
    held_as?: { rank: string; status: string; species_name: string } | null };
  const [synonymsBySpecies, setSynonymsBySpecies] = useState<Record<string, SynInfo>>({});

  // Row expansion state (initialized from URL params if present)
  const [selectedSpeciesKey, setSelectedSpeciesKeyRaw] = useState<string | null>(urlSpecies);
  const [activeDetailTab, setActiveDetailTabRaw] = useState<DetailTab>(visibleTab(urlTab));
  // Track which tabs have been visited so we only mount (and fetch data for) a tab on first click
  const [visitedTabs, setVisitedTabs] = useState<Set<string>>(new Set([visibleTab(urlTab)]));
  const urlSpeciesHandledRef = useRef(false);
  // Track whether a tab change was initiated programmatically (click) vs URL navigation (popstate)
  const programmaticTabChangeRef = useRef(false);
  // Whether the user has explicitly picked a tab for the currently open species.
  // When the occurrence tab turns up no records for a not-evaluated species we
  // auto-switch to Catalogue of Life — but only while the user hasn't chosen a tab.
  const manualTabSelectionRef = useRef(false);
  // Guards the auto-switch so it fires at most once per opened species.
  const autoColSwitchedRef = useRef(false);

  // Wrap setters to sync with URL
  const setSelectedSpeciesKey = useCallback((key: string | null) => {
    setSelectedSpeciesKeyRaw(key);
    setSpeciesParam(key, key != null ? "gbif" : "gbif");
    if (key != null) {
      setActiveDetailTabRaw("gbif");
      setVisitedTabs(new Set(["gbif"]));
      manualTabSelectionRef.current = false;
      autoColSwitchedRef.current = false;
    }
  }, [setSpeciesParam]);

  const setActiveDetailTab = useCallback((tab: DetailTab, isManual = true) => {
    setActiveDetailTabRaw(tab);
    programmaticTabChangeRef.current = true;
    if (isManual) manualTabSelectionRef.current = true;
    setTabParam(tab);
    setVisitedTabs(prev => {
      if (prev.has(tab)) return prev;
      const next = new Set(prev);
      next.add(tab);
      return next;
    });
  }, [setTabParam]);

  // When the occurrence tab (GBIF + iNat) reports no records for a not-evaluated
  // species, fall back to the Catalogue of Life tab — unless the user has already
  // navigated to a tab themselves.
  const handleOccurrenceEmpty = useCallback(() => {
    if (manualTabSelectionRef.current || autoColSwitchedRef.current) return;
    autoColSwitchedRef.current = true;
    setActiveDetailTab("col", false);
  }, [setActiveDetailTab]);
  // Sync species/tab from URL params (fires on popstate, e.g. back/forward or search bar navigation).
  // The param IS the row key (`sis-…`/`col-…`), so it needs no per-view translation.
  useEffect(() => {
    if (urlSpecies != null) {
      // Skip visitedTabs reset for programmatic (click) tab changes – only reset on URL navigation
      if (programmaticTabChangeRef.current) {
        programmaticTabChangeRef.current = false;
        return;
      }
      setSelectedSpeciesKeyRaw(urlSpecies);
      setActiveDetailTabRaw(visibleTab(urlTab));
      setVisitedTabs(new Set([visibleTab(urlTab)]));
      // A tab pinned in the URL counts as an explicit choice, so don't auto-switch.
      manualTabSelectionRef.current = visibleTab(urlTab) !== "gbif";
      autoColSwitchedRef.current = false;
      urlSpeciesHandledRef.current = false; // allow auto-page-navigate for new species
    } else {
      // `species=` is gone — close the detail panel. Not just the back button:
      // navigating to another taxa/sub-group row drops the species drill-down
      // with it (SPECIES_SCOPED_RESET in useFilterParams), and without this the
      // row expansion is local state that would keep the old species' panel
      // open under a table it no longer belongs to.
      setSelectedSpeciesKeyRaw(null);
      setActiveDetailTabRaw("gbif");
      setVisitedTabs(new Set(["gbif"]));
      manualTabSelectionRef.current = false;
      autoColSwitchedRef.current = false;
      urlSpeciesHandledRef.current = false;
    }
  }, [urlSpecies, urlTab]);

  // Single-species fast path: use cached search result to render the detail panel
  // immediately without waiting for the bulk table to load.
  const [singleSpeciesPreview, setSingleSpeciesPreview] = useState<RedListSpecies | null>(null);
  useEffect(() => {
    if (urlSpecies == null) {
      setSingleSpeciesPreview(null);
      return;
    }
    // Skip if species is already in bulk-loaded data
    const bulkTaxon = selectedTaxa.size === 1 ? [...selectedTaxa][0] : "all";
    const bulkUrl = speciesApiUrl(bulkTaxon, isNewAssessments ? "&category=NE" : "");
    const allSpecies = cache.entries[bulkUrl]?.species ?? [];
    if (allSpecies.some(s => s.species_key === urlSpecies)) {
      setSingleSpeciesPreview(null);
      return;
    }

    // Use cached search result to construct preview (no API call needed)
    const cached = getLastSearchResult();
    if (cached && cached.species_key === urlSpecies) {
      clearLastSearchResult();
      setSingleSpeciesPreview(previewFromSearchResult(cached));
      urlSpeciesHandledRef.current = true;
      return;
    }

    // Reload or shared link: the cached result only survives an in-page search, so
    // re-resolve the species by the name the search bar left in `search=`. Without this
    // the link renders an empty list whenever the taxon's own list doesn't carry the
    // species — while it's still loading, or permanently for one excluded from the
    // not-evaluated universe by a CoL id collision (see taxaFilteredSpecies).
    if (!searchFilter) return;
    let cancelled = false;
    search(searchFilter, 10)
      .then((data: { results?: SearchResult[] } | null) => {
        if (cancelled || !data) return;
        const hit = data.results?.find(r => r.species_key === urlSpecies);
        if (!hit) return;
        setSingleSpeciesPreview(previewFromSearchResult(hit));
        urlSpeciesHandledRef.current = true;
      })
      .catch(() => { /* preview is a nicety — the list path still applies */ });
    return () => { cancelled = true; };
  }, [urlSpecies]); // eslint-disable-line react-hooks/exhaustive-deps

  // Clear preview once the species appears in bulk-loaded data
  useEffect(() => {
    if (!singleSpeciesPreview) return;
    if (assessedSpecies.some(s => s.species_key === singleSpeciesPreview.species_key)) {
      setSingleSpeciesPreview(null);
    }
  }, [assessedSpecies, singleSpeciesPreview]);

  // Fold the searched species (?species=, previewed from the cached search result) into the
  // species set the charts and table are built from, so the single-species view resolves
  // while the taxon's own list is still loading — or when that list simply doesn't contain
  // it. The latter is real: an NE species whose CoL id was claimed by an assessed congener
  // (a synonym mismatch — Pararge aegeria's id is held by the assessed Pararge xiphioides)
  // is filtered out of the not-evaluated universe as "already assessed", so search is the
  // only way to reach it and the list it lands in will never list it.
  // Dedupe by row key alone. This used to need a name-equality fallback for NE species,
  // because a row from the NE list was keyed on its CoL id while the same species from
  // search was keyed on its GBIF one — two different keys for one species. Both sides
  // resolve through assessment_link to the same `col-…` key now, so the keys match.
  // The triage scatter's selection (boxes, and dots ⌘-clicked in or out)
  // filters the page like any chart; it's in the URL (useFilterParams), as
  // are the scatter's y axes. Its species are those whose plotted place is in
  // a box, or ⌘-clicked in, and not ⌘-clicked out (inTriageSelection): worked
  // out per species here, for the filter, and per dot below, for the scatter.
  // Switching view drops it (page.tsx), as does going home (Clear all).
  //
  // The reassessment scatter's y axis (Total / New / % New, all records /
  // georeferenced), its own choice rather than the GBIF Records chart's:
  // New in the page's record mode unless set. Under a region scope, Total only
  // (as the GBIF Records chart, showNewCounts): the since-assessment counts are
  // measured from the global assessment's date.
  const priorityKeyParam: GbifRangeKey = triageKey ?? `total.${gbifRecordMode}`;
  const priorityKey: GbifRangeKey = showNewCounts ? priorityKeyParam : `total.${gbifKeyParts(priorityKeyParam).mode}`;
  const changePriorityKey = useCallback((k: GbifRangeKey) => setTriageAxis({ key: k }), [setTriageAxis]);
  // The first-assessment triage's (Awaiting 1st Assessment) y axis: total GBIF
  // records, all or georeferenced. Its own choice, like priorityKey.
  const neTriageMode: GbifRecordMode = triageNeMode ?? gbifRecordMode;
  const changeNeTriageMode = useCallback((m: GbifRecordMode) => setTriageAxis({ neMode: m }), [setTriageAxis]);
  // A categorical y axis (Assessor, Country, Realm, ...): one row per value
  // of a many-valued field, each species dotted in every row it has. Its
  // facet: a species' row keys, a key's label, and the page filter a row's
  // click sets. Boxes name their rows (TriageRect.rows), so the rows can
  // follow the page's filters and be paged through (triageRowData, below).
  // The triage's default axis: GBIF records on home and the Country view
  // (across every group), people in a taxon: Assessors, or for a bird
  // Facilitators (every bird assessment credits BirdLife International as its
  // assessor). A choice (tyg) holds over either.
  const triageDefaultGroup: TriageGroup | "gbif" = onHome || onCountryView ? "gbif" : birdsOnly ? "facilitators" : "assessors";
  const triageGroupSel = triageGroup ?? triageDefaultGroup;
  const triageGroupEff: TriageGroup | null = triageGroupSel === "gbif" ? null : triageGroupSel;
  const triageGroupOn: TriageGroup | null = !isNewAssessments && triageGroupEff ? triageGroupEff : null;
  const triageFacet = useMemo(() => {
    if (!triageGroupOn) return null;
    const people = (get: (s: Species) => string[], selected: Set<string>, set: typeof setSelectedAssessors, test: (name: string) => boolean) => ({
      get, label: (k: string) => k, selected, set,
      // As the people filters match (creditMatcher): a full name exactly, else a substring.
      picked: (k: string) => selected.size > 0 && test(k),
    });
    const places = (get: (s: Species) => string[], label: (k: string) => string) => ({
      get, label, selected: selectedCountries, set: setSelectedCountries, picked: (k: string) => selectedCountries.has(k),
    });
    const f = {
      assessors: () => people(getSpeciesAssessors, selectedAssessors, setSelectedAssessors, assessorTest),
      reviewers: () => people(getSpeciesReviewers, selectedReviewers, setSelectedReviewers, reviewerTest),
      facilitators: () => people(getSpeciesFacilitators, selectedFacilitators, setSelectedFacilitators, facilitatorTest),
      institutions: () => people(getSpeciesInstitutions, selectedInstitutions, setSelectedInstitutions, institutionTest),
      countries: () => places((s) => s.countries, (k) => ALPHA2_TO_NAME[k] || k),
      ocean: () => places((s) => s.fao_areas ?? [], (k) => faoAreaLabel(k) ?? k),
      realm: () => ({
        get: (s: Species) => s.systems ?? [], label: (k: string) => k, selected: selectedSystems,
        set: setSelectedSystems, picked: (k: string) => selectedSystems.has(k),
      }),
    }[triageGroupOn]();
    // Keys worked out once per species: the box test, the rows and the points all ask.
    const cache = new WeakMap<Species, string[]>();
    const keys = (s: Species) => {
      let k = cache.get(s);
      if (!k) { k = f.get(s); cache.set(s, k); }
      return k;
    };
    // The page filter its rows set, skipped when the rows are built (as the
    // triage skips its other axes' filters), so a box over some rows leaves
    // the rows where they were rather than reordering them around the pick.
    const axis: FilterAxis = { assessors: "assessors", reviewers: "reviewers", facilitators: "facilitators", institutions: "institutions",
      countries: "countries", ocean: "countries", realm: "systems" }[triageGroupOn] as FilterAxis;
    return { ...f, keys, group: triageGroupOn, axis };
  }, [triageGroupOn, getSpeciesAssessors, getSpeciesReviewers, getSpeciesFacilitators, getSpeciesInstitutions,
    selectedAssessors, selectedReviewers, selectedFacilitators, selectedInstitutions, selectedCountries, selectedSystems,
    assessorTest, reviewerTest, facilitatorTest, institutionTest,
    setSelectedAssessors, setSelectedReviewers, setSelectedFacilitators, setSelectedInstitutions, setSelectedCountries, setSelectedSystems]);
  // The default people axis is left out of the URL; GBIF records is kept (tyg=gbif).
  const changeTriageGroup = useCallback((g: TriageGroup | "gbif") => setTriageAxis({ group: g === triageDefaultGroup ? undefined : g }), [setTriageAxis, triageDefaultGroup]);
  const triageScale: YScale = triageFacet ? "rows" : !isNewAssessments && gbifKeyParts(priorityKey).metric === "pctNew" ? "pct" : "log";
  const triageAsOfYear = (dataAsOf ?? new Date()).getFullYear();
  // The selection's test. On the reassessment triage a selection is only the
  // dots ⌘-clicked in or out (its boxes become filters as they're drawn), so
  // boxes in a link (tbox, the first-assessment triage's) count for nothing there.
  // A reassessment selection with no dots in it (only a link's boxes) is none.
  const triageSelectionEff = isNewAssessments ? triageSelection
    : triageSelection && (triageSelection.add.length || triageSelection.del.length) ? triageSelection : null;
  const triageT = useMemo(() => {
    if (!triageSelectionEff) return null;
    return triageTest(isNewAssessments ? triageSelectionEff : { ...triageSelectionEff, rects: [] });
  }, [triageSelectionEff, isNewAssessments]);
  const matchesPriorityBox = useCallback((s: Species): boolean => {
    if (!triageT) return true;
    if (triageFacet) {
      // A categorical axis: one of the species' rows named by a box, its years in range.
      return inTriageRowSelection(triageT, s.species_key, assessedYearsAgo(s) ?? NaN, triageFacet.keys(s));
    }
    let place: { years: number; value: number } | null;
    if (isNewAssessments) {
      place = s.category === "NE" && s.described_year != null
        ? { years: Math.max(0, triageAsOfYear - s.described_year), value: gbifRecordCount(s, neTriageMode) ?? 0 } : null;
    } else place = priorityOf(s, priorityKey);
    return inTriageSelection(triageT, s.species_key, place?.years ?? NaN, place?.value ?? NaN, triageScale);
  }, [triageT, isNewAssessments, triageAsOfYear, neTriageMode, priorityKey, triageScale, triageFacet]);

  const taxaFilteredSpecies = useMemo(() => {
    if (!singleSpeciesPreview) return taxaFilteredSpeciesNoPreview;
    if (taxaFilteredSpeciesNoPreview.some(s => s.species_key === singleSpeciesPreview.species_key)) {
      return taxaFilteredSpeciesNoPreview;
    }
    return [inGbifMode(singleSpeciesPreview, gbifRecordMode), ...taxaFilteredSpeciesNoPreview];
  }, [taxaFilteredSpeciesNoPreview, singleSpeciesPreview, gbifRecordMode]);

  const [mounted, setMounted] = useState(false);


  // Pinned species as ordered array (persisted to localStorage)
  const [pinnedSpecies, setPinnedSpecies] = useState<string[]>([]);
  const pinnedSet = useMemo(() => new Set(pinnedSpecies), [pinnedSpecies]); // For O(1) lookup

  // Drag state for reordering pinned species
  const [draggedSpecies, setDraggedSpecies] = useState<string | null>(null);
  const [dragOverSpecies, setDragOverSpecies] = useState<string | null>(null);

  const pinnedStorageKey = isNewAssessments ? "new-assessments-pinned-species" : "redlist-pinned-species";

  useEffect(() => {
    setMounted(true);
  }, []);

  // Load pinned species from localStorage (re-load when viewMode changes)
  useEffect(() => {
    try {
      const stored = localStorage.getItem(pinnedStorageKey);
      // Pins were stored as numbers before the key was namespaced; migrate in place so
      // existing pins survive (assessed ones exactly — see migratePinnedSpecies).
      setPinnedSpecies(migratePinnedSpecies(stored ? JSON.parse(stored) : []));
    } catch {
      setPinnedSpecies([]);
    }
  }, [pinnedStorageKey]);

  // Save pinned species to localStorage
  const savePinnedSpecies = (newPinned: string[]) => {
    setPinnedSpecies(newPinned);
    try {
      localStorage.setItem(pinnedStorageKey, JSON.stringify(newPinned));
    } catch {
      // Ignore localStorage errors
    }
  };

  // Toggle pin status
  const togglePinned = (speciesKey: string) => {
    if (pinnedSet.has(speciesKey)) {
      savePinnedSpecies(pinnedSpecies.filter(k => k !== speciesKey));
    } else {
      savePinnedSpecies([...pinnedSpecies, speciesKey]);
    }
  };

  // Drag handlers for reordering
  const handleDragStart = (e: React.DragEvent, speciesKey: string) => {
    if (!pinnedSet.has(speciesKey)) return;
    setDraggedSpecies(speciesKey);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent, speciesKey: string) => {
    e.preventDefault();
    if (!draggedSpecies || !pinnedSet.has(speciesKey)) return;
    setDragOverSpecies(speciesKey);
  };

  const handleDragLeave = () => {
    setDragOverSpecies(null);
  };

  const handleDrop = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    if (!draggedSpecies || draggedSpecies === targetId) {
      setDraggedSpecies(null);
      setDragOverSpecies(null);
      return;
    }

    const draggedIdx = pinnedSpecies.indexOf(draggedSpecies);
    const targetIdx = pinnedSpecies.indexOf(targetId);

    if (draggedIdx === -1 || targetIdx === -1) {
      setDraggedSpecies(null);
      setDragOverSpecies(null);
      return;
    }

    // Reorder the array
    const newPinned = [...pinnedSpecies];
    newPinned.splice(draggedIdx, 1);
    newPinned.splice(targetIdx, 0, draggedSpecies);
    savePinnedSpecies(newPinned);

    setDraggedSpecies(null);
    setDragOverSpecies(null);
  };

  const handleDragEnd = () => {
    setDraggedSpecies(null);
    setDragOverSpecies(null);
  };

  // ── Cross-filter chart data (client-computed) ────────────────────────

  const matchesSearch = useCallback((s: Species) => {
    if (!searchFilter) return true;
    return s.scientific_name.toLowerCase().includes(searchFilter) ||
      !!s.common_name?.toLowerCase().includes(searchFilter);
  }, [searchFilter]);

  // Category chart: apply all filters EXCEPT category
  const categoryDataWithPercent = useMemo(() => {
    const counts: Record<string, number> = {};
    taxaFilteredSpecies.forEach(s => {
      if (s.category === "NE") return;
      if (!matchesSearch(s)) return;
      if (selectedCountries.size > 0 && !inPlaces(s, selectedCountries)) return;
      if (selectedYearRanges.size > 0 && !matchesYearRangeFilter(s.assessment_date, selectedYearRanges)) return;
      if (selectedAssessmentYears.size > 0 && !matchesAssessmentYearFilter(s.assessment_date, selectedAssessmentYears)) return;
      if (!matchesGbifFilters(s)) return;
      if (selectedAssessmentCounts.size > 0 && !matchesAssessmentCountFilter(s.assessment_count, selectedAssessmentCounts)) return;
      if (selectedSystems.size > 0 && !s.systems?.some(sys => selectedSystems.has(sys))) return;
      if (selectedPopulationTrends.size > 0 && (!s.population_trend || !selectedPopulationTrends.has(s.population_trend))) return;
      if (selectedMovementPatterns.size > 0 && (!s.movement_pattern || !selectedMovementPatterns.has(s.movement_pattern))) return;
      if (!matchesThreatFilter(s)) return;
      if (selectedCriteria.size > 0 && !parseCriteriaCodes(s.criteria).some(code => Array.from(selectedCriteria).some(sel => code === sel || code.startsWith(sel)))) return;
      if (endemicsOnly && s.countries.length !== 1) return;
      if (selectedGrowthForms.size > 0 && !s.growth_forms?.some(gf => selectedGrowthForms.has(gf))) return;
      if (!matchesAssessorsFilter(s)) return;
      if (!matchesHabitatFilter(s)) return;
      if (!matchesReviewersFilter(s)) return;
      if (!matchesFacilitatorsFilter(s)) return;
      if (!matchesContributorsFilter(s)) return;
      if (!matchesInstitutionsFilter(s)) return;
      if (!matchesColFilter(s)) return;
      if (!matchesPriorityBox(s)) return;
      counts[s.category] = (counts[s.category] || 0) + 1;
    });
    // RE and NA exist only in regional assessments (lib/region-scope.ts): shown when present.
    const DISPLAY_ORDER = ["EX", "EW", "RE", "CR", "EN", "VU", "NT", "LC", "DD", "NA"]
      .filter((code) => (code !== "RE" && code !== "NA") || counts[code]);
    const total = DISPLAY_ORDER.reduce((sum, code) => sum + (counts[code] || 0), 0);
    return DISPLAY_ORDER.map(code => ({
      code,
      name: code,
      count: counts[code] || 0,
      color: CATEGORY_COLORS[code] || "#999",
      percent: total > 0 ? Math.round(((counts[code] || 0) / total) * 100) : 0,
      label: `${(counts[code] || 0).toLocaleString()} (${total > 0 ? Math.round(((counts[code] || 0) / total) * 100) : 0}%)`,
    }));
  }, [taxaFilteredSpecies, selectedCountries, selectedYearRanges, selectedSystems, selectedPopulationTrends, selectedMovementPatterns, matchesThreatFilter, selectedCriteria, matchesHabitatFilter, endemicsOnly, selectedGrowthForms, matchesSearch, matchesAssessorsFilter, matchesReviewersFilter, matchesFacilitatorsFilter, matchesContributorsFilter, matchesInstitutionsFilter, matchesColFilter, matchesPriorityBox, matchesGbifFilters, selectedAssessmentCounts, matchesAssessmentCountFilter, matchesYearRangeFilter, selectedAssessmentYears, matchesAssessmentYearFilter]);

  // Year chart: apply all filters EXCEPT year range AND outdated (see
  // taxaFilteredSpeciesBase above) — buckets align exactly with the
  // ── One filter predicate for every cross-filter chart ────────────────
  //
  // Each chart shows what WOULD match if you clicked a bar, so each applies
  // every filter except the axis it is itself the control for — Threats applies
  // everything but the threat selection, and so on. That used to be twelve
  // hand-maintained copies of the same clause list, which drifted: the
  // taxonomic-revision filter was added to all twelve and still missed the
  // credits chart (a thirteenth copy in matchesNonCreditFilters), which then
  // reported unfiltered counts until it was spotted.
  //
  // Now the clause list lives once and each caller passes the axes it skips, so
  // "what does this chart deliberately ignore?" is a visible argument rather
  // than an absence you have to notice. The skip sets below are exactly what the
  // old inline chains did, quirks included — see SKIP_THREATS et al.
  const matchesFilters = useCallback((s: Species, skip: ReadonlySet<FilterAxis>): boolean => {
    if (!skip.has("search") && !matchesSearch(s)) return false;
    if (!skip.has("categories") && selectedCategories.size > 0 && !selectedCategories.has(s.category)) return false;
    if (!skip.has("countries") && selectedCountries.size > 0 && !inPlaces(s, selectedCountries)) return false;
    // Year filters are gated on NE throughout: an unassessed species has no
    // assessment date to compare against.
    if (!skip.has("years") && s.category !== "NE" && selectedYearRanges.size > 0 && !matchesYearRangeFilter(s.assessment_date, selectedYearRanges)) return false;
    if (!skip.has("assessmentYears") && s.category !== "NE" && selectedAssessmentYears.size > 0 && !matchesAssessmentYearFilter(s.assessment_date, selectedAssessmentYears)) return false;
    if (!matchesGbifFilters(s, skip.has("obs") ? gbifChartKey : skip.has("triageGbif") ? priorityKey : undefined)) return false;
    if (!skip.has("assessmentCounts") && selectedAssessmentCounts.size > 0 && !matchesAssessmentCountFilter(s.assessment_count, selectedAssessmentCounts)) return false;
    if (!skip.has("systems") && selectedSystems.size > 0 && !s.systems?.some(sys => selectedSystems.has(sys))) return false;
    if (!skip.has("trends") && selectedPopulationTrends.size > 0 && (!s.population_trend || !selectedPopulationTrends.has(s.population_trend))) return false;
    if (!skip.has("movement") && selectedMovementPatterns.size > 0 && (!s.movement_pattern || !selectedMovementPatterns.has(s.movement_pattern))) return false;
    if (!skip.has("threats") && !matchesThreatFilter(s)) return false;
    if (!skip.has("criteria") && selectedCriteria.size > 0 && !parseCriteriaCodes(s.criteria).some(code => Array.from(selectedCriteria).some(sel => code === sel || code.startsWith(sel)))) return false;
    if (!skip.has("endemics") && endemicsOnly && s.countries.length !== 1) return false;
    if (!skip.has("growthForms") && selectedGrowthForms.size > 0 && !s.growth_forms?.some(gf => selectedGrowthForms.has(gf))) return false;
    if (!skip.has("assessors") && !matchesAssessorsFilter(s)) return false;
    if (!skip.has("habitat") && !matchesHabitatFilter(s)) return false;
    if (!skip.has("reviewers") && !matchesReviewersFilter(s)) return false;
    if (!skip.has("facilitators") && !matchesFacilitatorsFilter(s)) return false;
    if (!skip.has("contributors") && !matchesContributorsFilter(s)) return false;
    if (!skip.has("institutions") && !matchesInstitutionsFilter(s)) return false;
    if (!skip.has("revision") && !matchesColFilter(s)) return false;
    if (!skip.has("priority") && !matchesPriorityBox(s)) return false;
    return true;
  }, [matchesSearch, selectedCategories, selectedCountries, selectedYearRanges, matchesYearRangeFilter,
      selectedAssessmentYears, matchesAssessmentYearFilter, gbifChartKey, priorityKey, matchesGbifFilters,
      selectedAssessmentCounts, matchesAssessmentCountFilter, selectedSystems, selectedPopulationTrends,
      selectedMovementPatterns, matchesThreatFilter, selectedCriteria, endemicsOnly, selectedGrowthForms,
      matchesAssessorsFilter, matchesHabitatFilter, matchesReviewersFilter, matchesFacilitatorsFilter,
      matchesContributorsFilter, matchesInstitutionsFilter, matchesColFilter, matchesPriorityBox]);

  // isOutdated() threshold (>10 years) so the Outdated toggle mutes rather than
  // zeroes out the buckets that don't match.
  const assessmentYearData = useMemo(() => {
    const now = new Date();
    const ranges = [
      { range: "<1 year", shortRange: "<1y", count: 0, minYear: 0 },
      { range: "1-5 years", shortRange: "1-5y", count: 0, minYear: 1 },
      { range: "5-10 years", shortRange: "5-10y", count: 0, minYear: 5 },
      { range: "10-20 years", shortRange: "10-20y", count: 0, minYear: 10 },
      { range: "20+ years", shortRange: ">20y", count: 0, minYear: 20 },
    ];
    taxaFilteredSpeciesBase.forEach(s => {
      if (!matchesFilters(s, SKIP_YEARS)) return;
      if (!s.assessment_date || s.category === "NE") return;
      const years = yearsSince(s.assessment_date, now);
      if (years < 1) ranges[0].count++;
      else if (years < 5) ranges[1].count++;
      else if (years < 10) ranges[2].count++;
      else if (years < 20) ranges[3].count++;
      else ranges[4].count++;
    });
    const total = ranges.reduce((sum, r) => sum + r.count, 0);
    return ranges.map(r => ({
      ...r,
      label: `${r.count.toLocaleString()} (${total > 0 ? Math.round((r.count / total) * 100) : 0}%)`,
    }));
  }, [taxaFilteredSpeciesBase, matchesFilters]);

  // Assessments-by-year chart: apply all filters EXCEPT the year-based ones
  // (selectedYearRanges, selectedAssessmentYears) AND outdated. The Range bucket
  // chart and the Year chart share a single cross-filter facet ("when was this
  // species assessed"), so we exclude selectedYearRanges/selectedAssessmentYears
  // here — the by-year chart should always show the full timeline so users can
  // switch/expand their year selection regardless of what they picked in the
  // range view, and vice-versa — and we exclude outdated for the same reason
  // isOutdated is excluded from assessmentYearData above.
  const assessmentYearsByYearData = useMemo(() => {
    const counts: Record<string, number> = {};
    taxaFilteredSpeciesBase.forEach(s => {
      if (!matchesFilters(s, SKIP_YEARS)) return;
      if (!s.assessment_date || s.category === "NE") return;
      // The date's own year, as the filter reads it (inAssessmentSelection):
      // local time would put a 1 January date in the year before, west of UTC.
      const year = s.assessment_date.slice(0, 4);
      counts[year] = (counts[year] || 0) + 1;
    });
    const total = Object.values(counts).reduce((sum, c) => sum + c, 0);
    // Sort years ascending so the horizontal chart reads chronologically (oldest → newest)
    return Object.entries(counts)
      .sort(([a], [b]) => Number(a) - Number(b))
      .map(([year, count]) => ({
        code: year,
        count,
        label: `${count.toLocaleString()} (${total > 0 ? Math.round((count / total) * 100) : 0}%)`,
      }));
  }, [taxaFilteredSpeciesBase, matchesFilters]);

  const yearsTotalPages = Math.max(1, Math.ceil(assessmentYearsByYearData.length / YEARS_PAGE_SIZE));
  const paginatedAssessmentYearsData = useMemo(
    () => assessmentYearsByYearData.slice(yearsPage * YEARS_PAGE_SIZE, (yearsPage + 1) * YEARS_PAGE_SIZE),
    [assessmentYearsByYearData, yearsPage]
  );
  // Global max across all years so the Y-axis scale stays fixed as users page
  const yearsGlobalMax = useMemo(
    () => assessmentYearsByYearData.reduce((m, d) => Math.max(m, d.count), 0),
    [assessmentYearsByYearData]
  );

  // Jump to the most recent page when Year view is first entered — either on
  // the initial mount (when the URL already selects a specific year) or on the
  // Range → Year toggle. A ref initialized to `null` detects "never been in
  // year view before". Unrelated cross-filter changes that reshape
  // yearsTotalPages don't teleport the user, because this effect only fires
  // its body on the transition, not on every dataset update.
  const prevYearsChartModeRef = useRef<"range" | "year" | null>(null);
  useEffect(() => {
    if (yearsChartMode === "year" && prevYearsChartModeRef.current !== "year") {
      setYearsPage(Math.max(0, yearsTotalPages - 1));
    }
    prevYearsChartModeRef.current = yearsChartMode;
  }, [yearsChartMode, yearsTotalPages]);
  // Clamp yearsPage into the valid range when the dataset shrinks beneath it,
  // but preserve the user's current page otherwise so cross-filter tweaks
  // don't bounce them away from the years they were browsing.
  useEffect(() => {
    if (yearsPage > yearsTotalPages - 1) {
      setYearsPage(Math.max(0, yearsTotalPages - 1));
    }
  }, [yearsPage, yearsTotalPages]);

  // GBIF observations chart: apply all filters EXCEPT obs range
  const gbifObsData = useMemo(() => {
    const { metric } = gbifKeyParts(gbifChartKey);
    const ranges = gbifBucketsFor(metric).map((r) => ({ range: r, shortRange: r, count: 0 }));
    const byBucket: Record<string, number> = Object.fromEntries(ranges.map((r, i) => [r.range, i]));
    taxaFilteredSpecies.forEach(s => {
      if (!matchesFilters(s, SKIP_OBS)) return;
      // A species with no value for this metric (New for one with no window,
      // % New for one with no records) has no bar.
      const b = gbifBucket(gbifMetricValue(s, gbifChartKey), metric);
      if (b != null) ranges[byBucket[b]].count++;
    });
    const total = ranges.reduce((sum, r) => sum + r.count, 0);
    return ranges.map(r => ({
      ...r,
      label: `${r.count.toLocaleString()} (${total > 0 ? Math.round((r.count / total) * 100) : 0}%)`,
    }));
  }, [taxaFilteredSpecies, matchesFilters, gbifChartKey]);

  // A categorical axis' rows: every value among the plotted species (every
  // assessed species passing every filter but its own box), most species
  // first (realms in their usual order), with the species that have any.
  // Paged: the page resets when the axis or its rows' leader changes.
  const triageRowsSkip = useMemo(
    () => (triageFacet ? skipSet("priority", "assessmentYears", triageFacet.axis) : SKIP_TRIAGE_ROWS),
    [triageFacet]);
  const triageRowData = useMemo(() => {
    if (isNewAssessments || !triageFacet) return null;
    const source = summaryTriage ? (summarySpecies ?? []) : taxaFilteredSpecies;
    const counts = new Map<string, number>();
    const eligible: { s: Species; years: number; keys: string[] }[] = [];
    for (const s of source) {
      const years = assessedYearsAgo(s);
      if (years == null || (!summaryTriage && !matchesFilters(s, triageRowsSkip))) continue;
      const keys = triageFacet.keys(s);
      if (!keys.length) continue;
      eligible.push({ s, years, keys });
      for (const k of keys) counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    const fixed = triageFacet.group === "realm" ? REALM_ORDER : null;
    const rank = (k: string) => { const i = fixed?.indexOf(k) ?? -1; return i < 0 ? Infinity : i; };
    const rows: TriageRow[] = [...counts]
      .map(([key, count]) => ({ key, label: triageFacet.label(key), count }))
      .sort((a, b) => rank(a.key) - rank(b.key) || b.count - a.count || a.label.localeCompare(b.label));
    return { rows, eligible };
  }, [isNewAssessments, triageFacet, summaryTriage, summarySpecies, taxaFilteredSpecies, matchesFilters, triageRowsSkip]);
  // Zoom: the axes narrowed to a box (its button, triageZoomIn), for room to
  // tell dense dots apart and draw a finer box; on a categorical axis, to the
  // rows picked too (zoom.rows). A view, not in the URL; it resets when the
  // axes or the taxon change.
  const triageZoomCtx = `${isNewAssessments}|${triageGroupOn}|${priorityKey}|${neTriageMode}|${[...selectedTaxa].join()}|${[...selectedSubgroups].join()}`;
  const [triageZoomState, setTriageZoomState] = useState<{ ctx: string; zoom: TriageZoom & { rows?: string[] } } | null>(null);
  const triageZoom = triageZoomState?.ctx === triageZoomCtx ? triageZoomState.zoom : null;
  // A search narrows the rows to those whose name holds it (as the Assessors
  // chart's search does), then they're paged. Cleared on switching axis.
  const [triageRowSearchState, setTriageRowSearchState] = useState<{ group: TriageGroup | null; q: string }>({ group: null, q: "" });
  const triageRowSearch = triageRowSearchState.group === triageGroupOn ? triageRowSearchState.q : "";
  const setTriageRowSearch = (q: string) => setTriageRowSearchState({ group: triageGroupOn, q });
  const triageRowsShown = useMemo(() => {
    if (!triageRowData) return null;
    const q = triageRowSearch.trim().toLowerCase();
    const zoomRows = triageZoom?.rows ? new Set(triageZoom.rows) : null;
    return triageRowData.rows.filter((r) => (!zoomRows || zoomRows.has(r.key)) && (!q || r.label.toLowerCase().includes(q)));
  }, [triageRowData, triageRowSearch, triageZoom]);
  const triageRowsPerPage = TRIAGE_ROWS_PER_PAGE;
  const triageRowCtx = triageRowsShown ? `${triageFacet?.group}|${triageRowsShown[0]?.key ?? ""}|${triageRowsPerPage}|${triageRowSearch}` : "";
  const [triageRowPageState, setTriageRowPageState] = useState<{ ctx: string; page: number }>({ ctx: "", page: 0 });
  const triageRowPageCount = triageRowsShown ? Math.max(1, Math.ceil(triageRowsShown.length / triageRowsPerPage)) : 1;
  const triageRowPage = triageRowPageState.ctx === triageRowCtx ? Math.min(triageRowPageState.page, triageRowPageCount - 1) : 0;
  const setTriageRowPage = (page: number) => setTriageRowPageState({ ctx: triageRowCtx, page });
  const triagePageRows = useMemo(
    () => triageRowsShown?.slice(triageRowPage * triageRowsPerPage, (triageRowPage + 1) * triageRowsPerPage) ?? null,
    [triageRowsShown, triageRowPage, triageRowsPerPage]);
  /** Row slots up the axis: a page's worth (so rows keep their height on the last page), or fewer if there are fewer rows. */
  const triageRowSlots = triageRowsShown ? Math.max(1, Math.min(triageRowsPerPage, triageRowsShown.length)) : 0;


  // Triage scatter: every assessed species passing every filter but its own box.
  // On home and the Country view, straight from the cached list (see summarySpecies).
  const priorityPoints = useMemo((): PriorityPoint[] => {
    if (isNewAssessments) return [];
    const out: PriorityPoint[] = [];
    const { mode } = gbifKeyParts(priorityKey);
    const source = summaryTriage ? (summarySpecies ?? []) : taxaFilteredSpecies;
    if (triageRowData && triagePageRows) {
      // A categorical axis: a dot per species in each of its rows on this
      // page. Its height within the row: its rank by total GBIF records in
      // that row, fewest at the bottom, spread evenly to fill the row (each
      // row its own scale), so a batch assessed together doesn't bunch up.
      const index = new Map(triagePageRows.map((r, i) => [r.key, i]));
      const byRow = new Map<string, PriorityPoint[]>();
      for (const { s, years, keys } of triageRowData.eligible) {
        for (const k of keys) {
          const i = index.get(k);
          if (i === undefined) continue;
          const p: PriorityPoint = {
            key: s.species_key, name: s.scientific_name, commonName: s.common_name, category: s.category,
            taxon: s.taxon_id, total: gbifRecordCount(s, mode), newRecords: gbifRecordsSinceAssessment(s, mode),
            assessmentDate: s.assessment_date!, years, value: rowY(i, triageRowSlots), row: k,
          };
          out.push(p);
          const list = byRow.get(k);
          if (list) list.push(p); else byRow.set(k, [p]);
        }
      }
      for (const list of byRow.values()) {
        list.sort((a, b) => (a.total ?? 0) - (b.total ?? 0) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
        list.forEach((p, r) => { p.within = (r + 0.5) / list.length; });
      }
      return out;
    }
    for (const s of source) {
      const p = priorityOf(s, priorityKey);
      if (!p || (!summaryTriage && !matchesFilters(s, SKIP_TRIAGE))) continue;
      out.push({
        key: s.species_key, name: s.scientific_name, commonName: s.common_name, category: s.category,
        taxon: s.taxon_id, total: gbifRecordCount(s, mode), newRecords: gbifRecordsSinceAssessment(s, mode),
        assessmentDate: s.assessment_date!, ...p,
      });
    }
    return out;
  }, [taxaFilteredSpecies, matchesFilters, isNewAssessments, priorityKey, summaryTriage, summarySpecies, triageRowData, triagePageRows, triageRowSlots]);
  const triageLegend = useMemo(() => {
    const plotted = new Set(priorityPoints.map((p) => p.category));
    return TRIAGE_LEGEND.filter((c) => !REGIONAL_ONLY_CATEGORIES.has(c) || plotted.has(c));
  }, [priorityPoints]);
  // The axes' extents from the whole taxon, filters ignored, so applying or
  // changing a filter never rescales the chart and selections stay comparable.
  // The x axis widened past its trim to the oldest ("+N older"), per view and taxon.
  const triageAllYearsCtx = `${isNewAssessments}|${[...selectedTaxa].join()}|${[...selectedSubgroups].join()}`;
  const [triageAllYearsState, setTriageAllYearsState] = useState<string | null>(null);
  const triageAllYears = triageAllYearsState === triageAllYearsCtx;
  // The x axis ends at the oldest assessment, or before a long thin tail (triageXExtent).
  const priorityExtent = useMemo(() => {
    let maxValue = 0;
    const ages: number[] = [];
    // All Species' on the Country view too, as a country is a filter.
    for (const s of summaryTriage ? (homeAllSpecies ?? []) : taxaFilteredSpeciesBase) {
      const years = assessedYearsAgo(s);
      if (years == null) continue;
      ages.push(years);
      if (triageFacet) continue;
      const p = priorityOf(s, priorityKey);
      if (p && p.value > maxValue) maxValue = p.value;
    }
    const x = triageXExtent(ages);
    // A categorical axis: one unit per row slot. Widened ("+N older"): to the oldest.
    return { maxYears: triageAllYears ? x.full : x.axis, fullMaxYears: x.full, trimmed: x.axis < x.full, maxValue: triageFacet ? triageRowSlots : maxValue };
  }, [taxaFilteredSpeciesBase, priorityKey, summaryTriage, homeAllSpecies, triageFacet, triageRowSlots, triageAllYears]);
  // First-assessment triage (Awaiting 1st Assessment): every not-evaluated
  // species with a year described, passing every filter but its own box (the
  // Year Described selection included), years since described across and its
  // total GBIF records up. Those with no year described can't be placed, and
  // are counted so the chart can say so.
  const { nePoints, neNoYear } = useMemo(() => {
    const out: PriorityPoint[] = [];
    let noYear = 0;
    if (!isNewAssessments) return { nePoints: out, neNoYear: 0 };
    for (const s of taxaFilteredSpecies) {
      if (s.category !== "NE" || !matchesFilters(s, SKIP_PRIORITY) || !matchesDescribedYearFilter(s.described_year)) continue;
      if (s.described_year == null) { noYear++; continue; }
      const total = gbifRecordCount(s, neTriageMode) ?? 0;
      out.push({
        key: s.species_key, name: s.scientific_name, commonName: s.common_name, category: "NE",
        years: Math.max(0, triageAsOfYear - s.described_year), value: total,
        total, newRecords: null, describedYear: s.described_year,
      });
    }
    return { nePoints: out, neNoYear: noYear };
  }, [taxaFilteredSpecies, matchesFilters, matchesDescribedYearFilter, isNewAssessments, neTriageMode, triageAsOfYear]);
  // Its axes' extents from the whole taxon, filters ignored, as for priorityExtent.
  const neExtent = useMemo(() => {
    let maxValue = 0;
    const ages: number[] = [];
    for (const s of taxaFilteredSpeciesBase) {
      if (s.category !== "NE" || s.described_year == null) continue;
      ages.push(Math.max(0, triageAsOfYear - s.described_year));
      maxValue = Math.max(maxValue, gbifRecordCount(s, neTriageMode) ?? 0);
    }
    const x = triageXExtent(ages);
    return { maxYears: triageAllYears ? x.full : x.axis, fullMaxYears: x.full, trimmed: x.axis < x.full, maxValue };
  }, [taxaFilteredSpeciesBase, neTriageMode, triageAsOfYear, triageAllYears]);
  // The current view's triage points, for the selection's count.
  const triagePoints = isNewAssessments ? nePoints : priorityPoints;
  // Distinct species, over every page: on a categorical axis a species has a
  // dot in each of its rows, and a box's rows may be on other pages.
  const triageSpeciesCount = triageRowData ? triageRowData.eligible.length : triagePoints.length;
  // The reassessment triage's box is its filters: the Assessment Year filter
  // across, and on the GBIF y axis the GBIF selection it plots up (the dots
  // skip both, SKIP_TRIAGE, so it can show what they leave out, dimmed). Drawn
  // as the cross of their values' spans; either alone spans the other axis.
  const triageGbifSel = !isNewAssessments && !triageFacet ? gbifRanges[priorityKey] : null;
  const triageRangesActive = !isNewAssessments && (selectedAssessmentYears.size > 0 || (triageGbifSel?.size ?? 0) > 0
    || (triageFacet?.selected.size ?? 0) > 0);
  const triageRangeRects = useMemo((): TriageRect[] => {
    if (!triageRangesActive) return [];
    const xs = selectedAssessmentYears.size
      ? [...selectedAssessmentYears].map((v) => assessmentValueYearsAgo(v)).filter((x): x is { x0: number; x1: number } => x != null)
      : [{ x0: -1, x1: 1e6 }];
    const metric = gbifKeyParts(priorityKey).metric;
    let ys: { y0: number; y1: number }[];
    if (triageFacet && triagePageRows && triageFacet.selected.size > 0) {
      // A categorical axis filtered to some rows: the box spans just those
      // on this page, a band per run of them (none if they're on other pages).
      ys = [];
      let start = -1;
      triagePageRows.forEach((row, i) => {
        const on = triageFacet.picked(row.key);
        if (on && start < 0) start = i;
        if (start >= 0 && (!on || i === triagePageRows.length - 1)) {
          const end = on ? i : i - 1;
          ys.push({ y0: rowY(end, triageRowSlots) - 0.5, y1: rowY(start, triageRowSlots) + 0.5 });
          start = -1;
        }
      });
    } else if (triageGbifSel?.size) {
      // A one-value span (the 0 band) is padded to the dots' jitter, so the box shows.
      const pad = triageScale === "pct" ? 1.5 : 0.12;
      ys = [...triageGbifSel].map((v) => gbifSelectionInterval(v, metric)).filter((i): i is { lo: number; hi: number } => i != null)
        .map((i) => ({ y0: toPlotY(i.lo, triageScale), y1: toPlotY(Math.min(i.hi, 1e12), triageScale) }))
        .map((y) => (y.y1 - y.y0 < pad ? { y0: y.y0 - pad, y1: y.y1 + pad } : y));
    } else ys = [{ y0: -1e6, y1: 1e6 }];
    return xs.flatMap((x) => ys.map((y) => ({ ...x, ...y })));
  }, [triageRangesActive, selectedAssessmentYears, triageGbifSel, priorityKey, triageScale, triageFacet, triagePageRows, triageRowSlots]);
  /** The selection with its plotted species, for the scatter to draw. */
  const priorityBox = useMemo((): PriorityBox | null => {
    if (isNewAssessments) {
      if (!triageSelection || !triageT) return null;
      const keys = new Set<string>();
      for (const p of triagePoints) if (inTriageSelection(triageT, p.key, p.years, p.value, triageScale)) keys.add(p.key);
      return { ...triageSelection, keys };
    }
    if (!triageRangesActive && !triageSelectionEff) return null;
    const metric = gbifKeyParts(priorityKey).metric;
    const inRanges = (date: string | null, value: number | null) =>
      matchesAssessmentYearFilter(date) && (!triageGbifSel?.size || inGbifSelection(value, metric, triageGbifSel));
    const keys = new Set<string>();
    if (triageRowData) {
      for (const { s, years, keys: rowKeys } of triageRowData.eligible) {
        // The rows' own filter too: the rows skip it (triageRowsSkip), the box shows it.
        const inRows = !triageFacet || triageFacet.selected.size === 0 || rowKeys.some((k) => triageFacet.picked(k));
        if (inRows && inRanges(s.assessment_date, null) && (!triageT || inTriageRowSelection(triageT, s.species_key, years, rowKeys))) keys.add(s.species_key);
      }
    } else {
      for (const p of triagePoints) {
        // The raw value, as the page's filter reads it: a "new" metric has none
        // without a since-assessment window (priorityOf draws those at 0).
        const raw = metric === "total" || p.newRecords != null ? p.value : null;
        if (inRanges(p.assessmentDate ?? null, raw) && (!triageT || inTriageSelection(triageT, p.key, p.years, p.value, triageScale))) keys.add(p.key);
      }
    }
    return {
      rects: triageRangeRects,
      add: triageSelection?.add ?? [], del: triageSelection?.del ?? [], keys,
    };
  }, [isNewAssessments, triageSelection, triageT, triagePoints, triageScale, triageRowData, triageRangesActive, triageRangeRects,
    triageGbifSel, priorityKey, matchesAssessmentYearFilter, triageFacet, triageSelectionEff]);
  const priorityInBox = priorityBox?.keys.size ?? 0;
  /** This page's rows, with a selection's count in each ("34 / 201"). */
  const triagePageRowsCounted = useMemo(() => {
    if (!triagePageRows || !priorityBox || !triageRowData) return triagePageRows;
    const onPage = new Set(triagePageRows.map((r) => r.key));
    const counts = new Map<string, number>();
    for (const { s, keys } of triageRowData.eligible) {
      if (!priorityBox.keys.has(s.species_key)) continue;
      for (const k of keys) if (onPage.has(k)) counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    return triagePageRows.map((r) => ({ ...r, selected: counts.get(r.key) ?? 0 }));
  }, [triagePageRows, priorityBox, triageRowData]);
  const triageCanZoom = (priorityBox?.rects.length ?? 0) > 0;
  // Hovering anything a click would filter to previews it on the scatter:
  // only the matching dots are drawn. A summary table row (a taxon, or a
  // sub-group by node membership), a triage legend entry, a bar of any filter
  // chart, a chip or pill, a country on a map or its list. Each says what it
  // matches with the same rule its click filters by. A hover matching none of
  // the plotted species (another taxon's row, from inside a taxon; a bar of
  // an axis that already has another selection) changes nothing.
  const [triageHover, setTriageHover] = useState<{ id: string; match: (s: Species) => boolean } | null>(null);
  // Only while the panel is open: closed, a hover sets nothing (and costs no render).
  const triageHoverOn = triageInSidebar && !triageSidebarCollapsed;
  /** Preview `match` on the scatter, under an id naming what is hovered (the
   *  same id keeps the current preview); null clears it. */
  const previewOnTriage = useCallback((id: string | null, match?: (s: Species) => boolean) => {
    setTriageHover((prev) => (id == null || !match ? null : prev?.id === id ? prev : { id, match }));
  }, []);
  /** A chart's onBarHover: `matcher` turns a bar's key into what it matches. */
  const barHover = (axis: string, matcher: (key: string) => ((s: Species) => boolean) | null | undefined) =>
    triageHoverOn ? (key: string | null) => {
      const match = key == null ? null : matcher(key);
      previewOnTriage(match ? `${axis}:${key}` : null, match ?? undefined);
    } : undefined;
  /** A chip's or pill's onMouseEnter, and their row's onMouseLeave: the hover
   *  clears on leaving the row, so crossing a gap doesn't flash every dot back. */
  const hoverEnter = (id: string, match: (s: Species) => boolean) =>
    triageHoverOn ? () => previewOnTriage(id, match) : undefined;
  const hoverLeave = triageHoverOn ? () => previewOnTriage(null) : undefined;
  const hoverTaxon = useCallback((id: string | null) => {
    if (id == null) { previewOnTriage(null); return; }
    previewOnTriage(`taxon:${id}`, TAXA.some((t) => t.id === id) ? (s) => s.taxon_id === id : (s) => speciesMatchesNode(s, id));
  }, [previewOnTriage]);
  const hoverCountry = useCallback((code: string | null) => {
    previewOnTriage(code && `country:${code}`, (s) => placesOf(s).includes(code!));
  }, [previewOnTriage]);
  // One value of a filter, matched as selecting just it would (the filter
  // predicates above, given a one-value selection).
  const matchCriterion = (sel: string) => (s: Species) =>
    parseCriteriaCodes(s.criteria).some((code) => code === sel || code.startsWith(sel));
  const matchThreat = (sel: string) => (s: Species) =>
    (threatsScope !== "threatened" || THREATENED_SET.has(s.category))
    && (s.threat_codes?.some((tc) => tc === sel || tc.startsWith(sel + ".")) ?? false);
  const matchHabitat = (sel: string) => (s: Species) => matchesHabitatCriteria(s.habitat_codes, {
    selectedHabitat: new Set([sel]), breadth: habitatBreadth, importance: selectedHabitatImportance,
    seasons: selectedHabitatSeasons, suitability: selectedHabitatSuitability,
  });
  const creditNames: Record<string, (s: Species) => string[]> = {
    assessors: getSpeciesAssessors, reviewers: getSpeciesReviewers, facilitators: getSpeciesFacilitators,
    contributors: getSpeciesContributors, institutions: getSpeciesInstitutions,
  };
  // On home the sidebar is the summary table's height (its card, not the
  // caption line below it), measured as the table loads and resizes. On the
  // Country view it is level with the map's card, or with a picked country's
  // map and table (not the pills above them, nor the caption below).
  const summaryWrapRef = useRef<HTMLDivElement>(null);
  const [summaryBox, setSummaryBox] = useState<{ top: number; height: number } | null>(null);
  const countryPicked = selectedCountries.size > 0;
  useEffect(() => {
    const wrap = summaryWrapRef.current;
    if (!summaryTriage || !wrap) return;
    const ro = new ResizeObserver(() => measure());
    let observed: HTMLElement | null = null;
    function measure() {
      const el = wrap!.querySelector<HTMLElement>(onCountryView ? "[data-country-content]" : "[data-summary-table]");
      if (el && el !== observed) { if (observed) ro.unobserve(observed); ro.observe(el); observed = el; }
      if (!el) { setSummaryBox(null); return; }
      const r = el.getBoundingClientRect();
      const top = Math.round(r.top - wrap!.getBoundingClientRect().top), height = Math.round(r.height);
      setSummaryBox((prev) => (prev && prev.top === top && prev.height === height ? prev : { top, height }));
    }
    ro.observe(wrap);
    // The card may not be rendered yet (the table or map still loading) while
    // the wrapper keeps its size: watch for it to appear.
    const mo = new MutationObserver(() => { measure(); if (observed) mo.disconnect(); });
    mo.observe(wrap, { childList: true, subtree: true });
    measure();
    if (observed) mo.disconnect();
    return () => { ro.disconnect(); mo.disconnect(); };
  }, [summaryTriage, onCountryView, countryPicked]);
  // A click on a hovered row navigates, and its row may never see the pointer
  // leave: a new selection drops the hover.
  const [triageHoverTaxa, setTriageHoverTaxa] = useState(selectedTaxa);
  if (triageHoverTaxa !== selectedTaxa) {
    setTriageHoverTaxa(selectedTaxa);
    setTriageHover(null);
  }
  // Each plotted dot's species, for matching a hover against.
  const triagePointSpecies = useMemo(() => {
    const byKey = new Map<string, Species>();
    for (const s of summaryTriage ? (summarySpecies ?? []) : taxaFilteredSpecies) byKey.set(s.species_key, s);
    return triagePoints.map((p) => byKey.get(p.key));
  }, [triagePoints, summaryTriage, summarySpecies, taxaFilteredSpecies]);
  const triageHighlight = useMemo((): ((p: PriorityPoint) => boolean) | null => {
    if (!triageHover || !triageHoverOn) return null;
    const keys = new Set<string>();
    triagePoints.forEach((p, i) => {
      const s = triagePointSpecies[i];
      if (s && triageHover.match(s)) keys.add(p.key);
    });
    return keys.size > 0 ? (p) => keys.has(p.key) : null;
  }, [triageHover, triageHoverOn, triagePoints, triagePointSpecies]);

  // Number of Assessments chart (#423 item 1): apply all filters EXCEPT the
  // assessment-count selection itself. NE species have no assessment history
  // (assessment_count is null) so they're excluded, same as other
  // assessment-only charts.
  const assessmentCountData = useMemo(() => {
    const buckets = [
      { range: "1", shortRange: "1", count: 0 },
      { range: "2", shortRange: "2", count: 0 },
      { range: "3", shortRange: "3", count: 0 },
      { range: "4", shortRange: "4", count: 0 },
      { range: "5+", shortRange: "5+", count: 0 },
    ];
    const byBucket: Record<string, number> = { "1": 0, "2": 1, "3": 2, "4": 3, "5+": 4 };
    taxaFilteredSpecies.forEach(s => {
      if (!matchesFilters(s, SKIP_ASSESSMENT_COUNTS)) return;
      if (s.category === "NE") return;
      buckets[byBucket[assessmentCountBucket(s.assessment_count)]].count++;
    });
    const total = buckets.reduce((sum, r) => sum + r.count, 0);
    return buckets.map(r => ({
      ...r,
      label: `${r.count.toLocaleString()} (${total > 0 ? Math.round((r.count / total) * 100) : 0}%)`,
    }));
  }, [taxaFilteredSpecies, assessmentCountBucket, matchesFilters]);

  // Year Described chart (NE / new-assessments only): per-bucket counts, cross-filtered
  // by every OTHER active filter (search, country, GBIF obs) but NOT the described-year
  // selection itself. Only NE rows carry described_year; in new-assessments all rows are NE.
  const describedYearData = useMemo(() => {
    const buckets = ["pre-1900", "1900-1949", "1950-1999", "2000-2009", "2010-2019", "2020+", "Unknown"];
    const counts: Record<string, number> = Object.fromEntries(buckets.map(b => [b, 0]));
    taxaFilteredSpecies.forEach(s => {
      if (s.category !== "NE") return;
      if (!matchesSearch(s)) return;
      if (selectedCountries.size > 0 && !inPlaces(s, selectedCountries)) return;
      if (!matchesGbifFilters(s)) return;
      if (!matchesPriorityBox(s)) return;
      counts[describedYearBucket(s.described_year)]++;
    });
    const total = buckets.reduce((sum, b) => sum + counts[b], 0);
    return buckets
      .map(b => ({
        range: b,
        shortRange: b,
        count: counts[b],
        label: `${counts[b].toLocaleString()} (${total > 0 ? Math.round((counts[b] / total) * 100) : 0}%)`,
      }))
      .filter(d => d.count > 0);
  }, [taxaFilteredSpecies, selectedCountries, matchesSearch, matchesGbifFilters, describedYearBucket, matchesPriorityBox]);

  // Country chart: apply all filters EXCEPT country
  const { countryStatsForMap } = useMemo(() => {
    const counts: Record<string, number> = {};
    const outdatedCounts: Record<string, number> = {};
    taxaFilteredSpecies.forEach(s => {
      if (!matchesFilters(s, SKIP_COUNTRIES)) return;
      // Gated on NE the same way the assessment-year filters above are, since NE species have no assessment.
      const outdated = s.category !== "NE" && isOutdated(s.assessment_date, dataAsOf);
      placesOf(s).forEach(code => {
        counts[code] = (counts[code] || 0) + 1;
        if (outdated) outdatedCounts[code] = (outdatedCounts[code] || 0) + 1;
      });
    });
    const sorted = Object.entries(counts)
      .sort((a, b) => {
        const nameA = ALPHA2_TO_NAME[a[0]] || a[0];
        const nameB = ALPHA2_TO_NAME[b[0]] || b[0];
        return nameA.localeCompare(nameB);
      })
      .map(([code]) => code);
    const statsForMap = Object.fromEntries(
      Object.entries(counts).map(([code, count]) => [
        code,
        { occurrences: 0, species: count, outdated: outdatedCounts[code] || 0 }
      ])
    );
    return { countryCounts: counts, uniqueCountries: sorted, countryStatsForMap: statsForMap };
  }, [taxaFilteredSpecies, dataAsOf, matchesFilters]);

  // True per-country totals — taxon/subgroup selection only, no other filters —
  // so the Country map tooltip can show "142 of 3,847 total" instead of just
  // "142" when a filter (e.g. Needs Updating, a category) narrows the country's
  // species count. Without this, e.g. "% Needs Updating: 100%" while the Needs Updating
  // toggle is on reads as a fact about the country instead of a tautology.
  const countryStatsForMapTotal = useMemo(() => {
    const counts: Record<string, number> = {};
    const outdatedCounts: Record<string, number> = {};
    taxaFilteredSpeciesBase.forEach(s => {
      const outdated = s.category !== "NE" && isOutdated(s.assessment_date, dataAsOf);
      placesOf(s).forEach(code => {
        counts[code] = (counts[code] || 0) + 1;
        if (outdated) outdatedCounts[code] = (outdatedCounts[code] || 0) + 1;
      });
    });
    return Object.fromEntries(
      Object.entries(counts).map(([code, count]) => [
        code,
        { occurrences: 0, species: count, outdated: outdatedCounts[code] || 0 }
      ])
    );
  }, [taxaFilteredSpeciesBase, dataAsOf]);

  // Realm counts: apply all filters EXCEPT systems (for realm button tooltips)
  const realmCounts = useMemo(() => {
    const counts: Record<string, number> = { Terrestrial: 0, Freshwater: 0, Marine: 0 };
    taxaFilteredSpecies.forEach(s => {
      if (!matchesSearch(s)) return;
      if (selectedCategories.size > 0 && !selectedCategories.has(s.category)) return;
      if (selectedCountries.size > 0 && !inPlaces(s, selectedCountries)) return;
      if (s.category !== "NE" && selectedYearRanges.size > 0 && !matchesYearRangeFilter(s.assessment_date, selectedYearRanges)) return;
      if (s.category !== "NE" && selectedAssessmentYears.size > 0 && !matchesAssessmentYearFilter(s.assessment_date, selectedAssessmentYears)) return;
      if (!matchesGbifFilters(s)) return;
      if (selectedAssessmentCounts.size > 0 && !matchesAssessmentCountFilter(s.assessment_count, selectedAssessmentCounts)) return;
      if (selectedPopulationTrends.size > 0 && (!s.population_trend || !selectedPopulationTrends.has(s.population_trend))) return;
      if (selectedMovementPatterns.size > 0 && (!s.movement_pattern || !selectedMovementPatterns.has(s.movement_pattern))) return;
      if (!matchesThreatFilter(s)) return;
      if (selectedCriteria.size > 0 && !parseCriteriaCodes(s.criteria).some(code => Array.from(selectedCriteria).some(sel => code === sel || code.startsWith(sel)))) return;
      if (endemicsOnly && s.countries.length !== 1) return;
      if (selectedGrowthForms.size > 0 && !s.growth_forms?.some(gf => selectedGrowthForms.has(gf))) return;
      if (!matchesAssessorsFilter(s)) return;
      if (!matchesHabitatFilter(s)) return;
      if (!matchesReviewersFilter(s)) return;
      if (!matchesFacilitatorsFilter(s)) return;
      if (!matchesContributorsFilter(s)) return;
      if (!matchesInstitutionsFilter(s)) return;
      if (!matchesColFilter(s)) return;
      if (!matchesPriorityBox(s)) return;
      for (const sys of s.systems ?? []) {
        if (sys in counts) counts[sys]++;
      }
    });
    return counts;
  }, [taxaFilteredSpecies, selectedCategories, selectedCountries, selectedYearRanges, selectedPopulationTrends, selectedMovementPatterns, matchesThreatFilter, selectedCriteria, matchesHabitatFilter, matchesSearch, matchesAssessorsFilter, matchesReviewersFilter, matchesFacilitatorsFilter, matchesContributorsFilter, matchesInstitutionsFilter, matchesColFilter, matchesPriorityBox, endemicsOnly, matchesGbifFilters, selectedAssessmentCounts, matchesAssessmentCountFilter, matchesYearRangeFilter, selectedGrowthForms, selectedAssessmentYears, matchesAssessmentYearFilter]);

  // Population trend counts: apply all filters EXCEPT population trend
  const populationTrendCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    taxaFilteredSpecies.forEach(s => {
      if (!s.population_trend) return;
      if (!matchesSearch(s)) return;
      if (selectedCategories.size > 0 && !selectedCategories.has(s.category)) return;
      if (selectedCountries.size > 0 && !inPlaces(s, selectedCountries)) return;
      if (s.category !== "NE" && selectedYearRanges.size > 0 && !matchesYearRangeFilter(s.assessment_date, selectedYearRanges)) return;
      if (s.category !== "NE" && selectedAssessmentYears.size > 0 && !matchesAssessmentYearFilter(s.assessment_date, selectedAssessmentYears)) return;
      if (!matchesGbifFilters(s)) return;
      if (selectedAssessmentCounts.size > 0 && !matchesAssessmentCountFilter(s.assessment_count, selectedAssessmentCounts)) return;
      if (selectedSystems.size > 0 && !s.systems?.some(sys => selectedSystems.has(sys))) return;
      if (selectedMovementPatterns.size > 0 && (!s.movement_pattern || !selectedMovementPatterns.has(s.movement_pattern))) return;
      if (!matchesThreatFilter(s)) return;
      if (selectedCriteria.size > 0 && !parseCriteriaCodes(s.criteria).some(code => Array.from(selectedCriteria).some(sel => code === sel || code.startsWith(sel)))) return;
      if (endemicsOnly && s.countries.length !== 1) return;
      if (selectedGrowthForms.size > 0 && !s.growth_forms?.some(gf => selectedGrowthForms.has(gf))) return;
      if (!matchesAssessorsFilter(s)) return;
      if (!matchesHabitatFilter(s)) return;
      if (!matchesReviewersFilter(s)) return;
      if (!matchesFacilitatorsFilter(s)) return;
      if (!matchesContributorsFilter(s)) return;
      if (!matchesInstitutionsFilter(s)) return;
      if (!matchesColFilter(s)) return;
      if (!matchesPriorityBox(s)) return;
      counts[s.population_trend] = (counts[s.population_trend] || 0) + 1;
    });
    return counts;
  }, [taxaFilteredSpecies, selectedCategories, selectedCountries, selectedYearRanges, selectedSystems, selectedMovementPatterns, matchesThreatFilter, selectedCriteria, matchesHabitatFilter, matchesSearch, matchesAssessorsFilter, matchesReviewersFilter, matchesFacilitatorsFilter, matchesContributorsFilter, matchesInstitutionsFilter, matchesColFilter, matchesPriorityBox, endemicsOnly, matchesGbifFilters, selectedAssessmentCounts, matchesAssessmentCountFilter, matchesYearRangeFilter, selectedGrowthForms, selectedAssessmentYears, matchesAssessmentYearFilter]);

  // Movement pattern counts: apply all filters EXCEPT movement pattern
  const movementPatternCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    taxaFilteredSpecies.forEach(s => {
      if (!s.movement_pattern) return;
      if (!matchesSearch(s)) return;
      if (selectedCategories.size > 0 && !selectedCategories.has(s.category)) return;
      if (selectedCountries.size > 0 && !inPlaces(s, selectedCountries)) return;
      if (s.category !== "NE" && selectedYearRanges.size > 0 && !matchesYearRangeFilter(s.assessment_date, selectedYearRanges)) return;
      if (s.category !== "NE" && selectedAssessmentYears.size > 0 && !matchesAssessmentYearFilter(s.assessment_date, selectedAssessmentYears)) return;
      if (!matchesGbifFilters(s)) return;
      if (selectedAssessmentCounts.size > 0 && !matchesAssessmentCountFilter(s.assessment_count, selectedAssessmentCounts)) return;
      if (selectedSystems.size > 0 && !s.systems?.some(sys => selectedSystems.has(sys))) return;
      if (selectedPopulationTrends.size > 0 && (!s.population_trend || !selectedPopulationTrends.has(s.population_trend))) return;
      if (!matchesThreatFilter(s)) return;
      if (selectedCriteria.size > 0 && !parseCriteriaCodes(s.criteria).some(code => Array.from(selectedCriteria).some(sel => code === sel || code.startsWith(sel)))) return;
      if (endemicsOnly && s.countries.length !== 1) return;
      if (selectedGrowthForms.size > 0 && !s.growth_forms?.some(gf => selectedGrowthForms.has(gf))) return;
      if (!matchesAssessorsFilter(s)) return;
      if (!matchesHabitatFilter(s)) return;
      if (!matchesReviewersFilter(s)) return;
      if (!matchesFacilitatorsFilter(s)) return;
      if (!matchesContributorsFilter(s)) return;
      if (!matchesInstitutionsFilter(s)) return;
      if (!matchesColFilter(s)) return;
      if (!matchesPriorityBox(s)) return;
      counts[s.movement_pattern] = (counts[s.movement_pattern] || 0) + 1;
    });
    return counts;
  }, [taxaFilteredSpecies, selectedCategories, selectedCountries, selectedYearRanges, selectedSystems, selectedPopulationTrends, matchesThreatFilter, selectedCriteria, matchesHabitatFilter, matchesSearch, matchesAssessorsFilter, matchesReviewersFilter, matchesFacilitatorsFilter, matchesContributorsFilter, matchesInstitutionsFilter, matchesColFilter, matchesPriorityBox, endemicsOnly, matchesGbifFilters, selectedAssessmentCounts, matchesAssessmentCountFilter, matchesYearRangeFilter, selectedGrowthForms, selectedAssessmentYears, matchesAssessmentYearFilter]);

  // Threat counts: apply all filters EXCEPT threats (count species per prefix, deduplicated)
  // Threat counts per code, plus the denominator (`threatTotal`) for percentages:
  // every in-view species that passes the same filters, with or without a threat
  // coded. The threat *selection* is intentionally excluded here, so both the
  // counts and the percentage stay stable as threats are clicked.
  //
  // The scope is NOT excluded, though: under the default "threatened" scope both
  // the counts and the denominator are restricted to CR/EN/VU, because IUCN's
  // feedback is that threat coding on non-threatened assessments isn't reliable
  // enough to chart. SKIP_THREATS drops the whole threats axis (scope included —
  // it lives in matchesThreatFilter), so the restriction is re-applied here.
  const { threatCounts, threatTotal } = useMemo(() => {
    const counts: Record<string, number> = {};
    let total = 0;
    taxaFilteredSpecies.forEach(s => {
      if (!matchesFilters(s, SKIP_THREATS)) return;
      if (threatsScope === "threatened" && !THREATENED_SET.has(s.category)) return;
      total++;
      if (!s.threat_codes?.length) return;
      // Deduplicate: count each prefix at most once per species
      const counted = new Set<string>();
      for (const tc of s.threat_codes) {
        const parts = tc.split(".");
        for (let i = 1; i <= parts.length; i++) {
          const prefix = parts.slice(0, i).join(".");
          if (!counted.has(prefix)) {
            counted.add(prefix);
            counts[prefix] = (counts[prefix] || 0) + 1;
          }
        }
      }
    });
    return { threatCounts: counts, threatTotal: total };
  }, [taxaFilteredSpecies, matchesFilters, threatsScope]);

  // Criteria counts: apply all filters EXCEPT criteria (count species per code — at every
  // depth: letter, number, sub-clause, roman numeral — deduplicated per species) — mirrors
  // threatCounts/threatTotal above, including a `criteriaTotal` denominator used for the bar
  // chart's percentage label. Unlike threatTotal (every in-view species), criteriaTotal only
  // counts species that HAVE criteria data — species can and often do satisfy more than one
  // top-level letter (e.g. B1+B2 both listed), so percentages are share-of-species-with-
  // criteria and are expected to sum to over 100%, not a partition of all in-view species.
  // parseCriteriaCodes already returns the full set of codes a species satisfies at every
  // level (e.g. ["B1","B1a","B1b","B1b(iii)"]); the top-level letter's own count is derived
  // separately here (via `letters`) rather than reusing a same-named code, since D/E's bare
  // letter ("D") is otherwise indistinguishable from a "number" level entry and would
  // double-count.
  const { criteriaCounts, criteriaTotal } = useMemo(() => {
    const counts: Record<string, number> = {};
    let total = 0;
    taxaFilteredSpecies.forEach(s => {
      if (!matchesFilters(s, SKIP_CRITERIA)) return;
      const codes = parseCriteriaCodes(s.criteria);
      if (codes.length === 0) return;
      total++;
      const letters = new Set(codes.map(c => c[0]));
      // Bare-letter codes (D, E — no trailing digit) ARE the top-level letter, so
      // skip them here to avoid double-counting against the `letters` loop below.
      for (const code of codes) if (code.length > 1) counts[code] = (counts[code] || 0) + 1;
      for (const letter of letters) counts[letter] = (counts[letter] || 0) + 1;
    });
    return { criteriaCounts: counts, criteriaTotal: total };
  }, [taxaFilteredSpecies, matchesFilters]);

  // Taxonomic-revision counts: apply every filter EXCEPT this chart's own two
  // (colMatch/colReasons — hence no matchesColFilter here), so each reason bar
  // stays visible and comparable once one of them is picked, and the
  // Flagged/Clean toggle keeps showing what it WOULD select. Same
  // "cross-filter, minus my own axis" rule as threatCounts/criteriaCounts.
  //
  // The six no-match reasons partition their own set, but "Split" is an
  // orthogonal property, so the seven bars together don't partition the flagged
  // species — see RevisionTally for why forcing them to would be worse. The
  // tally carries the overlap so the card can show the arithmetic rather than
  // leave a 1.5% gap for someone to find. Species-level totals DO partition:
  // flagged + clean is every in-view species.
  const colTally = useMemo(() => {
    const tally = newRevisionTally();
    taxaFilteredSpecies.forEach(s => {
      if (!matchesFilters(s, SKIP_REVISION) || !matchesGbifMatch(s)) return;
      tallyRevision(tally, s.col_revision);
    });
    return tally;
  }, [taxaFilteredSpecies, matchesFilters, matchesGbifMatch]);

  // GBIF matching reconciliation counts: every filter except the card's own.
  const matchTally = useMemo(() => {
    const tally = newMatchTally();
    taxaFilteredSpecies.forEach(s => {
      if (!matchesFilters(s, SKIP_REVISION) || !matchesRevisionOnly(s)) return;
      tallyMatch(tally, s);
    });
    return tally;
  }, [taxaFilteredSpecies, matchesFilters, matchesRevisionOnly]);

  // Habitat counts: apply all filters EXCEPT habitat (all 4 dimensions — code
  // selection, specialists/major/resident toggles — so the drill-down counts and
  // toggle buttons show what WOULD match if clicked, not what already does).
  // Distinct codes per species are prefix-counted the same way threatCounts does
  // (both are "." hierarchical), deduplicated so a species with both "1.1" and
  // "1.2" only counts once toward top-level "1". `habitatTotal` (species with
  // habitat data, after the breadth refinement) is the percentage denominator —
  // like criteriaTotal, not threatTotal: a species with 2+ habitats is a
  // "generalist" by definition, so percentages here are expected to sum past
  // 100% too.
  const { habitatCounts, habitatTotal } = useMemo(() => {
    const counts: Record<string, number> = {};
    let total = 0;
    taxaFilteredSpecies.forEach(s => {
      if (!matchesFilters(s, SKIP_HABITAT)) return;
      // selectedHabitat itself is excluded from this cross-filter (so every bar
      // stays visible to compare against, even once one is picked) but Breadth/
      // Importance/Season are refinements, not "the axis being explored" —
      // they DO narrow these counts, same as any other active filter.
      const entries = parseHabitatEntries(s.habitat_codes);
      if (entries.length === 0) return;
      const codes = Array.from(new Set(entries.map(e => e.code)));
      if (habitatBreadth) {
        const known = coarseKnownCategories(codes);
        if (habitatBreadth === "specialist" && known.size !== 1) return;
        if (habitatBreadth === "generalist" && known.size < 2) return;
      }
      total++;
      const counted = new Set<string>();
      for (const code of codes) {
        const parts = code.split(".");
        for (let i = 1; i <= parts.length; i++) {
          const prefix = parts.slice(0, i).join(".");
          if (counted.has(prefix)) continue;
          // Importance/Season/Suitability are checked against entries belonging to
          // THIS bar's category specifically — e.g. with "Not major" unchecked, the
          // Forest bar only counts species whose Forest entry (not some other
          // habitat of theirs) is confirmed non-minor.
          if (habitatImportanceActive || habitatSeasonsActive || habitatSuitabilityActive) {
            const relevantForPrefix = entries.filter(e => e.code === prefix || e.code.startsWith(prefix + "."));
            if (habitatImportanceActive && !relevantForPrefix.some(e => selectedHabitatImportance.has(e.importance))) continue;
            if (habitatSeasonsActive && !relevantForPrefix.some(e => selectedHabitatSeasons.has(e.season))) continue;
            if (habitatSuitabilityActive && !relevantForPrefix.some(e => selectedHabitatSuitability.has(e.suitability))) continue;
          }
          counted.add(prefix);
          counts[prefix] = (counts[prefix] || 0) + 1;
        }
      }
    });
    return { habitatCounts: counts, habitatTotal: total };
  }, [taxaFilteredSpecies, habitatBreadth, selectedHabitatImportance, selectedHabitatSeasons, selectedHabitatSuitability, habitatImportanceActive, habitatSeasonsActive, habitatSuitabilityActive, matchesFilters]);

  // Handle region filter — select all countries in the chosen region
  // The region picker hands back a whole country set (a union of the regions
  // ticked), so this is a straight assignment — regions are not their own piece
  // of state, they are just a fast way to select countries.
  const handleRegionsChange = useCallback((countries: Set<string>) => {
    setSelectedCountries(countries);
  }, [setSelectedCountries]);

  // The credit chart counts names over the same filtered species set whichever
  // credit type is selected: every active filter EXCEPT the credit filter the
  // chart itself drives, so clicking a bar narrows the table without emptying the
  // chart you clicked in. Shared here rather than copied per credit type — they
  // differ only in which names they pull and which credit filter they leave out.
  // Every filter EXCEPT the five credit ones, for the credit chart — which
  // cross-filters against the other four credits separately (see buildCreditChart).
  //
  // This restates the same clause list the per-chart memos above run inline, and
  // that duplication is a live trap: the taxonomic-revision filter was added to
  // all twelve inline chains and silently missed here, leaving the credits chart
  // reporting unfiltered counts. Anything added to one belongs in the other.
  const matchesNonCreditFilters = useCallback(
    (s: Species): boolean => matchesFilters(s, SKIP_CREDITS),
    [matchesFilters]);

  // `total` is the percentage denominator: species carrying at least one name of
  // this credit type. Like criteria/habitat, one assessment can list several
  // people, so the percentages are expected to sum past 100%.
  const buildCreditChart = useCallback((
    getNames: (s: Species) => string[],
    otherCreditFilters: Array<(s: Species) => boolean>,
  ) => {
    const counts: Record<string, number> = {};
    let total = 0;
    taxaFilteredSpecies.forEach(s => {
      if (!matchesNonCreditFilters(s)) return;
      if (!otherCreditFilters.every(f => f(s))) return;
      const names = getNames(s);
      if (names.length === 0) return;
      total++;
      for (const n of names) counts[n] = (counts[n] || 0) + 1;
    });
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => ({
        code: name,
        count,
        label: `${count.toLocaleString()} (${total > 0 ? Math.round((count / total) * 100) : 0}%)`,
      }));
  }, [taxaFilteredSpecies, matchesNonCreditFilters]);

  // Only the SELECTED credit type is counted. Each pass walks every filtered
  // species and parses every name on the line, and contributors alone average
  // ~8.5 names per assessment — building all five up front to render one would
  // cost five times over on every filter change. Building the visible one is a
  // single pass, so five credit types now cost less than the three eager memos
  // this replaced.
  const creditChartData = useMemo(() => {
    switch (assessorReviewerMode) {
      case "assessors":
        return buildCreditChart(getSpeciesAssessors, [matchesReviewersFilter, matchesFacilitatorsFilter, matchesContributorsFilter, matchesInstitutionsFilter]);
      case "reviewers":
        return buildCreditChart(getSpeciesReviewers, [matchesAssessorsFilter, matchesFacilitatorsFilter, matchesContributorsFilter, matchesInstitutionsFilter]);
      case "facilitators":
        return buildCreditChart(getSpeciesFacilitators, [matchesAssessorsFilter, matchesReviewersFilter, matchesContributorsFilter, matchesInstitutionsFilter]);
      case "contributors":
        return buildCreditChart(getSpeciesContributors, [matchesAssessorsFilter, matchesReviewersFilter, matchesFacilitatorsFilter, matchesInstitutionsFilter]);
      case "institutions":
        return buildCreditChart(getSpeciesInstitutions, [matchesAssessorsFilter, matchesReviewersFilter, matchesFacilitatorsFilter, matchesContributorsFilter]);
    }
  }, [assessorReviewerMode, buildCreditChart,
      getSpeciesAssessors, getSpeciesReviewers, getSpeciesFacilitators, getSpeciesContributors, getSpeciesInstitutions,
      matchesAssessorsFilter, matchesReviewersFilter, matchesFacilitatorsFilter, matchesContributorsFilter, matchesInstitutionsFilter]);

  // ── Client-side filtering and sorting ──────────────────────────────
  const { filteredSpecies, sortedSpecies } = useMemo(() => {
    const filtered = taxaFilteredSpecies.filter((s) => {
      const matchesCategory = selectedCategories.size === 0 || selectedCategories.has(s.category);
      const matchesYear = s.category === "NE" || (matchesYearRangeFilter(s.assessment_date) && matchesAssessmentYearFilter(s.assessment_date));
      // Described-year applies to NE rows only (the only ones carrying described_year).
      const matchesDescribed = s.category !== "NE" || matchesDescribedYearFilter(s.described_year);
      const matchesObs = matchesGbifFilters(s);
      const matchesAssessmentCount = matchesAssessmentCountFilter(s.assessment_count);
      const matchesCountry = selectedCountries.size === 0 || inPlaces(s, selectedCountries);
      const matchesSystem = selectedSystems.size === 0 || s.systems?.some(sys => selectedSystems.has(sys));
      const matchesTrend = selectedPopulationTrends.size === 0 || (s.population_trend != null && selectedPopulationTrends.has(s.population_trend));
      const matchesMovement = selectedMovementPatterns.size === 0 || (s.movement_pattern != null && selectedMovementPatterns.has(s.movement_pattern));
      const matchesThreat = matchesThreatFilter(s);
      const matchesCriteria = selectedCriteria.size === 0 || parseCriteriaCodes(s.criteria).some(code => Array.from(selectedCriteria).some(sel => code === sel || code.startsWith(sel)));
      const matchesHabitat = matchesHabitatFilter(s);
      const matchesEndemic = !endemicsOnly || s.countries.length === 1;
      const matchesGrowth = selectedGrowthForms.size === 0 || s.growth_forms?.some(gf => selectedGrowthForms.has(gf));
      const matchesSearch =
        !searchFilter ||
        s.scientific_name.toLowerCase().includes(searchFilter) ||
        s.common_name?.toLowerCase().includes(searchFilter);
      const matchesAssessor = matchesAssessorsFilter(s);
      const matchesReviewer = matchesReviewersFilter(s);
      const matchesFacilitator = matchesFacilitatorsFilter(s);
      const matchesContributor = matchesContributorsFilter(s);
      const matchesInstitution = matchesInstitutionsFilter(s);
      const matchesCol = matchesColFilter(s) && matchesPriorityBox(s);
      const matchesStarred = !showOnlyStarred || pinnedSet.has(s.species_key);
      return matchesCategory && matchesYear && matchesDescribed && matchesObs && matchesAssessmentCount && matchesCountry && matchesSystem && matchesTrend && matchesMovement && matchesThreat && matchesCriteria && matchesHabitat && matchesEndemic && matchesGrowth && matchesSearch && matchesAssessor && matchesReviewer && matchesFacilitator && matchesContributor && matchesInstitution && matchesCol && matchesStarred;
    });

    const sorted = [...filtered].sort((a, b) => {
      if (showOnlyStarred) {
        const aIdx = pinnedSpecies.indexOf(a.species_key);
        const bIdx = pinnedSpecies.indexOf(b.species_key);
        if (aIdx !== -1 && bIdx !== -1) return aIdx - bIdx;
      }

      // Primary, then the user's chosen secondary (shift/cmd-click a second
      // header), then total GBIF desc, then row key. compareBy is shared by the
      // first two so "sort by X then Y" means the same thing at either level.
      // With no explicit sort, new-assessments defaults to total GBIF desc and
      // everything else to assessment date desc.
      const primaryField: SortField = sortField ?? (isNewAssessments ? "totalGbif" : "year");
      const primaryCmp = compareBy(primaryField, a, b);
      const primary = sortDirection === "asc" ? primaryCmp : -primaryCmp;
      if (primary !== 0) return primary;

      if (sortField2 && sortField2 !== primaryField) {
        const secondaryCmp = compareBy(sortField2, a, b);
        const secondary = sortDirection2 === "asc" ? secondaryCmp : -secondaryCmp;
        if (secondary !== 0) return secondary;
      }

      // Implicit tiebreaker: total GBIF desc, then stable row-key order. Kept
      // below the explicit secondary so the old behaviour still applies once
      // the user's own columns have run out of discriminating power.
      const gbifCmp = (b.gbif_records ?? -1) - (a.gbif_records ?? -1);
      if (gbifCmp !== 0) return gbifCmp;

      return a.species_key.localeCompare(b.species_key);
    });

    return { filteredSpecies: filtered, sortedSpecies: sorted };
  }, [taxaFilteredSpecies, selectedCategories, selectedCountries, selectedSystems, selectedPopulationTrends, selectedMovementPatterns, matchesThreatFilter, selectedCriteria, matchesHabitatFilter, endemicsOnly, selectedGrowthForms, searchFilter, showOnlyStarred, pinnedSet, pinnedSpecies, sortField, sortDirection, sortField2, sortDirection2, matchesAssessorsFilter, matchesReviewersFilter, matchesFacilitatorsFilter, matchesContributorsFilter, matchesInstitutionsFilter, matchesColFilter, matchesPriorityBox, isNewAssessments, matchesGbifFilters, matchesAssessmentCountFilter, matchesYearRangeFilter, matchesAssessmentYearFilter, matchesDescribedYearFilter]);

  // Giant aggregates (insects, invertebrates…) are capped at 400k server-side; surface
  // a banner so the list reads as "showing N of M — drill into a sub-group for the rest".
  const neTruncation = useMemo(() => {
    if (!isNewAssessments) return null;
    let truncated = false; let neTotal = 0; let shown = 0;
    for (const t of selectedTaxa) {
      const info = cache.entries[speciesApiUrl(t, "&category=NE")];
      if (info?.truncated) { truncated = true; neTotal += info.neTotal ?? 0; shown += info.species.length; }
    }
    return truncated ? { neTotal, shown } : null;
  }, [isNewAssessments, selectedTaxa, cache.entries, speciesApiUrl]);

  // A giant aggregate (insects, invertebrates) exceeds the cap — the API returns no rows
  // and flags tooLarge. Don't render the charts/list; prompt a drill-down into a sub-group.
  // Only applies with no sub-group selected (sub-groups are always under the cap).
  const neTooLarge = useMemo(() => {
    if (!isNewAssessments) return null;
    // Reflect the actually-fetched target: a selected sub-group (e.g. insects under
    // invertebrates) if any, otherwise the top-level taxon. So a too-large sub-group shows
    // the drill-down prompt while a manageable sibling (crustaceans, beetles) loads.
    const targets = selectedSubgroups.size > 0 ? [...selectedSubgroups] : [...selectedTaxa];
    const names: string[] = [];
    let neTotal = 0;
    for (const t of targets) {
      const info = cache.entries[speciesApiUrl(t, "&category=NE")];
      if (info?.tooLarge) { names.push(findNode(t)?.name ?? t); neTotal += info.neTotal ?? 0; }
    }
    return names.length > 0 ? { names, neTotal } : null;
  }, [isNewAssessments, selectedTaxa, selectedSubgroups, cache.entries, speciesApiUrl]);

  // ── Client-side pagination ─────────────────────────────────────────
  const totalFiltered = filteredSpecies.length;
  const totalPages = Math.ceil(sortedSpecies.length / PAGE_SIZE);
  const paginatedSpeciesBase = sortedSpecies.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  );

  // Include single-species preview at the top of the page when bulk data hasn't loaded yet
  const paginatedSpecies = useMemo(() => {
    if (!singleSpeciesPreview) return paginatedSpeciesBase;
    // De-dupe by row key — a searched species and its loaded list row now carry the
    // same one, so the preview collapses into the row instead of doubling it.
    if (paginatedSpeciesBase.some(s => s.species_key === singleSpeciesPreview.species_key)) {
      return paginatedSpeciesBase;
    }
    return [singleSpeciesPreview, ...paginatedSpeciesBase];
  }, [paginatedSpeciesBase, singleSpeciesPreview]);

  // The CoL records behind this page's ≠ markers, as one string so the effect
  // below re-runs when the page's flags change, not on every render.
  const pageFlagColIds = colFilterActive
    ? [...new Set(paginatedSpecies.flatMap((s) => (isFlagged(s.col_revision) && s.col_revision!.colId ? [s.col_revision!.colId] : [])))].join(",")
    : "";
  useEffect(() => {
    if (!pageFlagColIds) return;
    let cancelled = false;
    void prefetchColProvenanceAll(pageFlagColIds.split(","), () => cancelled);
    return () => { cancelled = true; };
  }, [pageFlagColIds]);

  // ── Single species mode: show info card instead of charts ──────────
  // Only activate when arrived via the main search bar (which sets the
  // `species` URL param). Filters that incidentally narrow results to one
  // species should keep showing the regular charts view: a triage selection
  // of one dot (⌘-clicked) too, which also opens that species.
  const isSingleSpecies = filteredSpecies.length === 1 && urlSpecies != null && !priorityBox;
  const singleSpecies = isSingleSpecies ? filteredSpecies[0] : null;
  const showPriority = !isNewAssessments && !(isSingleSpecies && singleSpecies);
  // Filters set inside the More Filters panel, for the count on its toggle.
  const moreFiltersActive = selectedGrowthForms.size + selectedHabitat.size + (habitatBreadth ? 1 : 0)
    + (habitatImportanceActive ? 1 : 0) + (habitatSeasonsActive ? 1 : 0) + (habitatSuitabilityActive ? 1 : 0)
    + selectedAssessmentCounts.size + selectedSystems.size + selectedMovementPatterns.size
    + selectedPopulationTrends.size + selectedCriteria.size + (priorityBox ? 1 : 0);
  // The page is wide (see the data-wide-taxon-layout marker) for any taxon's
  // section on a sidebar-wide screen, in either view: not for a single species.
  const wideTaxonLayout = triageInSidebar && selectedTaxa.size > 0 && !isScopeLayout(layoutMode) && !(isSingleSpecies && singleSpecies);

  // Clicking a dot on the triage scatter opens that species in the table and
  // scrolls to it: turn to the page it is on, then scroll once the row renders.
  // A dot outside the scatter's own box is faded but still clickable; its
  // species isn't in the table, so the box is cleared first.
  const [scrollToSpecies, setScrollToSpecies] = useState<string | null>(null);
  const openSpeciesFromScatter = useCallback((key: string, added?: boolean) => {
    // On home there's no species table: the dot opens in its own group's
    // table (Fishes for a fish), a fraction of All Species' work to build
    // (the rows are already cached, in the All Species list). A ⌘-click that
    // added it to a selection goes to All Species with the selection instead.
    // The Country view does the same, keeping its countries.
    const taxon = added ? "all" : triagePoints.find((p) => p.key === key)?.taxon ?? "all";
    if (onHome) setSelectedTaxa(new Set([taxon]));
    else if (onCountryView) exitLayoutModeForTaxon(taxon, "country");
    // A dot outside the selection drops it (not one a ⌘-click just added).
    if (!added && priorityBox && !priorityBox.keys.has(key)) setTriageSelection(null);
    setSelectedSpeciesKey(key);
    setScrollToSpecies(key);
  }, [setSelectedSpeciesKey, onHome, onCountryView, setSelectedTaxa, exitLayoutModeForTaxon, triagePoints, priorityBox, setTriageSelection]);
  useEffect(() => {
    if (!scrollToSpecies) return;
    const index = sortedSpecies.findIndex((s) => s.species_key === scrollToSpecies);
    if (index < 0) return; // not in the table (yet): wait for the next render
    const page = Math.floor(index / pageSize) + 1;
    if (page !== currentPage) { setCurrentPage(page); return; }
    const row = document.querySelector(`[data-species-row="${CSS.escape(scrollToSpecies)}"]`);
    if (!row) return;
    row.scrollIntoView({ behavior: "smooth", block: "start" });
    setScrollToSpecies(null);
  }, [scrollToSpecies, sortedSpecies, pageSize, currentPage]);
  const singleSpeciesAssessors = useMemo(() => singleSpecies ? getSpeciesAssessors(singleSpecies) : [], [singleSpecies, getSpeciesAssessors]);
  const singleSpeciesReviewers = useMemo(() => singleSpecies ? getSpeciesReviewers(singleSpecies) : [], [singleSpecies, getSpeciesReviewers]);
  const singleSpeciesFacilitators = useMemo(() => singleSpecies ? getSpeciesFacilitators(singleSpecies) : [], [singleSpecies, getSpeciesFacilitators]);
  const singleSpeciesContributors = useMemo(() => singleSpecies ? getSpeciesContributors(singleSpecies) : [], [singleSpecies, getSpeciesContributors]);
  const singleSpeciesInstitutions = useMemo(() => singleSpecies ? getSpeciesInstitutions(singleSpecies) : [], [singleSpecies, getSpeciesInstitutions]);

  // Helper to get country display name
  const getCountryName = (code: string) => placeName(code, ALPHA2_TO_NAME);

  // Map selection handlers (Cmd/Ctrl+click for multi-select, regular click replaces)
  const handleCountrySelect = (countryCode: string, _countryName: string, event: React.MouseEvent) => {
    const isMultiSelect = event.metaKey || event.ctrlKey;
    setSelectedCountries(prev => pickPlace(prev, countryCode, isMultiSelect));
  };



  // Handle sort toggle
  // The ↓/↑ arrow in a sortable column header, plus a ①/② rank badge once a
  // secondary sort is active — with only one sort running the badge is noise, so
  // it appears only when there is actually an order to disambiguate.
  const SortIndicator = ({ field }: { field: SortField }) => {
    const effectivePrimary: SortField = sortField ?? (isNewAssessments ? "totalGbif" : "year");
    const isPrimary = field === effectivePrimary;
    const isSecondary = !isPrimary && sortField2 === field;
    if (!isPrimary && !isSecondary) return null;

    const direction = isPrimary ? sortDirection : sortDirection2;
    const showRank = !!sortField2 && sortField2 !== effectivePrimary;
    // New-assessments keeps its existing emerald accent; everything else red.
    const color = isNewAssessments && isPrimary ? "text-emerald-500" : "text-red-500";
    return (
      <span className={`${color} whitespace-nowrap`}>
        {showRank && <span className="text-[9px] align-super mr-0.5">{isPrimary ? "①" : "②"}</span>}
        {direction === "desc" ? "↓" : "↑"}
      </span>
    );
  };

  // Plain click drives the primary sort (desc → asc → off, as before).
  // Shift or Cmd/Ctrl+click drives the SECONDARY sort — "sort within the first"
  // — on the same three-step cycle. Cmd/Ctrl is accepted alongside Shift
  // because it already means "add this to the selection" on every chart in this
  // dashboard, so it is the modifier people reach for first here too.
  const handleSort = (field: SortField, event?: React.MouseEvent) => {
    const isSecondary = !!event && (event.shiftKey || event.metaKey || event.ctrlKey);

    if (isSecondary) {
      // A secondary that matches the primary would be a no-op tiebreaker;
      // promote it to primary instead of silently doing nothing.
      if (field === (sortField ?? "year")) {
        setSort(field, sortDirection === "desc" ? "asc" : "desc");
      } else if (sortField2 === field) {
        if (sortDirection2 === "desc") setSort2(field, "asc");
        else setSort2(null, "desc");
      } else {
        setSort2(field, "desc");
      }
      setCurrentPage(1);
      return;
    }

    const currentField = sortField === null ? "year" : sortField;
    if (currentField === field) {
      if (sortDirection === "desc") {
        setSort(field, "asc");
      } else {
        setSort(null, "desc");
      }
    } else {
      setSort(field, "desc");
    }
    // Clearing/changing the primary leaves a secondary on a now-identical
    // column meaningless — drop it rather than let it linger invisibly.
    if (sortField2 === field) setSort2(null, "desc");
    setCurrentPage(1);
  };

  // Reset to page 1 when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [selectedTaxa, selectedCategories, selectedYearRanges, selectedAssessmentYears, selectedDescribedYears, gbifRanges, selectedAssessors, selectedReviewers, searchFilter, selectedCountries, showOnlyStarred, triageSelection]);
  // And whenever the page is past the last one: a filter not listed above
  // (threats, habitat, ...) narrowing the table left it on an empty page.
  useEffect(() => {
    if (currentPage > Math.max(1, totalPages)) setCurrentPage(1); // eslint-disable-line react-hooks/set-state-in-effect -- corrects a page the filters left out of range
  }, [currentPage, totalPages]);

  // Auto-navigate to the page containing the URL-selected species
  useEffect(() => {
    if (urlSpeciesHandledRef.current || selectedSpeciesKey == null || sortedSpecies.length === 0) return;
    const idx = sortedSpecies.findIndex(s => s.species_key === selectedSpeciesKey);
    if (idx >= 0) {
      const page = Math.floor(idx / PAGE_SIZE) + 1;
      setCurrentPage(page);
      urlSpeciesHandledRef.current = true;
    }
  }, [sortedSpecies, selectedSpeciesKey, isNewAssessments, PAGE_SIZE]);

  // Populate basic speciesDetails from DB data (GBIF counts instant, no API calls)
  // inatDefaultImage / openAlexPaperCount / papersAtAssessment are left as undefined → spinner
  useEffect(() => {
    const newDetails: Record<string, SpeciesDetails> = {};
    for (const s of paginatedSpecies) {
      if (speciesDetails[s.species_key]) continue; // Already have details

      if (s.gbif_species_key) {
        newDetails[s.species_key] = {
          criteria: null,
          commonName: s.common_name || null,
          gbifUrl: `https://www.gbif.org/species/${s.gbif_species_key}`,
          gbifMatchStatus: { matchType: 'EXACT' },
          inatDefaultImage: undefined, // Loading — fetched per-page below
        };
      } else {
        newDetails[s.species_key] = {
          criteria: null,
          commonName: s.common_name || null,
          gbifUrl: null,
          gbifMatchStatus: { matchType: 'NONE' },
          inatDefaultImage: undefined, // Loading
        };
      }
    }
    if (Object.keys(newDetails).length > 0) {
      setSpeciesDetails((prev) => ({ ...prev, ...newDetails }));
    }
  }, [paginatedSpecies, speciesDetails]);

  // Fetch iNat profile pic for visible species (lightweight per-page calls)
  // Also resolve GBIF match status for species not found in CSV (HIGHERRANK vs NONE)
  useEffect(() => {
    const speciesToFetch = paginatedSpecies.filter(
      (s) => {
        const d = speciesDetails[s.species_key];
        // Fetch if we have basic details but inatDefaultImage is still undefined (not yet fetched)
        return d && d.inatDefaultImage === undefined;
      }
    );
    if (speciesToFetch.length === 0) return;

    const controller = new AbortController();
    const { signal } = controller;

    async function fetchLightweightDetails() {
      const promises = speciesToFetch.map(async (s) => {
        try {
          // In parallel: iNat image + GBIF match check for species not in CSV
          const fetchPromises: [Promise<InatDefaultImage | null>, Promise<Response | null>] = [
            // Through the shared loader (lib/redlist/inat-thumbnail): our own
            // proxy route, so the edge cache is shared across visitors, at most
            // four in flight, and one request per name for the whole page. A
            // page of rows used to fire every thumbnail at once, which Sentry
            // flagged as an N+1. Not batched into one request on purpose: the
            // edge cache is per name, and a batch of names would rarely repeat.
            loadThumbnail(s.scientific_name),
            // Check GBIF match status for species missing from CSV
            !s.gbif_species_key
              ? fetch(
                  // v2, with the classification the row already carries. v1
                  // ignores checklistKey outright and hands back a Backbone
                  // integer, which then builds a link that finds nothing.
                  `https://api.gbif.org/v2/species/match?${new URLSearchParams({
                    checklistKey: GBIF_CHECKLIST_KEY,
                    scientificName: s.scientific_name,
                    ...(s.class_name ? { class: s.class_name } : {}),
                    ...(s.order_name ? { order: s.order_name } : {}),
                    ...(s.family ? { family: s.family } : {}),
                  })}`,
                  { signal }
                )
              : Promise.resolve(null),
          ];

          const [inatDefaultImage, gbifMatchRes] = await Promise.all(fetchPromises);

          let gbifMatchStatus: GbifMatchStatus | null = null;
          if (gbifMatchRes?.ok) {
            const gbifMatch = await gbifMatchRes.json();
            gbifMatchStatus = {
              matchType: gbifMatch.diagnostics?.matchType || 'NONE',
              matchedName: gbifMatch.usage?.name,
              matchedRank: gbifMatch.usage?.rank,
            };
          }

          return { key: s.species_key, inatDefaultImage, gbifMatchStatus };
        } catch {
          return { key: s.species_key, inatDefaultImage: null, gbifMatchStatus: null };
        }
      });

      const results = await Promise.all(promises);
      if (signal.aborted) return;

      const updates: Record<string, Partial<SpeciesDetails>> = {};
      for (const r of results) {
        updates[r.key] = {
          inatDefaultImage: r.inatDefaultImage,
          gbifMatchFetched: true,
          ...(r.gbifMatchStatus ? { gbifMatchStatus: r.gbifMatchStatus } : {}),
        };
      }
      setSpeciesDetails((prev) => {
        const next = { ...prev };
        for (const [key, update] of Object.entries(updates)) {
          if (next[key]) {
            next[key] = { ...next[key], ...update };
          }
        }
        return next;
      });
    }

    fetchLightweightDetails();
    return () => controller.abort("cleanup");
  }, [paginatedSpecies, speciesDetails]);

  // Fetch IUCN criteria on row expansion (lightweight — no GBIF calls; the map handles those)
  useEffect(() => {
    if (!selectedSpeciesKey) return;
    const s = paginatedSpecies.find((sp) => sp.species_key === selectedSpeciesKey);
    if (!s || s.category === "NE") return;
    const existing = speciesDetails[s.species_key];
    if (!existing || existing.criteriaFetched) return;

    // Through the shared loader, which the Red List Assessments tab and the
    // nearby-species panel also read: the same assessment was being fetched
    // several times over on one row — three times here, because this effect
    // re-runs as the details it writes arrive, and again by the tab when it was
    // opened. One request now serves all of them, for the life of the page.
    async function fetchCriteria() {
      if (!s || !s.assessment_id) return;
      const { assessment } = await loadAssessment(s.assessment_id);
      if (!assessment) return;
      setSpeciesDetails((prev) => ({
        ...prev,
        [s.species_key]: {
          ...prev[s.species_key],
          criteria: assessment.criteria || null,
          criteriaFetched: true,
        },
      }));
    }

    fetchCriteria();
  }, [selectedSpeciesKey, paginatedSpecies, speciesDetails]);

  // Lazily fetch the full assessment history for the open species (the list
  // carries only the latest assessors/reviewers/facilitators; the history array is
  // fetched here on demand for the Red List Assessments tab).
  useEffect(() => {
    if (!selectedSpeciesKey) return;
    const s = paginatedSpecies.find((sp) => sp.species_key === selectedSpeciesKey);
    const sis = s?.sis_taxon_id;
    if (!s || s.category === "NE" || !sis || assessmentHistory[sis]) return;
    let aborted = false;
    (async () => {
      try {
        // With the species' scopes, so the Red List tab's switch is ready when it
        // opens, and under a region scope that region's history too.
        if (assessmentScope) void loadScopeHistory(sis, assessmentScope);
        const data = await loadAssessmentScopes(sis);
        if (data && !aborted) setAssessmentHistory((prev) => ({ ...prev, [sis]: (data.previous_assessments ?? []) as Species["previous_assessments"] }));
      } catch {
        // Ignore — the panel falls back to an empty history.
      }
    })();
    return () => { aborted = true; };
  }, [selectedSpeciesKey, paginatedSpecies, assessmentHistory, assessmentScope]);

  // Lazily fetch CoL synonyms for the open species — only once the CoL tab is opened.
  // Keyed by the row key, which already encodes which id the lookup uses (`col-…` →
  // by CoL id, `sis-…` → resolved server-side through assessment_link).
  useEffect(() => {
    if (selectedSpeciesKey == null || !visitedTabs.has("col")) return;
    const s = paginatedSpecies.find((sp) => sp.species_key === selectedSpeciesKey);
    const key = s?.species_key ?? null;
    if (!s || !key || synonymsBySpecies[key]) return;
    const qs = s.col_id ? `col=${encodeURIComponent(s.col_id)}` : `sis=${s.sis_taxon_id}`;
    let aborted = false;
    (async () => {
      try {
        const res = await fetch(`/api/redlist/synonyms?${qs}`);
        if (res.ok) { const data = await res.json(); if (!aborted) setSynonymsBySpecies((prev) => ({ ...prev, [key]: data })); }
      } catch { /* panel falls back to empty */ }
    })();
    return () => { aborted = true; };
  }, [selectedSpeciesKey, visitedTabs, paginatedSpecies, synonymsBySpecies]);

  // Handle category bar click (Cmd/Ctrl+click for multi-select, regular click replaces)
  const handleCategoryClick = (data: { payload?: { code?: string } }, event: React.MouseEvent) => {
    const code = data.payload?.code;
    if (!code) return;
    const isMultiSelect = event.metaKey || event.ctrlKey;
    setSelectedCategories(prev => {
      if (isMultiSelect) {
        // Toggle in/out of set
        const next = new Set(prev);
        if (next.has(code)) {
          next.delete(code);
        } else {
          next.add(code);
        }
        return next;
      } else {
        // Single select: toggle off if already selected, otherwise replace
        if (prev.size === 1 && prev.has(code)) {
          return new Set();
        }
        return new Set([code]);
      }
    });
  };

  // Whether the current selection is exactly the "Threatened" set (CR, EN, VU)
  const isThreatenedSelected =
    selectedCategories.size === THREATENED_CATEGORIES.length &&
    THREATENED_CATEGORIES.every((c) => selectedCategories.has(c));

  // "Threatened" shortcut: select CR, EN and VU at once (toggle off if already exactly that set)
  const handleThreatenedClick = () => {
    setSelectedCategories(isThreatenedSelected ? new Set() : new Set<string>(THREATENED_CATEGORIES));
  };

  // "Outdated" shortcut: filter to species assessed >10 years ago (mirrors isOutdated in species-store.ts)
  const isOutdatedSelected = exactFilters.outdated === "yes";
  const handleOutdatedClick = () => {
    setExactFilters({ outdated: isOutdatedSelected ? null : "yes" });
  };

  // Mutes (doesn't remove) the Range/Year chart bars that don't match the Outdated
  // toggle — mirrors how selectedCategories mutes bars in the Conservation Status
  // chart rather than dropping them. An actual bar click (selectedYearRanges) takes
  // priority if present, since that's a more specific user choice.
  const yearRangeSelectedItems = useMemo(() => {
    if (selectedYearRanges.size > 0) return selectedYearRanges;
    if (!exactFilters.outdated) return selectedYearRanges;
    return new Set(
      exactFilters.outdated === "yes"
        ? ["10-20 years", "20+ years"]
        : ["<1 year", "1-5 years", "5-10 years"]
    );
  }, [selectedYearRanges, exactFilters.outdated]);

  // Same idea for the by-year chart — a whole calendar year is treated as
  // "outdated" if it's on or before the cutoff year (coarser than the precise
  // isOutdated() threshold, since this chart only has year-level granularity).
  const assessmentYearSelectedItems = useMemo(() => {
    // A month range (from a triage box) lights the years it touches.
    if (selectedAssessmentYears.size > 0) return assessmentSelectionYears(selectedAssessmentYears);
    if (!exactFilters.outdated) return selectedAssessmentYears;
    const cutoffYear = outdatedCutoffDate(dataAsOf).getFullYear();
    const wantOutdated = exactFilters.outdated === "yes";
    const matching = new Set<string>();
    assessmentYearsByYearData.forEach(d => {
      const isYearOutdated = Number(d.code) <= cutoffYear;
      if (isYearOutdated === wantOutdated) matching.add(d.code);
    });
    return matching;
  }, [selectedAssessmentYears, exactFilters.outdated, assessmentYearsByYearData, dataAsOf]);

  // Handle year range bar click (Cmd/Ctrl+click for multi-select, regular click replaces)
  const handleYearClick = (data: { payload?: { range?: string } }, event: React.MouseEvent) => {
    const range = data.payload?.range;
    if (!range) return;
    const isMultiSelect = event.metaKey || event.ctrlKey;
    setSelectedYearRanges(prev => {
      if (isMultiSelect) {
        const next = new Set(prev);
        if (next.has(range)) {
          next.delete(range);
        } else {
          next.add(range);
        }
        return next;
      } else {
        if (prev.size === 1 && prev.has(range)) {
          return new Set();
        }
        return new Set([range]);
      }
    });
  };

  // Handle specific assessment year bar click (Cmd/Ctrl+click for multi-select)
  const handleAssessmentYearClick = (data: { payload?: { code?: string } }, event: React.MouseEvent) => {
    const year = data.payload?.code;
    if (!year) return;
    const isMultiSelect = event.metaKey || event.ctrlKey;
    setSelectedAssessmentYears(prev => {
      if (isMultiSelect) {
        const next = new Set(prev);
        if (next.has(year)) next.delete(year);
        else next.add(year);
        return next;
      } else {
        if (prev.size === 1 && prev.has(year)) return new Set();
        return new Set([year]);
      }
    });
  };
  /** The GBIF chart's selected bars: its buckets, and those a typed range (a triage box's) overlaps. */
  const gbifChartSelectedItems = useMemo(
    () => gbifSelectedBuckets(gbifRanges[gbifChartKey], gbifKeyParts(gbifChartKey).metric),
    [gbifRanges, gbifChartKey]);
  // Handle GBIF observation range bar click
  const handleObsClick = (data: { payload?: { range?: string } }, event: React.MouseEvent) => {
    const range = data.payload?.range;
    if (!range) return;
    const isMultiSelect = event.metaKey || event.ctrlKey;
    setGbifRanges(gbifChartKey, (prev: Set<string>) => {
      if (isMultiSelect) {
        const next = new Set(prev);
        if (next.has(range)) next.delete(range);
        else next.add(range);
        return next;
      } else {
        if (prev.size === 1 && prev.has(range)) return new Set();
        return new Set([range]);
      }
    });
  };

  // Handle Number of Assessments bar click
  const handleAssessmentCountClick = (data: { payload?: { range?: string } }, event: React.MouseEvent) => {
    const range = data.payload?.range;
    if (!range) return;
    const isMultiSelect = event.metaKey || event.ctrlKey;
    setSelectedAssessmentCounts(prev => {
      if (isMultiSelect) {
        const next = new Set(prev);
        if (next.has(range)) next.delete(range);
        else next.add(range);
        return next;
      } else {
        if (prev.size === 1 && prev.has(range)) return new Set();
        return new Set([range]);
      }
    });
  };

  // "Reassessed" shortcut (#423 item 1): one click selects every bucket >= 2,
  // flagging species that have been reassessed at least once (1+ reassessment
  // = 2+ total assessments). Toggling off clears the selection entirely,
  // mirroring the Outdated shortcut.
  const REASSESSED_BUCKETS = ["2", "3", "4", "5+"];
  const isReassessedSelected = REASSESSED_BUCKETS.every(b => selectedAssessmentCounts.has(b)) && selectedAssessmentCounts.size === REASSESSED_BUCKETS.length;
  const handleReassessedClick = () => {
    setSelectedAssessmentCounts(isReassessedSelected ? new Set() : new Set(REASSESSED_BUCKETS));
  };

  // Handle Year Described bucket bar click
  const handleDescribedYearClick = (data: { payload?: { range?: string } }, event: React.MouseEvent) => {
    const range = data.payload?.range;
    if (!range) return;
    const isMultiSelect = event.metaKey || event.ctrlKey;
    setSelectedDescribedYears(prev => {
      if (isMultiSelect) {
        const next = new Set(prev);
        if (next.has(range)) next.delete(range);
        else next.add(range);
        return next;
      } else {
        if (prev.size === 1 && prev.has(range)) return new Set();
        return new Set([range]);
      }
    });
  };

  // Assessors and reviewers each get their own chart, so the click/toggle
  // handlers are parameterised by which selection setter they target.
  type SetSelection = React.Dispatch<React.SetStateAction<Set<string>>>;

  // Shift+drag across a chart selects every bar the drag swept over (see
  // FilterBarChart/YearBarChart's onRangeSelect). Plain shift+drag replaces the
  // selection; holding Cmd/Ctrl as well adds to it, which is how a range wider
  // than what's on screen gets built — e.g. the by-year chart pages 10 years at
  // a time, so 2005-2020 is one drag per page.
  const makeRangeSelect = useCallback((setter: SetSelection) =>
    (keys: string[], event: MouseEvent | React.MouseEvent) => {
      const isAdditive = event.metaKey || event.ctrlKey;
      setter(prev => isAdditive ? new Set([...prev, ...keys]) : new Set(keys));
    }, []);
  const rangeSelectCategories = useMemo(() => makeRangeSelect(setSelectedCategories), [makeRangeSelect, setSelectedCategories]);
  const rangeSelectYearRanges = useMemo(() => makeRangeSelect(setSelectedYearRanges), [makeRangeSelect, setSelectedYearRanges]);
  const rangeSelectAssessmentYears = useMemo(() => makeRangeSelect(setSelectedAssessmentYears), [makeRangeSelect, setSelectedAssessmentYears]);
  const rangeSelectObsRanges = useMemo(() => makeRangeSelect((u) => setGbifRanges(gbifChartKey, u)), [makeRangeSelect, setGbifRanges, gbifChartKey]);
  const rangeSelectDescribedYears = useMemo(() => makeRangeSelect(setSelectedDescribedYears), [makeRangeSelect, setSelectedDescribedYears]);
  const rangeSelectAssessmentCounts = useMemo(() => makeRangeSelect(setSelectedAssessmentCounts), [makeRangeSelect, setSelectedAssessmentCounts]);
  const rangeSelectColReasons = useMemo(() => makeRangeSelect(setColReasons), [makeRangeSelect, setColReasons]);

  // Toggle a single assessor/reviewer in/out of selection (used by search list)
  const makeAssessorToggle = useCallback((setter: SetSelection) => (code: string) => {
    setter(prev => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  }, []);

  // Which selection the credit chart drives, keyed by its active mode — so the
  // chart's selected pills, bar clicks and search toggles all follow the mode
  // without a chain of ternaries at each of the call sites.
  const creditSelection = useMemo(() => ({
    assessors: { selected: selectedAssessors, setter: setSelectedAssessors },
    reviewers: { selected: selectedReviewers, setter: setSelectedReviewers },
    facilitators: { selected: selectedFacilitators, setter: setSelectedFacilitators },
    contributors: { selected: selectedContributors, setter: setSelectedContributors },
    institutions: { selected: selectedInstitutions, setter: setSelectedInstitutions },
  }), [selectedAssessors, setSelectedAssessors, selectedReviewers, setSelectedReviewers,
       selectedFacilitators, setSelectedFacilitators, selectedContributors, setSelectedContributors,
       selectedInstitutions, setSelectedInstitutions]);

  // Handle assessor/reviewer bar click
  const makeAssessorClick = useCallback((setter: SetSelection) => (data: { payload?: { code?: string } }, event: React.MouseEvent) => {
    const code = data.payload?.code;
    if (!code) return;
    const isMultiSelect = event.metaKey || event.ctrlKey;
    setter(prev => {
      if (isMultiSelect) {
        const next = new Set(prev);
        if (next.has(code)) next.delete(code);
        else next.add(code);
        return next;
      } else {
        if (prev.size === 1 && prev.has(code)) return new Set();
        return new Set([code]);
      }
    });
  }, []);

  // GBIF relaunched gbif.org on 18 June 2026 with Catalogue of Life Extended
  // Release as its default taxonomy. The gbif_species_key values stored here are
  // keys from the GBIF Backbone, which resolve to nothing under CoL — and GBIF
  // answers that with an empty result set rather than an error, so these links
  // silently landed on a search reading "0 records". Naming the backbone
  // checklist explicitly is GBIF's documented fix:
  //   https://data-blog.gbif.org/post/catalogue-of-life-taxonomic-backbone/
  //   "An old occurrence search link without the checklistKey parameter will
  //    return nothing"
  // The filter params are camelCase because that is what the new site documents;
  // the old snake_case spellings now survive only via GBIF's redirect layer.
  //
  // The backbone is frozen (last updated 2023), so the durable fix is to store
  // CoL keys in the pipeline instead — a much larger migration, tracked in #441.
  // Until then this keeps every link working.
  // Built from the shared module so the links and the queries behind the numbers
  // they sit next to can never name different checklists.
  const GBIF_FILTERS = gbifOccurrenceParams({}, { mode: gbifRecordMode }).toString();
  // Every kingdom counts the same record types (gbif-records.ts), so the link
  // beside a count is the same filter whatever the species.
  const gbifFiltersFor = (_taxonGroup?: string) => GBIF_FILTERS;
  const isNE = (s: Species) => s.category === "NE";

  // GBIF occurrence counts aren't filterable per-country/category/etc. — only show
  // that color/list column when no filter narrower than "a whole top-level taxon"
  // is active. Shared by both WorldMap instances (the always-visible Country chart
  // and the promoted country-view landing page) so they never disagree.
  const showGbifToggle =
    selectedSubgroups.size === 0
    && [...selectedTaxa].every(id => id in TAXA_BY_ID)
    && selectedCategories.size === 0
    && selectedYearRanges.size === 0
    && selectedAssessmentYears.size === 0
    && !hasGbifRanges(gbifRanges)
    && selectedAssessmentCounts.size === 0
    && selectedCountries.size === 0
    && selectedSystems.size === 0
    && selectedPopulationTrends.size === 0
    && selectedMovementPatterns.size === 0
    && selectedThreats.size === 0
    && selectedCriteria.size === 0
    && selectedHabitat.size === 0
    && !habitatBreadth
    && !habitatImportanceActive
    && !habitatSeasonsActive
    && !habitatSuitabilityActive
    && selectedGrowthForms.size === 0
    && selectedAssessors.size === 0
    && selectedReviewers.size === 0
    && selectedFacilitators.size === 0
    && selectedContributors.size === 0
    && selectedInstitutions.size === 0
    && !endemicsOnly
    && !searchFilter
    && !showOnlyStarred;

  // Any countries selected anywhere (not just via the Country view landing
  // page) scope TaxaSummary's own fetches too — clicking a country on the
  // normal "Charts row 2" map already narrowed every other chart/table; this
  // closes the one remaining inconsistency (the taxa tree staying global). One
  // country, a whole region, or an arbitrary multi-select are all just "the
  // set of currently selected countries" — the live per-country query counts
  // each species once regardless of how many of these codes it matches (see
  // scoped-taxa-summary-duckdb.ts's countriesWhere), so there's no reason to
  // special-case region vs. multi-select here.
  const countryScope = selectedCountries.size > 0 ? [...selectedCountries] : null;

  // Country view's own map click select — click-only for the table (it only
  // appears once a country is actually locked in, so scanning the map with
  // the mouse never itself changes what's shown below it; with the triage
  // panel open, a hover does preview the country's dots there). A plain
  // click always REPLACES the selection with just that country (clicking a
  // second country swaps to it, it doesn't add to the first) — except
  // clicking the already-sole-selected country again clears back to the
  // empty/map-only state. Only ctrl/cmd-click builds a multi-select, toggling
  // a country in/out of the set regardless of what's already selected.
  // Routed through enterCountryDrilldown so the country change stays atomic
  // with clearing taxa/subgroups (see its own comment).
  const handleCountryDrilldown = useCallback(
    (code: string, _name: string, event: React.MouseEvent) => {
      const isMultiSelect = event.metaKey || event.ctrlKey;
      enterCountryDrilldown(prev => pickPlace(prev, code, isMultiSelect));
    },
    [enterCountryDrilldown]
  );

  // Pill removal (✕ button / Clear all) always removes just that one country
  // regardless of how many are selected — unlike a map click, it's never a
  // "replace the whole selection" gesture, so it can't reuse
  // handleCountryDrilldown's replace-on-plain-click semantics.
  const handleCountryRemove = useCallback(
    (code: string) => {
      enterCountryDrilldown(prev => {
        const next = new Set(prev);
        next.delete(code);
        return next;
      });
    },
    [enterCountryDrilldown]
  );

  // Country view's own per-country stats — a small precomputed, all-species
  // aggregate (see data/country-stats.json), fetched once and cached for the
  // session, NOT the client-side countryStatsForMap used elsewhere (that one
  // requires the currently-browsed taxon's full species array to already be
  // loaded, which is fine when you're already browsing e.g. Mammals for other
  // reasons, but would mean downloading the entire "All Species" dataset just
  // to show the landing map — multi-second blank-map delay for no reason,
  // since this data never varies by taxon selection on the landing page).
  // Kept per scope (global or a region), so switching scope fetches that scope's totals.
  const [countryLandingByScope, setCountryLandingByScope] = useState<Record<string, CountryStats>>({});
  const countryLandingStats = countryLandingByScope[assessmentScope ?? ""] ?? null;
  useEffect(() => {
    if (layoutMode !== "country" || countryLandingStats) return;
    const scopeKey = assessmentScope ?? "";
    fetch(withRegion("/api/redlist/country-stats", assessmentScope))
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (!data?.stats) return;
        const shaped: CountryStats = {};
        for (const [code, s] of Object.entries(data.stats as Record<string, { species: number; outdated: number }>)) {
          shaped[code] = { occurrences: 0, species: s.species, outdated: s.outdated };
        }
        setCountryLandingByScope(prev => ({ ...prev, [scopeKey]: shaped }));
      })
      .catch(() => {});
  }, [layoutMode, countryLandingStats, assessmentScope]);

  // Country view landing page content — a promoted WorldMap (its own Map/List
  // toggle applies here too), passed into TaxaSummary rather than duplicating a
  // second dynamic-import + prop-wiring of WorldMap there. Region-select
  // behaves the same as the normal "Charts row 2" map below: a region just
  // selects all its countries at once (handleRegionFilter), same as any other
  // multi-country selection. No endemics toggle here — the country-scoped
  // taxa summary is a live per-country DuckDB query that doesn't take an
  // endemics parameter, so the button would have nothing to actually filter.
  // Before countryLandingStats has actually arrived, don't mount WorldMap at
  // all — passing it an empty stats object rendered every country in its
  // no-data (white) fill for a beat before the real colors popped in. A
  // spinner card matching WorldMap's own root sizing (h-full flex-1 min-h-0)
  // avoids any layout jump when it's swapped in for the real map.
  const countryModeContent = countryLandingStats ? (
    <WorldMap
      gbifRecordMode={gbifRecordMode}
      selectedCountries={selectedCountries}
      onCountrySelect={handleCountryDrilldown}
      selectOnHover={triageHoverOn}
      onCountryHover={hoverCountry}
      precomputedStats={countryLandingStats}
      selectedTaxa={selectedTaxa}
      speciesLabel={isNewAssessments ? "# Unassessed" : undefined}
      showOutdatedMode={!isNewAssessments}
      showGbifToggle={false}
      onRegionsChange={handleRegionsChange}
      mapViewMode={mapViewMode}
      onMapViewModeChange={setMapViewMode}
      mapSortKey={mapSortKey}
      mapSortDirection={mapSortDirection}
      onMapSortChange={setMapSort}
    />
  ) : (
    <div className="relative bg-white dark:bg-zinc-900 rounded-xl shadow-sm border border-zinc-200 dark:border-zinc-800 p-3 h-full flex-1 min-h-0 flex flex-col items-center justify-center">
      <Spinner className="h-8 w-8" />
    </div>
  );

  // Selection chips — rendered by TaxaSummary in a dedicated row of its own,
  // above the table, once at least one country is locked in (the table only
  // mounts once something's selected — see TaxaSummary's countryScoped
  // gate). One chip per selected country (not collapsed into a region name,
  // unlike the atop-table "France ×" chip elsewhere), each individually
  // removable via handleCountryRemove, plus "Clear all" once there's more
  // than one.
  const countryPillsContent = selectedCountries.size > 0 && (
    <div className="flex flex-wrap items-center gap-1.5">
      {[...selectedCountries]
        .map(code => ({ code, name: placeName(code, ALPHA2_TO_NAME) }))
        .sort((a, b) => a.name.localeCompare(b.name))
        .map(({ code, name }) => (
          <span
            key={code}
            className="inline-flex items-center gap-1 pl-3 pr-2 py-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-sm font-medium text-zinc-700 dark:text-zinc-300 max-w-full"
          >
            <span className="truncate">{name}</span>
            <button
              onClick={() => handleCountryRemove(code)}
              className="shrink-0 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 transition-colors"
              title={`Remove ${name}`}
              aria-label={`Remove ${name}`}
            >
              ×
            </button>
          </span>
        ))}
      {selectedCountries.size > 1 && (
        <button
          onClick={() => enterCountryDrilldown(new Set())}
          className="text-sm text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300 underline decoration-dotted transition-colors"
        >
          Clear all
        </button>
      )}
    </div>
  );

  // Country map card — shared between Charts row 2 (new-assessments mode) and
  // the Country / Assessors row below Charts row 1 (reassessments mode).
  // First Assessments: Not Evaluated species have no assessed range, so
  // their countries come from GBIF records alone.
  // Which GBIF snapshot the counts are as of, beside the GBIF Records chart's title
  // (the species table's Total header says the same).
  const gbifSnapshotInfo = DATA_VERSIONS.gbifSnapshot ? (
    <HoverTooltip text={`Counts as of GBIF's ${DATA_VERSIONS.gbifSnapshot} snapshot.`}>
      <svg className="w-3 h-3 text-zinc-400 dark:text-zinc-500 cursor-help" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10" />
        <path d="M12 16v-4M12 8h.01" />
      </svg>
    </HoverTooltip>
  ) : null;
  const countryGbifInfo = (
    <HoverTooltip text="Based on GBIF records: a species only counts in a country once GBIF has a record of it there, so species that occur in a country but haven't been recorded there in GBIF yet are left out.">
      <svg className="w-3 h-3 text-zinc-400 dark:text-zinc-500 cursor-help" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10" />
        <path d="M12 16v-4M12 8h.01" />
      </svg>
    </HoverTooltip>
  );
  const countryMapCard = (
    <div>
      {speciesLoading && assessedSpecies.length === 0 ? (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 h-full flex flex-col">
          <div className="flex items-center justify-between mb-1 min-h-[24px]">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1">
              Country
              {isNewAssessments && countryGbifInfo}
            </h2>
          </div>
          {/* The 180px box (not flex-1) is what lines this spinner up with the
              Year Described / GBIF Records ones beside it: those cards size their
              chart area to exactly 180px, so centering in the map card's full
              height — it reserves 320px for the map — dropped this one ~60px
              lower than the other two. The card keeps its own height; only the
              spinner moves. */}
          {/* Same 200px floor as WorldMap's own map area, so the skeleton is
              the loaded card's height (it reserved 320px, so the whole chart
              row shrank by ~65px once the map arrived). In reassessments mode
              the card sits beside the Assessors chart, whose loading body is
              240px, not 180px: match that instead, or the skeleton is ~40px
              shorter than its neighbour (h-full also stretches it to the
              row, as the loaded map does). */}
          <div className="min-h-[200px]">
            <div style={{ height: isNewAssessments ? 180 : 240 }} className="flex items-center justify-center">
              <Spinner />
            </div>
          </div>
        </div>
      ) : (
        <WorldMap
          titleInfo={isNewAssessments ? countryGbifInfo : undefined}
          gbifRecordMode={gbifRecordMode}
          selectedCountries={selectedCountries}
          onCountrySelect={handleCountrySelect}
          selectOnHover={triageHoverOn}
          onCountryHover={hoverCountry}
          precomputedStats={countryStatsForMap}
          precomputedStatsTotal={countryStatsForMapTotal}
          selectedTaxa={selectedTaxa}
          speciesLabel={isNewAssessments ? "# Unassessed" : undefined}
          showOutdatedMode={!isNewAssessments}
          showColorModeDropdown={!isNewAssessments}
          onRegionsChange={handleRegionsChange}
          endemicsOnly={endemicsOnly}
          onEndemicsToggle={isNewAssessments ? undefined : () => setEndemicsOnly(!endemicsOnly)}
          showGbifToggle={showGbifToggle}
          mapViewMode={mapViewMode}
          onMapViewModeChange={setMapViewMode}
          mapSortKey={mapSortKey}
          mapSortDirection={mapSortDirection}
          onMapSortChange={setMapSort}
        />
      )}
    </div>
  );

  // Taxonomic differences from Catalogue of Life — the SSC-group view's "No 1:1 CoL
  // Match" diagnostic, surfaced as an ordinary dashboard filter. The coarse
  // Flagged/Clean toggle sits in the header (it's a two-way choice, not a bar);
  // the bars below break the flagged bucket down by reason, which is the part
  // that actually says what KIND of taxonomic disagreement this is. Clicking a
  // reason implies flagged, so it also lights the toggle.
  // GBIF matching reconciliation: how each Red List name was matched to CoL.
  // Exact matches are the header's count; the bars are the rest, orange when the
  // count is flagged (in doubt), grey when a rule resolved it reliably.
  const gbifMatchCard = (() => {
    const loading = speciesLoading && assessedSpecies.length === 0;
    const bars = MATCH_BARS.filter(b => (matchTally.counts[b.key] ?? 0) > 0 || selectedMatch.has(b.key));
    const barData = bars.map(b => ({ code: b.label, rawCode: b.key, count: matchTally.counts[b.key] ?? 0,
      label: (matchTally.counts[b.key] ?? 0).toLocaleString(), color: GROUP_COLOR[b.group] }));
    const selectedShort = new Set(bars.filter(b => selectedMatch.has(b.key)).map(b => b.label));
    const keyFor = new Map(MATCH_BARS.map(b => [b.label, b.key]));
    const toggle = (k: string) => () => setMatch(prev => (prev.size === 1 && prev.has(k) ? new Set<string>() : new Set([k])));
    const toggleClass = (active: boolean, activeColor: string) => chartControlClass(active, `${activeColor} text-white border-transparent`);
    const single = isSingleSpecies && singleSpecies
      ? MATCH_BARS.filter(b => b.key === singleSpecies.match || singleSpecies.match_counts_keys?.includes(b.key as never)
          || singleSpecies.match_doubt_keys?.includes(b.key as never) || (b.key === "ne_candidate" && singleSpecies.may_be_assessed?.length)
          || (b.key === "ne_assessed_here" && singleSpecies.assessed_here?.length))
      : [];
    return (
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col">
        <div className="flex items-center justify-between gap-2 mb-1 min-h-[24px]">
          <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1">
            GBIF matching reconciliation
            <HoverTooltip text="GBIF counts records by Catalogue of Life (CoL) name. Exact: the Red List name appears once in CoL, accepted or as a synonym of one species. The bars show every other case. Whether CoL agrees with the Red List's taxonomy is the other card's question.">
              <svg className="w-3 h-3 text-zinc-400 dark:text-zinc-500 cursor-help" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" />
                <path d="M12 16v-4M12 8h.01" />
              </svg>
            </HoverTooltip>
          </span>
          {!isSingleSpecies && (
          <div className="flex items-center gap-1 flex-shrink-0">
            <button type="button" onClick={toggle("flagged")} className={toggleClass(selectedMatch.has("flagged"), "bg-amber-600")}
              aria-pressed={selectedMatch.has("flagged")} title="Only species whose count is flagged">
              ⚑ Flagged {matchTally.flagged.toLocaleString()}
            </button>
            <button type="button" onClick={toggle("exact")} className={toggleClass(selectedMatch.has("exact"), "bg-emerald-600")}
              aria-pressed={selectedMatch.has("exact")} title="Only species whose Red List name appears once in CoL, accepted or as a synonym">
              Exact {matchTally.exact.toLocaleString()}
            </button>
          </div>
          )}
        </div>
        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mb-2">Is the GBIF count the right records?</p>
        {loading ? (
          <div style={{ height: 150 }} className="flex items-center justify-center"><Spinner className="h-4 w-4" /></div>
        ) : isSingleSpecies && singleSpecies ? (
          <div style={{ height: 120 }} className="flex flex-col items-center justify-center gap-2 text-center px-2">
            {single.length > 0 ? (
              <div className="flex flex-wrap justify-center gap-1">
                {single.map(b => <span key={b.key} className={STATIC_TAG}>{b.group === "flagged" ? "⚑ " : ""}{b.label}</span>)}
              </div>
            ) : (
              <span className={SINGLE_EMPTY}>{isExactMatch(singleSpecies) ? "Exact: the Red List name appears once in CoL" : "No match data"}</span>
            )}
          </div>
        ) : barData.length > 0 ? (
          <div className="space-y-2">
            {(["flagged", "resolved", "includes"] as MatchGroup[]).map(g => {
              // Each section's bars, largest first.
              const rows = barData.filter(d => MATCH_BARS.find(b => b.key === d.rawCode)?.group === g).sort((x, y) => y.count - x.count);
              if (rows.length === 0) return null;
              return (
                <div key={g}>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    <span className="font-semibold" style={{ color: g === "flagged" ? GROUP_COLOR.flagged : undefined }}>{GROUP_TITLE[g].title}</span>
                    <span>: {GROUP_TITLE[g].sub}</span>
                  </div>
                  <div style={{ height: Math.max(30, rows.length * 24) }}>
                    <FilterBarChart
                      data={rows}
                      dataKey="code"
                      selectedItems={selectedShort}
                      onBarClick={(data: { payload?: { code?: string } }, event: React.MouseEvent) => {
                        const k = data.payload?.code ? keyFor.get(data.payload.code) : undefined;
                        if (!k) return;
                        const isMulti = event.metaKey || event.ctrlKey;
                        setMatch(prev => {
                          const next = new Set(isMulti ? prev : [...prev].filter(x => x === k));
                          if (next.has(k)) next.delete(k); else next.add(k);
                          return next;
                        });
                      }}
                      onBarHover={barHover("match", (code) => {
                        const k = keyFor.get(code);
                        return k ? (s: Species) => matchesMatchFilter(s, new Set([k])) : null;
                      })}
                      barColor={GROUP_COLOR[g]}
                      yAxisWidth={190}
                      rightMargin={60}
                      labelFormatter={(short: string) => short}
                    />
                  </div>
                </div>
              );
            })}
            {(matchTally.counts.none ?? 0) > 0 && (
              <button type="button" onClick={() => setMatch(prev => (prev.size === 1 && prev.has("none") ? new Set<string>() : new Set(["none"])))}
                className={`text-[11px] ${selectedMatch.has("none") ? "text-zinc-900 dark:text-zinc-100 font-semibold" : "text-zinc-500 dark:text-zinc-400"} hover:underline`}>
                {GROUP_TITLE.none.title}: {(matchTally.counts.none ?? 0).toLocaleString()} species, {GROUP_TITLE.none.sub}
              </button>
            )}
          </div>
        ) : (
          <div style={{ height: 90 }} className="flex items-center justify-center">
            <span className="text-sm text-zinc-400 dark:text-zinc-500">Every name here is an exact match</span>
          </div>
        )}
      </div>
    );
  })();

  const taxonomicRevisionCard = (() => {
    const loading = speciesLoading && assessedSpecies.length === 0;
    const barSelected = (bar: (typeof REVISION_BARS)[number]) =>
      bar.reasons.some(r => selectedColReasons.has(r));
    // Which bars are drawn, and the empty-bar rule, live in col-revision.ts.
    const barData = visibleBars(colTally.counts, selectedColReasons).map(({ bar, count }) => ({
      code: bar.label,
      rawCode: bar.key,
      count,
      label: count.toLocaleString(),
    }));
    // FilterBarChart keys selection off the displayed `code`, not our bar key.
    const selectedShort = new Set(REVISION_BARS.filter(barSelected).map(b => b.label));
    const barByLabel = new Map(REVISION_BARS.map(b => [b.label, b]));
    // Selecting a bar selects every reason it covers.
    const reasonsForLabel = (label: string) => barByLabel.get(label)?.reasons ?? [];
    // A reason narrowing implies flagged, so the Flagged button renders pressed
    // whenever one is active — and clicking it then has to mean "turn the whole
    // thing off", not "switch flagged on" (setColMatch(null) drops the reasons
    // with it). Without this, the button looked pressed but behaved as unpressed.
    const flaggedActive = colMatch === "flagged" || selectedColReasons.size > 0;
    const toggle = (value: "flagged" | "clean") => () =>
      setColMatch((value === "flagged" ? flaggedActive : colMatch === value) ? null : value);
    const toggleClass = (active: boolean, activeColor: string) =>
      chartControlClass(active, `${activeColor} text-white border-transparent`);
    return (
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col">
        <div className="flex items-center justify-between gap-2 mb-1 min-h-[24px]">
          <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1">
            Taxonomic differences from Catalogue of Life
            <HoverTooltip text="Assessed species whose name Catalogue of Life treats differently: either the IUCN name has no clean one-to-one match in the current Catalogue of Life checklist (lumped, now a subspecies, or not in the checklist yet), or Catalogue of Life now recognises species likely split out of it. Two checklists can differ without either being wrong — the Red List assesses the taxon its assessors scoped, Catalogue of Life maintains a nomenclatural checklist — so this says where they differ, not who is right. The split signal is a name-pattern heuristic. The no-match half is the same diagnostic the SSC group view shows as 'No 1:1 CoL Match'.">
              <svg className="w-3 h-3 text-zinc-400 dark:text-zinc-500 cursor-help" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" />
                <path d="M12 16v-4M12 8h.01" />
              </svg>
            </HoverTooltip>
          </span>
          {!isSingleSpecies && (
          <div className="flex items-center gap-1 flex-shrink-0">
            <button
              type="button"
              onClick={toggle("flagged")}
              className={toggleClass(flaggedActive, "bg-violet-600")}
              aria-pressed={flaggedActive}
              title="Only species whose taxonomy differs from Catalogue of Life"
            >
              ≠ Differs {colTally.flagged.toLocaleString()}
            </button>
            <button
              type="button"
              onClick={toggle("clean")}
              className={toggleClass(colMatch === "clean", "bg-emerald-600")}
              aria-pressed={colMatch === "clean"}
              title="Only species with a clean 1:1 Catalogue of Life match"
            >
              Clean {colTally.clean.toLocaleString()}
            </button>
          </div>
          )}
        </div>
        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mb-2">Does Catalogue of Life agree with the Red List&apos;s taxonomy?</p>
        {loading ? (
          <div style={{ height: 150 }} className="flex items-center justify-center"><Spinner className="h-4 w-4" /></div>
        ) : isSingleSpecies && singleSpecies ? (
          // One species: say what its own difference is, not a chart of one.
          <div style={{ height: 120 }} className="flex flex-col items-center justify-center gap-2 text-center">
            {barData.length > 0 ? (
              <div className="flex flex-wrap justify-center gap-1">
                {barData.map(d => <span key={d.rawCode} className={STATIC_TAG}>≠ {d.code}</span>)}
              </div>
            ) : (
              <span className={SINGLE_EMPTY}>{colTally.flagged > 0 ? "Differs from CoL" : "Clean one-to-one match"}</span>
            )}
          </div>
        ) : barData.length > 0 ? (
          <>
            <div style={{ height: Math.max(90, barData.length * 26) }}>
              <FilterBarChart
                data={barData}
                dataKey="code"
                selectedItems={selectedShort}
                onBarClick={(data: { payload?: { code?: string } }, event: React.MouseEvent) => {
                  const reasons = data.payload?.code ? reasonsForLabel(data.payload.code) : [];
                  if (!reasons.length) return;
                  // Cmd/ctrl-click adds a bar (reasons are mutually exclusive per
                  // species, so multi-select is a union), plain click replaces —
                  // same convention as Criteria/Threats. A bar carries all of its
                  // reasons in and out together, so the URL stays a reason list
                  // and matchesRevisionFilter needs no notion of bars.
                  const isMulti = event.metaKey || event.ctrlKey;
                  const has = reasons.every(r => selectedColReasons.has(r));
                  setColReasons(prev => {
                    const next = new Set(isMulti ? prev : []);
                    if (isMulti && has) reasons.forEach(r => next.delete(r));
                    else if (!isMulti && has && prev.size === reasons.length) return new Set<string>();
                    else reasons.forEach(r => next.add(r));
                    return next;
                  });
                }}
                onBarHover={barHover("revision", (code) => {
                  const reasons = new Set(reasonsForLabel(code));
                  return reasons.size ? (s: Species) => matchesRevisionFilter(s.col_revision, null, reasons) : null;
                })}
                // This chart's bars are keyed by their display label, not the
                // reason id (FilterBarChart renders `code` as the axis tick), so
                // a swept range comes back as short labels — map them before
                // handing off to the shared additive/replace semantics.
                onRangeSelect={(keys, event) => {
                  const reasons = keys.flatMap(k => [...reasonsForLabel(k)]);
                  if (reasons.length) rangeSelectColReasons(reasons, event);
                }}
                barColor="#7c3aed"
                yAxisWidth={180}
                rightMargin={60}
                // Just the label. It used to append the reason's one-line
                // summary, which made the hover box 635px wide inside a 506px
                // card — covering every bar, so you could not see which one you
                // were about to click, and clipping its own text off the edge.
                // The summary was there when the labels were cryptic ("Renamed",
                // "In XR, not Base"); they now say what they mean, and the
                // sentence lives in the ≠ tooltip on each row where there is room
                // for it.
                labelFormatter={(short: string) => short}
              />
            </div>
            {/* Why the bars total more than the ≠ count. Split, lumped and the
                no-match reasons are independent properties, not one axis, so a
                species can sit in more than one bar. Rather than leave that as a
                silent gap for a reader to trip over, state it — and only when
                this view actually contains an overlap. */}
            {colTally.multiSignal > 0 && (
              <p
                className="mt-1 text-[11px] leading-snug text-zinc-500 dark:text-zinc-400"
                title="Each bar still selects exactly the species it counts. A species that has been both split and lumped, say, appears in both."
              >
                {colTally.multiSignal.toLocaleString()} of these carry more than one signal, so the bars
                {" "}total {barTotal(colTally).toLocaleString()}, not {colTally.flagged.toLocaleString()}.
              </p>
            )}
            <p className="mt-1.5 text-[11px] italic leading-snug text-zinc-500 dark:text-zinc-400">
              {REVISION_CAVEAT}
            </p>
            {selectedColReasons.size > 0 && (
              <button
                type="button"
                onClick={() => setColReasons(new Set<string>())}
                className="self-start mt-1 text-[11px] text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300 underline decoration-dotted"
              >
                Clear reason filter
              </button>
            )}
          </>
        ) : (
          <div style={{ height: 90 }} className="flex items-center justify-center">
            <span className="text-sm text-zinc-400 dark:text-zinc-500">
              {colTally.clean > 0 ? "No differences flagged here" : "No Catalogue of Life match data"}
            </span>
          </div>
        )}
      </div>
    );
  })();

  // Shared by Criteria/Threats/Habitat (#436 follow-up): renders a bar chart
  // with pills inserted directly below whichever bar(s) are currently
  // expanded, instead of a separate section below the WHOLE chart. Splits
  // `data` into segments at each expanded item's position — one FilterBarChart
  // per segment — with that item's pills sandwiched right after its own
  // segment. Each segment sizes to its own bar count (no fixed height/scroll);
  // the card just grows to fit, since drill-down height is now unpredictable
  // (could land after any bar, not just "below everything"). Criteria can have
  // multiple simultaneously-expanded top-level letters (Set-based), so this
  // produces more than 2 segments in that case; Threats/Habitat only ever
  // have one expanded category, so at most 2.
  type DrilldownBarDatum = { code: string; rawCode: string; count: number; label: string };
  function renderInlineDrilldown(
    data: DrilldownBarDatum[],
    isExpanded: (rawCode: string) => boolean,
    renderPills: (rawCode: string) => React.ReactNode,
    chartProps: Omit<React.ComponentProps<typeof FilterBarChart>, "data">,
    // Per-row pixel height. Default (22) is Threats/Habitat's original sizing;
    // Criteria passes 32 to match Number of Assessments' bar thickness, since
    // that chart sits fixed at 170px for its always-5 buckets (170/5 = 34px
    // slot, minus FilterBarChart's internal 5px top/bottom margins = 32px).
    rowHeight = 22
  ): React.ReactNode {
    const segments: { bars: DrilldownBarDatum[]; pillsAfter: string | null }[] = [];
    let current: DrilldownBarDatum[] = [];
    for (const item of data) {
      current.push(item);
      if (isExpanded(item.rawCode)) {
        segments.push({ bars: current, pillsAfter: item.rawCode });
        current = [];
      }
    }
    if (current.length > 0) segments.push({ bars: current, pillsAfter: null });
    // Each segment is a separate <FilterBarChart>, so without a shared xAxisMax
    // every segment auto-scales its bars to its OWN local max count — the
    // segment after the pills would then stretch its bars to fill the width
    // even though they represent smaller counts than bars in the segment
    // before it. Fix the domain to the full dataset's max so bar length stays
    // comparable across segments, same as it was before the split existed.
    const globalMax = data.length > 0 ? Math.max(...data.map(d => d.count)) : 0;
    return segments.map((seg, i) => (
      <React.Fragment key={i}>
        {seg.bars.length > 0 && (
          <div style={{ height: Math.max(30, seg.bars.length * rowHeight + 8) }}>
            <FilterBarChart data={seg.bars} xAxisMax={globalMax} {...chartProps} />
          </div>
        )}
        {seg.pillsAfter && renderPills(seg.pillsAfter)}
      </React.Fragment>
    ));
  }

  // Threats card — reassessments mode only (new-assessments shows Geospatial
  // GBIF Records instead, in Charts row 2). Lives in More Filters, not the
  // primary view — see the More Filters section below.
  // One species: its own coded classes as a list (category, then the
  // sub-classes under it), not a chart of single-species bars. Codes deeper
  // than the scheme's second level fold into their second-level parent.
  const renderSpeciesCodeList = (
    scheme: { code: string; label: string; children: { code: string; label: string }[] }[],
    codes: string[],
    emptyText: string,
  ) => {
    const have = new Set<string>();
    for (const c of codes) {
      const parts = c.split(".");
      have.add(parts[0]);
      if (parts.length > 1) have.add(`${parts[0]}.${parts[1]}`);
    }
    const groups = scheme.filter(cat => have.has(cat.code));
    if (groups.length === 0) {
      return <div style={{ height: 120 }} className="flex items-center justify-center"><span className={SINGLE_EMPTY}>{emptyText}</span></div>;
    }
    return (
      <ul className="mt-1 space-y-2 overflow-y-auto" style={{ maxHeight: 320 }}>
        {groups.map(cat => {
          const kids = cat.children.filter(ch => have.has(ch.code));
          return (
            <li key={cat.code}>
              <div className="text-sm font-medium text-zinc-800 dark:text-zinc-200">{cat.label}</div>
              {kids.length > 0 && (
                <div className="mt-1 flex flex-wrap gap-1">
                  {kids.map(ch => (
                    <span key={ch.code} className={STATIC_TAG}>
                      {ch.label.startsWith(`${cat.label} - `) ? ch.label.slice(cat.label.length + 3) : ch.label}
                    </span>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    );
  };

  // One species' realm/movement/trend: just the values it has, without counts.
  const singleTags = (chips: readonly { value: string; icon: IconType }[], values: string[]) => {
    if (values.length === 0) return <span className={SINGLE_EMPTY}>Not recorded</span>;
    return values.map(v => {
      const Icon = chips.find(c => c.value === v)?.icon;
      return (
        <span key={v} className={STATIC_TAG}>
          {Icon && <Icon aria-hidden className="w-3 h-3 shrink-0" />}
          {v}
        </span>
      );
    });
  };

  const threatsCard = (() => {
    // Map label→code for reverse lookup from chart clicks
    const threatLabelToCode = new Map(THREAT_CATEGORIES.map(c => [c.label, c.code]));
    // Bar label: count + share of the in-view species the scope covers — under
    // the default scope that's every in-view THREATENED species (see threatTotal).
    const threatBarLabel = (count: number) =>
      `${count.toLocaleString()} (${threatTotal > 0 ? Math.round((count / threatTotal) * 100) : 0}%)`;
    // Use label as `code` field so it displays on y-axis, sorted by count desc
    const threatBarData: DrilldownBarDatum[] = THREAT_CATEGORIES
      .map(({ code, label }) => ({ code: label, rawCode: code, count: threatCounts[code] ?? 0, label: threatBarLabel(threatCounts[code] ?? 0) }))
      .filter(d => d.count > 0)
      .sort((a, b) => b.count - a.count);
    // selectedItems needs to use labels too for dimming. A category counts as
    // "selected" for muting purposes if it's directly selected OR any of its
    // children are (so clicking a pill mutes every OTHER top-level bar, not
    // just the ones that are themselves literally selected) — otherwise this
    // set would always end up empty once only a child pill is picked, and no
    // muting would ever happen.
    const selectedThreatLabels = new Set(
      THREAT_CATEGORIES.filter(c =>
        Array.from(selectedThreats).some(sel => sel === c.code || sel.startsWith(c.code + "."))
      ).map(c => c.label)
    );
    const loading = speciesLoading && assessedSpecies.length === 0;
    // Pills' left edge lines up with where the bars themselves start (past the
    // y-axis label column), not the chart's left edge — yAxisWidth (155) +
    // FilterBarChart's default leftMargin (5).
    const renderThreatPills = (rawCode: string) => {
      const drillCat = THREAT_CATEGORIES.find(c => c.code === rawCode);
      if (!drillCat) return null;
      return (
        <div className="flex flex-wrap gap-1 pb-1" style={{ paddingLeft: 160 }} onMouseLeave={hoverLeave}>
          {drillCat.children.map(child => {
            const count = threatCounts[child.code] ?? 0;
            if (count === 0) return null;
            const isSelected = selectedThreats.has(child.code);
            return (
              <button
                key={child.code}
                onClick={(e) => {
                  const isMulti = e.metaKey || e.ctrlKey;
                  setSelectedThreats(prev => {
                    if (isMulti) { const next = new Set(prev); if (next.has(child.code)) next.delete(child.code); else next.add(child.code); return next; }
                    if (prev.size === 1 && prev.has(child.code)) return new Set();
                    return new Set([child.code]);
                  });
                }}
                onMouseEnter={hoverEnter(`threat:${child.code}`, matchThreat(child.code))}
                className={chartControlClass(isSelected, "bg-violet-500 text-white border-violet-500")}
              >
                {child.label} <span className={isSelected ? "text-white/80" : "text-zinc-400 dark:text-zinc-500"}>{count.toLocaleString()} · {threatTotal > 0 ? Math.round((count / threatTotal) * 100) : 0}%</span>
              </button>
            );
          })}
        </div>
      );
    };
    return (
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col">
        <div className="flex items-center justify-between mb-1 min-h-[24px] flex-wrap gap-1">
          <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Threats</span>
          {/* Scope — which species the threat data is drawn from. Defaults to
              threatened (CR/EN/VU) on IUCN's own advice that threat coding is
              only reliable there; "All species" is the opt-out. Highlighted in
              the default state precisely because it IS narrowing the data: a
              default that quietly drops species should say so on the card.
              Mirrors the Habitat card's Breadth dropdown. */}
          {!isSingleSpecies && (
          <div className="relative" ref={threatsScopeMenuRef}>
            <button
              type="button"
              onClick={() => setThreatsScopeMenuOpen(prev => !prev)}
              className={chartControlClass(threatsScope === "threatened", "bg-orange-400 text-white border-orange-400")}
              aria-expanded={threatsScopeMenuOpen}
              title="Which species these threat counts are drawn from"
            >
              {threatsScope === "threatened" ? "Threatened only" : "All species"} ▾
            </button>
            {threatsScopeMenuOpen && (
              <div className={`absolute right-0 top-full mt-1 z-20 ${CHART_MENU_PANEL_CLASS} py-1 w-72`}>
                {([
                  { value: "threatened" as const, label: "Threatened only", hint: "Critically Endangered, Endangered and Vulnerable assessments" },
                  { value: "all" as const, label: "All species", hint: "Also count threats coded on non-threatened assessments" },
                ]).map(({ value, label, hint }) => (
                  <label
                    key={value}
                    className="flex items-start gap-2 px-3 py-1.5 text-xs text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-700/50 cursor-pointer"
                  >
                    <input
                      type="radio"
                      name="threats-scope"
                      checked={threatsScope === value}
                      onChange={() => { setThreatsScope(value); setThreatsScopeMenuOpen(false); }}
                      className="mt-0.5 border-zinc-300 dark:border-zinc-600 text-orange-500 focus:ring-orange-400"
                    />
                    <span>
                      {label}
                      <br />
                      <span className="text-[10px] text-zinc-400 dark:text-zinc-500">{hint}</span>
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>
          )}
        </div>
        {loading ? (
          <div style={{ height: 200 }} className="flex items-center justify-center"><Spinner /></div>
        ) : isSingleSpecies && singleSpecies ? (
          renderSpeciesCodeList(THREAT_CATEGORIES, singleSpecies.threat_codes ?? [], "No threats coded")
        ) : threatBarData.length > 0 ? (
          renderInlineDrilldown(
            threatBarData,
            (rawCode) => expandedThreat.has(rawCode),
            renderThreatPills,
            {
              dataKey: "code",
              selectedItems: selectedThreatLabels,
              onBarClick: (data: { payload?: { code?: string } }, event: React.MouseEvent) => {
                const label = data.payload?.code;
                const code = label ? threatLabelToCode.get(label) : undefined;
                if (!code) return;
                const isMulti = event.metaKey || event.ctrlKey;
                setSelectedThreats(prev => {
                  if (isMulti) { const next = new Set(prev); if (next.has(code)) next.delete(code); else next.add(code); return next; }
                  if (prev.size === 1 && prev.has(code)) return new Set();
                  return new Set([code]);
                });
                setExpandedThreat(prev => { const next = new Set(prev); if (next.has(code)) next.delete(code); else next.add(code); return next; });
              },
              onBarHover: barHover("threat", (label) => {
                const code = threatLabelToCode.get(label);
                return code ? matchThreat(code) : null;
              }),
              barColor: "#fb923c",
              yAxisWidth: 155,
              rightMargin: 80,
              yAxisTickMaxLength: 22,
            }
          )
        ) : (
          <div style={{ height: 200 }} className="flex items-center justify-center"><span className="text-sm text-zinc-400 dark:text-zinc-500">No threat data</span></div>
        )}
      </div>
    );
  })();

  // Habitat card — same bar-chart + 2-level drill-down pattern as threatsCard
  // above (18 top-level categories is a similar scale to threats' 12, so a bar
  // chart with counts reads better here than Criteria's small pill set). Three
  // toggle buttons in the header (mirroring Conservation Status's "Threatened"
  // button) cover the issue's "specialists"/"major vs minor"/"resident vs"
  // asks — kept as simple independent booleans rather than a second Set-based
  // multi-select dimension, since each is a binary refinement, not a category.
  const habitatCard = (() => {
    const habitatLabelToCode = new Map(HABITAT_CATEGORIES.map(c => [c.label, c.code]));
    // Bar label: count + share of species with habitat data (see habitatTotal).
    const habitatBarLabel = (count: number) =>
      `${count.toLocaleString()} (${habitatTotal > 0 ? Math.round((count / habitatTotal) * 100) : 0}%)`;
    const habitatBarData: DrilldownBarDatum[] = HABITAT_CATEGORIES
      .map(({ code, label }) => ({ code: label, rawCode: code, count: habitatCounts[code] ?? 0, label: habitatBarLabel(habitatCounts[code] ?? 0) }))
      .filter(d => d.count > 0)
      .sort((a, b) => b.count - a.count);
    const habitatTotalPages = Math.max(1, Math.ceil(habitatBarData.length / HABITAT_PAGE_SIZE));
    const safeHabitatPage = Math.min(habitatPage, habitatTotalPages - 1);
    const pagedHabitatBarData = habitatBarData.slice(safeHabitatPage * HABITAT_PAGE_SIZE, (safeHabitatPage + 1) * HABITAT_PAGE_SIZE);
    const selectedHabitatLabels = new Set(
      HABITAT_CATEGORIES.filter(c =>
        Array.from(selectedHabitat).some(sel => sel === c.code || sel.startsWith(c.code + "."))
      ).map(c => c.label)
    );
    const loading = speciesLoading && assessedSpecies.length === 0;
    const renderHabitatPills = (rawCode: string) => {
      const drillCat = HABITAT_CATEGORIES.find(c => c.code === rawCode);
      if (!drillCat) return null;
      return (
        <div className="flex flex-wrap gap-1 pb-1" style={{ paddingLeft: 160 }} onMouseLeave={hoverLeave}>
          {drillCat.children.map(child => {
            const count = habitatCounts[child.code] ?? 0;
            if (count === 0) return null;
            const isSelected = selectedHabitat.has(child.code);
            return (
              <button
                key={child.code}
                onClick={(e) => {
                  const isMulti = e.metaKey || e.ctrlKey;
                  setSelectedHabitat(prev => {
                    if (isMulti) { const next = new Set(prev); if (next.has(child.code)) next.delete(child.code); else next.add(child.code); return next; }
                    if (prev.size === 1 && prev.has(child.code)) return new Set();
                    return new Set([child.code]);
                  });
                }}
                onMouseEnter={hoverEnter(`habitat:${child.code}`, matchHabitat(child.code))}
                className={chartControlClass(isSelected, "bg-teal-600 text-white border-teal-600")}
              >
                {child.label} <span className={isSelected ? "text-white/80" : "text-zinc-400 dark:text-zinc-500"}>{count.toLocaleString()} · {habitatTotal > 0 ? Math.round((count / habitatTotal) * 100) : 0}%</span>
              </button>
            );
          })}
        </div>
      );
    };
    const toggleClass = (active: boolean) => chartControlClass(active, "bg-teal-600 text-white border-teal-600");
    return (
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col">
        <div className="flex items-center justify-between mb-1 min-h-[24px] flex-wrap gap-1">
          <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Habitat</span>
          {!isSingleSpecies && (
          <div className="flex items-center flex-wrap gap-1 justify-end">
            {/* Breadth — single-select Specialist/Generalist dropdown, replacing
                a plain "Specialists" toggle so the (exactly 1)/(2+) split is
                explicit rather than only having an on/off specialists switch. */}
            <div className="relative" ref={habitatBreadthMenuRef}>
              <button
                type="button"
                onClick={() => { setHabitatBreadthMenuOpen(prev => !prev); setHabitatImportanceMenuOpen(false); setHabitatSeasonMenuOpen(false); setHabitatSuitabilityMenuOpen(false); }}
                className={toggleClass(habitatBreadth !== null)}
                aria-expanded={habitatBreadthMenuOpen}
              >
                {habitatBreadth === "specialist" ? "Specialists" : habitatBreadth === "generalist" ? "Generalists" : "Breadth"} ▾
              </button>
              {habitatBreadthMenuOpen && (
                <div className={`absolute right-0 top-full mt-1 z-20 ${CHART_MENU_PANEL_CLASS} py-1 w-60`}>
                  {([
                    { value: null, label: "All species", hint: null },
                    { value: "specialist" as const, label: "Specialists", hint: "Exactly one known top-level habitat category" },
                    { value: "generalist" as const, label: "Generalists", hint: "Two or more known top-level habitat categories" },
                  ]).map(({ value, label, hint }) => (
                    <label
                      key={label}
                      className="flex items-start gap-2 px-3 py-1.5 text-xs text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-700/50 cursor-pointer"
                    >
                      <input
                        type="radio"
                        name="habitat-breadth"
                        checked={habitatBreadth === value}
                        onChange={() => setHabitatBreadth(value)}
                        className="mt-0.5 border-zinc-300 dark:border-zinc-600 text-teal-600 focus:ring-teal-500"
                      />
                      <span>
                        {label}
                        {hint && (
                          <>
                            <br />
                            <span className="text-[10px] text-zinc-400 dark:text-zinc-500">{hint}</span>
                          </>
                        )}
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            {/* Importance — multi-select checkbox list, all checked by default
                (nothing excluded); unchecking e.g. "Minor" behaves like the old
                "Exclude minor" toggle but reads less ambiguously as one option
                among an explicit, fully-visible set (matching Season below). */}
            <div className="relative" ref={habitatImportanceMenuRef}>
              <button
                type="button"
                onClick={() => { setHabitatImportanceMenuOpen(prev => !prev); setHabitatBreadthMenuOpen(false); setHabitatSeasonMenuOpen(false); setHabitatSuitabilityMenuOpen(false); }}
                className={toggleClass(habitatImportanceActive)}
                aria-expanded={habitatImportanceMenuOpen}
              >
                Importance{habitatImportanceActive ? ` (${selectedHabitatImportance.size})` : ""} ▾
              </button>
              {habitatImportanceMenuOpen && (
                <div className={`absolute right-0 top-full mt-1 z-20 ${CHART_MENU_PANEL_CLASS} py-1 w-48`}>
                  {HABITAT_IMPORTANCE_OPTIONS.map(({ value, short }) => (
                    <label
                      key={value}
                      className="flex items-center gap-2 px-3 py-1.5 text-xs text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-700/50 cursor-pointer"
                      title={value === "Unknown" ? "Importance not recorded in the IUCN DB" : value}
                    >
                      <input
                        type="checkbox"
                        checked={selectedHabitatImportance.has(value)}
                        onChange={() => setSelectedHabitatImportance(prev => {
                          const next = new Set(prev);
                          if (next.has(value)) next.delete(value); else next.add(value);
                          return next;
                        })}
                        className="rounded border-zinc-300 dark:border-zinc-600 text-teal-600 focus:ring-teal-500"
                      />
                      {short}
                    </label>
                  ))}
                </div>
              )}
            </div>

            {/* Season — multi-select checkbox list in a dropdown, all checked by
                default (nothing excluded), covering all 5 IUCN season values. */}
            <div className="relative" ref={habitatSeasonMenuRef}>
              <button
                type="button"
                onClick={() => { setHabitatSeasonMenuOpen(prev => !prev); setHabitatBreadthMenuOpen(false); setHabitatImportanceMenuOpen(false); setHabitatSuitabilityMenuOpen(false); }}
                className={toggleClass(habitatSeasonsActive)}
                aria-expanded={habitatSeasonMenuOpen}
              >
                Season{habitatSeasonsActive ? ` (${selectedHabitatSeasons.size})` : ""} ▾
              </button>
              {habitatSeasonMenuOpen && (
                <div className={`absolute right-0 top-full mt-1 z-20 ${CHART_MENU_PANEL_CLASS} py-1 w-48`}>
                  {HABITAT_SEASON_OPTIONS.map(({ value, short }) => (
                    <label
                      key={value}
                      className="flex items-center gap-2 px-3 py-1.5 text-xs text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-700/50 cursor-pointer"
                      title={value}
                    >
                      <input
                        type="checkbox"
                        checked={selectedHabitatSeasons.has(value)}
                        onChange={() => setSelectedHabitatSeasons(prev => {
                          const next = new Set(prev);
                          if (next.has(value)) next.delete(value); else next.add(value);
                          return next;
                        })}
                        className="rounded border-zinc-300 dark:border-zinc-600 text-teal-600 focus:ring-teal-500"
                      />
                      {short}
                    </label>
                  ))}
                </div>
              )}
            </div>

            {/* Suitability — multi-select checkbox list, all checked by default
                (nothing excluded), covering all 3 IUCN suitability values. */}
            <div className="relative" ref={habitatSuitabilityMenuRef}>
              <button
                type="button"
                onClick={() => { setHabitatSuitabilityMenuOpen(prev => !prev); setHabitatBreadthMenuOpen(false); setHabitatImportanceMenuOpen(false); setHabitatSeasonMenuOpen(false); }}
                className={toggleClass(habitatSuitabilityActive)}
                aria-expanded={habitatSuitabilityMenuOpen}
              >
                Suitability{habitatSuitabilityActive ? ` (${selectedHabitatSuitability.size})` : ""} ▾
              </button>
              {habitatSuitabilityMenuOpen && (
                <div className={`absolute right-0 top-full mt-1 z-20 ${CHART_MENU_PANEL_CLASS} py-1 w-48`}>
                  {HABITAT_SUITABILITY_OPTIONS.map(({ value, short }) => (
                    <label
                      key={value}
                      className="flex items-center gap-2 px-3 py-1.5 text-xs text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-700/50 cursor-pointer"
                      title={value === "Unknown" ? "Suitability not recorded in the IUCN DB" : value}
                    >
                      <input
                        type="checkbox"
                        checked={selectedHabitatSuitability.has(value)}
                        onChange={() => setSelectedHabitatSuitability(prev => {
                          const next = new Set(prev);
                          if (next.has(value)) next.delete(value); else next.add(value);
                          return next;
                        })}
                        className="rounded border-zinc-300 dark:border-zinc-600 text-teal-600 focus:ring-teal-500"
                      />
                      {short}
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>
          )}
        </div>
        {loading ? (
          <div style={{ height: 200 }} className="flex items-center justify-center"><Spinner /></div>
        ) : isSingleSpecies && singleSpecies ? (
          renderSpeciesCodeList(HABITAT_CATEGORIES, parseHabitatEntries(singleSpecies.habitat_codes).map(e => e.code), "No habitats coded")
        ) : habitatBarData.length > 0 ? (
          <>
            {renderInlineDrilldown(
              pagedHabitatBarData,
              (rawCode) => expandedHabitat.has(rawCode),
              renderHabitatPills,
              {
                dataKey: "code",
                selectedItems: selectedHabitatLabels,
                onBarClick: (data: { payload?: { code?: string } }, event: React.MouseEvent) => {
                  const label = data.payload?.code;
                  const code = label ? habitatLabelToCode.get(label) : undefined;
                  if (!code) return;
                  const isMulti = event.metaKey || event.ctrlKey;
                  setSelectedHabitat(prev => {
                    if (isMulti) { const next = new Set(prev); if (next.has(code)) next.delete(code); else next.add(code); return next; }
                    if (prev.size === 1 && prev.has(code)) return new Set();
                    return new Set([code]);
                  });
                  setExpandedHabitat(prev => { const next = new Set(prev); if (next.has(code)) next.delete(code); else next.add(code); return next; });
                },
                onBarHover: barHover("habitat", (label) => {
                  const code = habitatLabelToCode.get(label);
                  return code ? matchHabitat(code) : null;
                }),
                barColor: "#0d9488",
                yAxisWidth: 155,
                rightMargin: 80,
                yAxisTickMaxLength: 22,
              }
            )}
            {habitatTotalPages > 1 && (
              <div className="shrink-0 flex justify-center pt-1">
                <ChartPager
                  label={`Page ${safeHabitatPage + 1} of ${habitatTotalPages}`}
                  canPrev={safeHabitatPage > 0}
                  canNext={safeHabitatPage < habitatTotalPages - 1}
                  onPrev={() => setHabitatPage(p => Math.max(0, p - 1))}
                  onNext={() => setHabitatPage(p => Math.min(habitatTotalPages - 1, p + 1))}
                  noun="habitats"
                />
              </div>
            )}
          </>
        ) : (
          <div style={{ height: 200 }} className="flex items-center justify-center"><span className="text-sm text-zinc-400 dark:text-zinc-500">No habitat data</span></div>
        )}
      </div>
    );
  })();

  // Renders one small pill row for a level of the Criteria drill-down (number,
  // sub-clause, or roman-numeral rows as the user drills deeper below the
  // top-level A-E bar chart — see CRITERIA_CATEGORIES' doc comment for why the
  // depth varies per branch). Indents a little more per level so a deep drill
  // (B -> B1 -> B1b -> B1b(iii)) still reads as a staircase, not a flat list.
  // A plain click replaces the whole selection with just this code (or clears
  // it, if it was already the sole selection) — the same single-select
  // convention every other filter chip in this file uses. Cmd/ctrl-click
  // instead TOGGLES this code in/out of selectedCriteria without touching the
  // rest, for real multi-select across branches (e.g. B1b(iii) AND C2a(i)
  // together). Independently, clicking a node with children toggles ITS OWN
  // membership in expandedCriteria (not a single shared "last expanded"
  // value), so drilling into one branch never collapses another branch you
  // already had open.
  const renderCriteriaRow = (nodes: CriteriaNode[], depth: number) => (
    // Depth 1's pills align with where the bar chart's bars start
    // (yAxisWidth 42 + leftMargin 5 = 47), same principle as Threats/Habitat's
    // top-level pills; deeper levels keep the original 10px-per-level
    // staircase on top of that base.
    <div className="flex flex-wrap gap-1" style={{ paddingLeft: 47 + (depth - 1) * 10 }} onMouseLeave={hoverLeave}>
      {nodes.map(node => {
        const isSelected = selectedCriteria.has(node.code);
        const count = criteriaCounts[node.code] ?? 0;
        if (count === 0 && !isSelected) return null;
        return (
          <button
            key={node.code}
            onClick={(e) => {
              const isMulti = e.metaKey || e.ctrlKey;
              if (isMulti) {
                setSelectedCriteria(prev => { const next = new Set(prev); if (next.has(node.code)) next.delete(node.code); else next.add(node.code); return next; });
              } else {
                setSelectedCriteria(prev => (prev.size === 1 && prev.has(node.code)) ? new Set() : new Set([node.code]));
              }
              if (node.children.length > 0) {
                setExpandedCriteria(prev => { const next = new Set(prev); if (next.has(node.code)) next.delete(node.code); else next.add(node.code); return next; });
              }
            }}
            onMouseEnter={hoverEnter(`criteria:${node.code}`, matchCriterion(node.code))}
            className={chartControlClass(isSelected, "bg-indigo-500 text-white border-indigo-500")}
            title={node.label}
          >
            {node.code} <span className={isSelected ? "text-white/80" : "text-zinc-400 dark:text-zinc-500"}>{count.toLocaleString()} · {criteriaTotal > 0 ? Math.round((count / criteriaTotal) * 100) : 0}%</span>
          </button>
        );
      })}
    </div>
  );

  // Recursively renders a level and, for every node in it that's currently expanded,
  // that node's children level right after — so any number of branches (at any depth)
  // can be open simultaneously, not just one linear drill path.
  const renderCriteriaLevel = (nodes: CriteriaNode[], depth: number): React.ReactNode => (
    <React.Fragment>
      {renderCriteriaRow(nodes, depth)}
      {nodes.map(node => (
        expandedCriteria.has(node.code) && node.children.length > 0 ? (
          <React.Fragment key={`${node.code}-children`}>{renderCriteriaLevel(node.children, depth + 1)}</React.Fragment>
        ) : null
      ))}
    </React.Fragment>
  );

  // Criteria card (#436): top-level A-E as a bar chart, same interaction as
  // Threats/Habitat's top-level chart — a bar click both selects the code and
  // toggles that branch's membership in expandedCriteria. Deliberately NOT
  // sorted by count (unlike Threats/Habitat) — A-E is a standardized, widely
  // recognized IUCN ordering, and reshuffling it by count would work against
  // that familiarity. Deeper levels stay exactly as before: renderCriteriaLevel's
  // recursive pill rows, unchanged — the issue's "opens pills not nested bars"
  // ask was already true for Criteria beyond the top level.
  const criteriaCard = (() => {
    // code === rawCode here (CRITERIA_CATEGORIES' top-level code is already
    // the bare letter) — bare letters on the axis match Number of
    // Assessments' bare short labels so the two charts' bar geometry lines up
    // when they sit side by side; the full description moves to the tooltip
    // via labelFormatter below instead of living on the axis.
    // Bar label: count + share of species that have criteria data (see
    // criteriaTotal) — not all in-view species, so these can sum past 100%
    // for species listed under multiple letters (e.g. B1+B2).
    const criteriaBarLabel = (count: number) =>
      `${count.toLocaleString()} (${criteriaTotal > 0 ? Math.round((count / criteriaTotal) * 100) : 0}%)`;
    const criteriaBarData: DrilldownBarDatum[] = CRITERIA_CATEGORIES
      .map(({ code }) => ({ code, rawCode: code, count: criteriaCounts[code] ?? 0, label: criteriaBarLabel(criteriaCounts[code] ?? 0) }))
      .filter(d => d.count > 0 || selectedCriteria.has(d.rawCode));
    // A top-level letter counts as "selected" (and so isn't muted) if it OR
    // any of its selected descendants (e.g. "B1b" under "B") is selected.
    const selectedCriteriaCodes = new Set(
      CRITERIA_CATEGORIES.filter(c =>
        Array.from(selectedCriteria).some(sel => sel === c.code || sel.startsWith(c.code))
      ).map(c => c.code)
    );
    const loading = speciesLoading && assessedSpecies.length === 0;
    const renderCriteriaPills = (rawCode: string) => {
      const node = CRITERIA_CATEGORIES.find(n => n.code === rawCode);
      if (!node) return null;
      return <div className="pb-1">{renderCriteriaLevel(node.children, 1)}</div>;
    };
    return (
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col">
        <div className="flex items-center justify-between mb-1 min-h-[24px]">
          <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Assessment Criteria</span>
        </div>
        {loading ? (
          <div style={{ height: 90 }} className="flex items-center justify-center"><Spinner className="h-4 w-4" /></div>
        ) : isSingleSpecies && singleSpecies ? (
          <div style={{ height: 120 }} className="flex items-center justify-center text-center">
            {singleSpecies.criteria ? (
              <span className="text-3xl font-bold text-zinc-900 dark:text-zinc-100 break-words">{singleSpecies.criteria}</span>
            ) : (
              <span className={SINGLE_EMPTY}>No criteria listed</span>
            )}
          </div>
        ) : criteriaBarData.length > 0 ? (
          renderInlineDrilldown(
            criteriaBarData,
            (rawCode) => expandedCriteria.has(rawCode),
            renderCriteriaPills,
            {
              dataKey: "code",
              selectedItems: selectedCriteriaCodes,
              onBarClick: (data: { payload?: { code?: string } }, event: React.MouseEvent) => {
                const code = data.payload?.code;
                if (!code) return;
                const isMulti = event.metaKey || event.ctrlKey;
                if (isMulti) {
                  setSelectedCriteria(prev => { const next = new Set(prev); if (next.has(code)) next.delete(code); else next.add(code); return next; });
                } else {
                  setSelectedCriteria(prev => (prev.size === 1 && prev.has(code)) ? new Set() : new Set([code]));
                }
                const node = CRITERIA_CATEGORIES.find(n => n.code === code);
                if (node && node.children.length > 0) {
                  setExpandedCriteria(prev => { const next = new Set(prev); if (next.has(code)) next.delete(code); else next.add(code); return next; });
                }
              },
              onBarHover: barHover("criteria", matchCriterion),
              barColor: "#6366f1",
              yAxisWidth: 42,
              rightMargin: 85,
              labelFormatter: (code: string) => CRITERIA_CATEGORIES.find(c => c.code === code)?.label ?? code,
            },
            32
          )
        ) : (
          <div style={{ height: 90 }} className="flex items-center justify-center"><span className="text-sm text-zinc-400 dark:text-zinc-500">No criteria data</span></div>
        )}
      </div>
    );
  })();

  const triageTitle = isNewAssessments ? "First Assessment Triage" : "Reassessment Triage";
  /** Is the triage's data still on its way (its plot shows a spinner)? */
  const triageLoading = summaryTriage ? !homeAllSpecies : speciesLoading && assessedSpecies.length === 0;
  // ── Reassessment Triage: shared between its inline card (narrow screens,
  // bottom of More Filters) and the ever-present sidebar (xl and up). Only one
  // is mounted at a time, so the ~175k-dot canvas is never drawn twice.
  const triageHeader = (
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mb-1">
      <div className="min-w-0">
        <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{triageTitle}</span>
        <span className="ml-2 text-[11px] text-zinc-500 dark:text-zinc-400">Drag to select · click a dot to show it in the table</span>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {triageHelp()}
        {priorityBox && (
          <button type="button" onClick={clearTriage}
            className={`inline-flex items-center gap-1 ${chartControlClass(true, "bg-zinc-800 text-white border-zinc-800 dark:bg-zinc-200 dark:text-zinc-900 dark:border-zinc-200")}`}>
            {priorityInBox.toLocaleString()} species selected <span aria-hidden>×</span>
          </button>
        )}
        {triageZoomButtons()}
        <button type="button" onClick={() => setTriageExpanded(true)} title={`Expand ${triageTitle}`} aria-label={`Expand ${triageTitle}`}
          className="w-7 h-7 inline-flex items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-800 dark:hover:text-zinc-100">
          <LuMaximize2 aria-hidden size={14} />
        </button>
      </div>
    </div>
  );
  // The chart itself, per view: the reassessment triage (years since last
  // assessed × a GBIF metric, coloured by category, with the needs-updating
  // line) or the first-assessment triage (years since described × total GBIF
  // records, one colour, no reference line).
  // In the expanded overlay (inOverlay): a touch drag draws a box, and a
  // dot's plain click closes the overlay, so the table it opens is in view.
  const triageDotClick = (inOverlay: boolean) => inOverlay
    ? (key: string, added?: boolean) => { if (!added) setTriageExpanded(false); openSpeciesFromScatter(key, added); }
    : openSpeciesFromScatter;
  const renderTriageScatter = (fill: boolean, inOverlay = false) => isNewAssessments ? (
    <PriorityScatter
      fill={fill}
      points={nePoints}
      colors={NE_TRIAGE_COLORS}
      xTitle="Years since described"
      refLine={null}
      yAxis={
        <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
          GBIF records:
          <select aria-label="Which GBIF records the scatter's y axis counts" value={neTriageMode} className={CHART_SELECT_CLASS} style={FIT_CONTENT}
            onChange={(e) => changeNeTriageMode(e.target.value as GbifRecordMode)}>
            {GBIF_RECORD_MODES.map((m) => <option key={m} value={m}>{m === "all" ? "all records" : "georeferenced only"}</option>)}
          </select>
        </span>
      }
      box={priorityBox}
      highlight={triageHighlight}
      onBoxChange={onTriageBoxChange}
      onPointClick={triageDotClick(inOverlay)}
      touchSelect={inOverlay}
      selectedKey={selectedSpeciesKey}
      yScale="log"
      zoom={triageZoom}
      emptyNote={triageEmptyNote()}
      maxYears={neExtent.maxYears}
      fullMaxYears={neExtent.fullMaxYears}
      olderShown={triageAllYears && neExtent.trimmed}
      onShowOlder={() => setTriageAllYearsState(triageAllYearsCtx)}
      onFitOlder={() => setTriageAllYearsState(null)}
      maxValue={neExtent.maxValue}
    />
  ) : (
    <PriorityScatter
      fill={fill}
      points={priorityPoints}
      colors={CATEGORY_COLORS}
      showNewRecords={showNewCounts}
      rows={triagePageRowsCounted}
      // Right of the title row: a categorical axis' pager, or the GBIF axis'
      // metric and record pickers.
      yAxisRight={triageRowData ? triageRowPager() : (
        <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
          {showNewCounts ? (
            <select aria-label="Which GBIF metric the scatter's y axis shows" value={gbifKeyParts(priorityKey).metric} className={CHART_SELECT_CLASS} style={FIT_CONTENT}
              onChange={(e) => changePriorityKey(`${e.target.value as GbifMetric}.${gbifKeyParts(priorityKey).mode}`)}>
              {GBIF_METRICS.map((m) => <option key={m} value={m}>{TRIAGE_METRIC_LABEL[m]}</option>)}
            </select>
          ) : (
            // Region scope: Total only (see priorityKey), so no metric to pick.
            <span>{TRIAGE_METRIC_LABEL.total}</span>
          )}
          <select aria-label="Which GBIF records the scatter's y axis counts" value={gbifKeyParts(priorityKey).mode} className={CHART_SELECT_CLASS} style={FIT_CONTENT}
            onChange={(e) => changePriorityKey(`${gbifKeyParts(priorityKey).metric}.${e.target.value as GbifRecordMode}`)}>
            {GBIF_RECORD_MODES.map((m) => <option key={m} value={m}>{m === "all" ? "all records" : "georeferenced only"}</option>)}
          </select>
        </span>
      )}
      onRowClick={triageFacet ? onTriageRowClick : undefined}
      rowActive={triageFacet ? (key) => triageFacet.selected.has(key) : undefined}
      yAxis={
        // The y axis title is its controls, read as a phrase, above the
        // plot: "[GBIF records ▾]: [New since assessment ▾] [all records ▾]",
        // or "[Assessor ▾] 1–20 of 1,234 ‹ ›", each select sized to its
        // chosen option where the browser supports it.
        <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
          <select aria-label="What the scatter's y axis shows" value={triageGroupOn ?? "gbif"} className={CHART_SELECT_CLASS} style={FIT_CONTENT}
            onChange={(e) => changeTriageGroup(e.target.value as TriageGroup | "gbif")}>
            <option value="gbif">GBIF records</option>
            {TRIAGE_GROUPS.map((g) => <option key={g} value={g}>{TRIAGE_GROUP_LABEL[g]}</option>)}
          </select>
          {triageRowData && triageGroupOn ? (
            <>
              <input type="search" value={triageRowSearch} onChange={(e) => setTriageRowSearch(e.target.value)}
                placeholder={`Search ${TRIAGE_GROUP_NOUN[triageGroupOn]}…`}
                aria-label={`Search the triage's ${TRIAGE_GROUP_NOUN[triageGroupOn]}`}
                className="w-28 px-1.5 py-0.5 text-[11px] rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-zinc-400" />
            </>
          ) : null}
        </span>
      }
      box={priorityBox}
      highlight={triageHighlight}
      onBoxChange={onTriageBoxChange}
      onPointClick={triageDotClick(inOverlay)}
      touchSelect={inOverlay}
      selectedKey={selectedSpeciesKey}
      yScale={triageScale}
      zoom={triageZoom}
      emptyNote={triageEmptyNote()}
      maxYears={priorityExtent.maxYears}
      fullMaxYears={priorityExtent.fullMaxYears}
      olderShown={triageAllYears && priorityExtent.trimmed}
      onShowOlder={() => setTriageAllYearsState(triageAllYearsCtx)}
      onFitOlder={() => setTriageAllYearsState(null)}
      maxValue={priorityExtent.maxValue}
    />
  );
  // Beside a taxon's section (wideTaxonLayout: a taxon selected, not a scope
  // layout or a single species), in either view, each with its own chart; and
  // on the home summary, so it's always to hand. Home has no species table for
  // it to filter, so there anything that filters (a box, a legend entry, the
  // shortcut) moves to All Species, the panel staying open beside it; a dot
  // opens in its own group (see openSpeciesFromScatter). In Awaiting 1st Assessment, home's panel offers the groups instead
  // (all not-evaluated species are too many to load at once).
  const triageSidebarShown = summaryTriage || (wideTaxonLayout && (showPriority || isNewAssessments));
  const homeNeTriage = summaryTriage && isNewAssessments;
  /** On home, move to All Species before a triage action filters the page. */
  // On the Country view, to All Species in its countries (as a taxon row's click does).
  const triageLeaveHome = () => {
    if (!onHome && !onCountryView) return;
    // Keep the axis it was used on: home's default (GBIF records) isn't a
    // taxon's, so pin it rather than have the view switch under the box.
    if (triageGroup === undefined && !isNewAssessments) setTriageAxis({ group: triageDefaultGroup });
    if (onHome) setSelectedTaxa(new Set(["all"]));
    else exitLayoutModeForTaxon("all", "country");
  };
  // The rows a box last set on a categorical axis, so Clear takes off just
  // those (not values picked in, say, the Assessors chart). Not in the URL:
  // after a reload they're ordinary filter chips.
  const [triageBoxRows, setTriageBoxRows] = useState<{ group: TriageGroup; keys: string[] } | null>(null);
  /** The ranges a box sets (month ranges, GBIF value ranges), as opposed to a chart's years and bands. */
  const triageRangeTokens = !isNewAssessments && (
    [...selectedAssessmentYears].some((v) => parseAssessmentRange(v))
    || (!triageFacet && [...gbifRanges[priorityKey]].some((v) => parseGbifValueRange(v))));
  const triageBoxRowsOn = !!triageFacet && triageBoxRows?.group === triageFacet.group
    && triageBoxRows.keys.some((k) => triageFacet.selected.has(k));
  // The legend's hover preview clears a beat after the pointer leaves the
  // pills (so the gap between two doesn't flash the plot): its timer.
  const legendClearTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelLegendPreviewClear = () => { if (legendClearTimer.current) { clearTimeout(legendClearTimer.current); legendClearTimer.current = null; } };
  const clearLegendPreviewSoon = () => {
    if (legendClearTimer.current) return;
    legendClearTimer.current = setTimeout(() => { legendClearTimer.current = null; previewOnTriage(null); }, 80);
  };
  /** Anything Clear would take off: a selection, or what a box set (its ranges, its rows). */
  const triageHasSelection = isNewAssessments ? !!priorityBox : !!triageSelectionEff || triageRangeTokens || triageBoxRowsOn;
  // Esc clears it while the pointer is over the panel (elsewhere Esc closes
  // popovers, and the page has no single focus to tie it to).
  const triagePointerInRef = useRef(false);
  const clearTriageRef = useRef<() => void>(() => {});
  useEffect(() => { clearTriageRef.current = clearTriage; });
  // Expanded, Esc closes the overlay instead.
  useEffect(() => {
    if (!triageExpanded) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setTriageExpanded(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [triageExpanded]);
  useEffect(() => {
    if (!triageHoverOn || !triageHasSelection || triageExpanded) return; // the sidebar is open
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !triagePointerInRef.current) return;
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select")) return;
      clearTriageRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [triageHoverOn, triageHasSelection, triageExpanded]);
  // Clear the triage: its selection, and what boxes set: the month and
  // GBIF value ranges, and the rows. Years and bands picked on the other
  // charts, and rows picked elsewhere, stay.
  /** The category legend, each entry a filter (the Conservation Status
   *  chart's handler): the sidebar's, the overlay's and the inline card's.
   *  A pill's hover previews its species on the plot; off the pills it clears. */
  function triageCategoryLegend() {
    return (
        <div className="mt-2 flex items-start gap-1 text-[11px]" role="group" aria-label="Dot colour: Red List category. Click to filter."
          // Off a pill (the label, the space beside them, or out of the
          // legend) the preview clears after a beat; a pill's hover cancels
          // that, so crossing the 2px gap between two doesn't flash the plot.
          onMouseMove={(e) => { if (!(e.target as HTMLElement).closest("button")) clearLegendPreviewSoon(); }}
          onMouseLeave={() => { cancelLegendPreviewClear(); previewOnTriage(null); }}>
          {/* "Filter" a column of its own, the entries wrapping beside it, so
              one on a second line starts under the first, not under the label. */}
          <span className="shrink-0 leading-[20px] text-zinc-400 dark:text-zinc-500">Filter</span>
          <div className="flex flex-wrap gap-x-0.5 gap-y-0.5">
          {triageLegend.map((c) => {
            const active = selectedCategories.has(c);
            const dimmed = selectedCategories.size > 0 && !active;
            return (
              <button key={c} type="button" aria-pressed={active}
                onClick={(e) => { triageLeaveHome(); handleCategoryClick({ payload: { code: c } }, e); }}
                onMouseEnter={() => { cancelLegendPreviewClear(); previewOnTriage(`category:${c}`, (s) => s.category === c); }}
                title={`Show only ${c} · ⌘/Ctrl-click to add or remove`}
                // Pills, so they read as the buttons (filters) they are, not a key.
                className={`inline-flex items-center gap-1 px-1 py-px rounded-full border cursor-pointer transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800 ${active ? "border-zinc-400 dark:border-zinc-500 bg-zinc-100 dark:bg-zinc-800 font-semibold text-zinc-900 dark:text-zinc-100" : "border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400"} ${dimmed ? "opacity-40" : ""}`}>
                <span className="w-2 h-2 rounded-full" style={{ background: CATEGORY_COLORS[c] }} />{c}
              </button>
            );
          })}
          {/* The dashed line's key, an entry like the categories (and, like
              them, a filter: the dashboard's "10+ yrs old", the Years chart's button). */}
          {!isNewAssessments && (
            <button type="button" aria-pressed={isOutdatedSelected}
              onClick={() => { triageLeaveHome(); handleOutdatedClick(); }}
              onMouseEnter={() => { cancelLegendPreviewClear(); previewOnTriage("outdated", (s) => !!s.assessment_date && isOutdated(s.assessment_date, dataAsOf)); }}
              title="Right of the dashed line: assessed 10+ years ago, the Red List's needs-updating threshold. Click to show only these."
              className={`inline-flex items-center gap-1 px-1 py-px rounded-full border cursor-pointer transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800 ${isOutdatedSelected ? "border-zinc-400 dark:border-zinc-500 bg-zinc-100 dark:bg-zinc-800 font-semibold text-zinc-900 dark:text-zinc-100" : "border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400"} ${!isOutdatedSelected && exactFilters.outdated ? "opacity-40" : ""}`}>
              {/* The plot's dashed red line, drawn bold enough to read as a key. */}
              <svg aria-hidden width="4" height="13" className="shrink-0 text-red-600 dark:text-red-400">
                <line x1="2" y1="0.5" x2="2" y2="12.5" stroke="currentColor" strokeWidth="2" strokeDasharray="3 2" />
              </svg>Needs updating (10+ yrs)
            </button>
          )}
          </div>
        </div>
    );
  }
  // (A declaration, so the triage's header above can use it.)
  function clearTriage() {
    setTriageSelection(null);
    if (isNewAssessments) return;
    setSelectedAssessmentYears((prev) => new Set([...prev].filter((v) => !parseAssessmentRange(v))));
    if (!triageFacet) setGbifRanges(priorityKey, (prev: Set<string>) => new Set([...prev].filter((v) => !parseGbifValueRange(v))));
    else if (triageBoxRows?.group === triageFacet.group) {
      const drop = new Set(triageBoxRows.keys);
      triageFacet.set((prev: Set<string>) => new Set([...prev].filter((k) => !drop.has(k))));
    }
    setTriageBoxRows(null);
    setTriageZoomState(null);
  }
  /** Zoom to the box: its span on each axis, a little wider; one unbounded
   *  on an axis (a filter on the other alone) leaves that axis whole. On a
   *  categorical axis, the years only. Up to the oldest pinned dots, so a box
   *  dragged to the edge shows them where they are. */
  function triageZoomIn() {
    const rects = priorityBox?.rects ?? [];
    if (!rects.length) return;
    // On a categorical axis, the rows picked (those the box covers) alone.
    const rows = triageFacet && triageRowData && triageFacet.selected.size > 0
      ? triageRowData.rows.filter((r) => triageFacet.picked(r.key)).map((r) => r.key) : [];
    triageZoomTo(rects, rows.length ? rows : null);
  }
  /** Zoom to boxes (and, on a categorical axis, to rows): the magnifier's
   *  zoom, and the one a drawn box or a row's click makes by itself. */
  function triageZoomTo(rects: readonly TriageRect[], rows: string[] | null) {
    if (!rects.length) return;
    const extent = isNewAssessments ? neExtent : priorityExtent;
    const xFull = Math.max(extent.fullMaxYears, Math.max(10, Math.ceil(extent.maxYears + 0.25)));
    let x0 = Math.max(0, Math.min(...rects.map((r) => r.x0)));
    let x1 = Math.min(xFull + 0.5, Math.max(...rects.map((r) => r.x1)));
    const xPad = Math.max(0.5, (x1 - x0) * 0.08);
    x0 = Math.max(0, x0 - xPad); x1 = Math.min(xFull + 0.5, x1 + xPad);
    const zoom: TriageZoom & { rows?: string[] } = { x0, x1: Math.max(x1, x0 + 1) };
    // Every year (a row's click): leave the x axis whole, as unzoomed.
    if (rects.every((r) => r.x0 <= 0 && r.x1 >= 1e5)) zoom.xFull = true;
    if (triageFacet && rows?.length) zoom.rows = rows;
    if (!triageFacet) {
      const pct = !isNewAssessments && triageScale === "pct";
      const yFull = pct ? 100 : Math.max(1, Math.ceil(toPlotY(extent.maxValue, "log")));
      const lo = Math.min(...rects.map((r) => r.y0)), hi = Math.max(...rects.map((r) => r.y1));
      if (lo > 0.01 || hi < yFull - 0.01) {
        const yPad = Math.max(pct ? 2 : 0.15, (Math.min(hi, yFull) - Math.max(lo, 0)) * 0.08);
        const y0 = Math.max(pct ? -2 : -0.15, Math.max(lo, 0) - yPad), y1 = Math.min(yFull, Math.min(hi, yFull) + yPad);
        zoom.y0 = y0; zoom.y1 = Math.max(y1, y0 + (pct ? 5 : 0.5));
      }
    }
    setTriageZoomState({ ctx: triageZoomCtx, zoom });
  }
  /** A categorical axis' pager, at the title row's right: "‹ 1–10 of 159 ›". */
  function triageRowPager() {
    if (!triageRowData || !triageGroupOn || !triageRowsShown) return null;
    const n = triageRowsShown.length;
    const noun = (n === 1 ? TRIAGE_GROUP_NOUN_ONE : TRIAGE_GROUP_NOUN)[triageGroupOn];
    const text = n === 0 ? (triageRowSearch.trim() ? "No matches" : `No ${TRIAGE_GROUP_NOUN[triageGroupOn]}`)
      : triageRowPageCount > 1
        ? `${(triageRowPage * triageRowsPerPage + 1).toLocaleString()}–${Math.min((triageRowPage + 1) * triageRowsPerPage, n).toLocaleString()} of ${n.toLocaleString()}`
        : triageRowSearch.trim() ? `${n.toLocaleString()} ${n === 1 ? "match" : "matches"}` : `${n.toLocaleString()} ${noun}`;
    const arrow = "w-7 h-6 inline-flex items-center justify-center rounded text-sm text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-30 disabled:hover:bg-transparent";
    return (
      <div className="flex items-center gap-0.5 text-[11px] text-zinc-500 dark:text-zinc-400"
        title={`Rows: the ${TRIAGE_GROUP_NOUN[triageGroupOn]} of the species plotted, most species first. Click a name to filter and zoom to it.`}>
        {triageRowPageCount > 1 && (
          <button type="button" aria-label="Previous rows" disabled={triageRowPage === 0} onClick={() => setTriageRowPage(triageRowPage - 1)} className={arrow}>‹</button>
        )}
        <span className="tabular-nums">{text}</span>
        {triageRowPageCount > 1 && (
          <button type="button" aria-label="Next rows" disabled={triageRowPage >= triageRowPageCount - 1} onClick={() => setTriageRowPage(triageRowPage + 1)} className={arrow}>›</button>
        )}
      </div>
    );
  }
  /** A "?" with every gesture, always to hand (the header's hints give way
   *  to the selection). A <details> popover: no state, closes on a second click. */
  function triageHelp() {
    const rows = !!triageFacet;
    const items: [string, string][] = [
      ["Drag", rows ? "select the rows you cover (their middles) over those years" : "select a box: it sets the year and GBIF record filters"],
      ["\u2318/Ctrl-drag", "add another box"],
      ["Click a dot", "show it in the species table"],
      ["\u2318/Ctrl-click a dot", "take it out of the selection (or back in)"],
      ...(rows ? [["Click a name", "filter the page to it (\u2318/Ctrl to add)"] as [string, string]] : []),
      ["Zoom in / out", "the magnifiers zoom to the box, and back"],
      ["Clear / Esc", "clear what the box set"],
      ["Expand", "a larger view (full screen on a phone)"],
    ];
    return (
      <details className="relative">
        <summary aria-label="How to use the triage" title="How to use the triage"
          className="list-none [&::-webkit-details-marker]:hidden shrink-0 w-7 h-7 inline-flex items-center justify-center rounded-md text-sm font-semibold text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-800 dark:hover:text-zinc-100 cursor-pointer select-none">
          ?
        </summary>
        <div className="absolute right-0 top-8 z-40 w-72 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-lg p-3 text-xs text-zinc-700 dark:text-zinc-300">
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
            {items.map(([k, v]) => (
              <React.Fragment key={k}><dt className="font-semibold whitespace-nowrap text-zinc-900 dark:text-zinc-100">{k}</dt><dd>{v}</dd></React.Fragment>
            ))}
          </dl>
        </div>
      </details>
    );
  }
  /** Over an empty plot: say so, and offer to clear what the triage set. */
  function triageEmptyNote() {
    return (
      <>
        <span>No species match the current filters.</span>
        {triageHasSelection && (
          <button type="button" onClick={clearTriage}
            className="px-2 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800">
            Clear the triage&apos;s selection
          </button>
        )}
      </>
    );
  }
  /** The zoom buttons: to the box, and back out. (A declaration, so the
   *  triage's header above can use it.) */
  function triageZoomButtons() {
    return (
    <>
      {triageCanZoom && (
        <button type="button" onClick={triageZoomIn} aria-label="Zoom to the box" title="Zoom to the box"
          className="shrink-0 w-7 h-7 inline-flex items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-800 dark:hover:text-zinc-100">
          <LuZoomIn aria-hidden size={15} />
        </button>
      )}
      {triageZoom && (
        // Icon-only like its neighbours (the header is narrow); highlighted while zoomed.
        <button type="button" onClick={() => setTriageZoomState(null)} aria-label="Reset zoom" title="Reset zoom"
          className="shrink-0 w-7 h-7 inline-flex items-center justify-center rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-200 dark:hover:bg-zinc-700">
          <LuZoomOut aria-hidden size={15} />
        </button>
      )}
    </>
    );
  }
  const onTriageBoxChange = (sel: TriageSelection | null, opts?: { add: boolean }) => {
    if (isNewAssessments) { if (sel) triageLeaveHome(); setTriageSelection(sel); return; }
    // A click off the dots: only the dots ⌘-clicked in or out go (a near miss
    // on a dot mustn't take filters, set here or on other charts, with it).
    if (!sel) { setTriageSelection(null); return; }
    triageLeaveHome();
    if (opts) {
      // A box just drawn sets filters, each to the box's span on its axis:
      // the Assessment Year filter to the months across it, and the GBIF
      // selection it plots to the values up it, or on a categorical axis the
      // field's own filter to its rows. A span across a whole axis sets
      // nothing there. ⌘/Ctrl adds to the filters already there (so two boxes
      // select every span of one with every span of the other).
      const r = sel.rects[sel.rects.length - 1];
      const add = opts.add;
      const merge = (token: string) => (prev: Set<string>) => (add ? new Set([...prev, token]) : new Set([token]));
      // A box across a whole axis replaces the earlier box's range there (not a chart's picks).
      const dropRanges = (isRange: (v: string) => unknown) => (prev: Set<string>) => new Set([...prev].filter((v) => !isRange(v)));
      if (r.x0 <= 0.05 && r.x1 >= priorityExtent.fullMaxYears) { if (!add) setSelectedAssessmentYears(dropRanges(parseAssessmentRange)); }
      else setSelectedAssessmentYears(merge(assessmentRangeForYearsAgo(r.x0, r.x1)));
      if (r.rows && triageFacet) {
        const rows = r.rows;
        triageFacet.set((prev: Set<string>) => {
          const sameKind = [...prev].every((k) => rows.every((row) => isFaoCode(k) === isFaoCode(row)));
          return add && sameKind ? new Set([...prev, ...rows]) : new Set(rows);
        });
        setTriageBoxRows((prev) => ({
          group: triageFacet.group,
          keys: add && prev?.group === triageFacet.group ? [...new Set([...prev.keys, ...rows])] : rows,
        }));
      } else if (!triageFacet) {
        const metric = gbifKeyParts(priorityKey).metric;
        const top = triageScale === "pct" ? 100 : toPlotY(priorityExtent.maxValue, "log");
        if (r.y0 <= 0 && r.y1 >= top) { if (!add) setGbifRanges(priorityKey, dropRanges(parseGbifValueRange)); }
        else {
          const value = (y: number) => (triageScale === "pct" ? y : 10 ** y - 1);
          setGbifRanges(priorityKey, merge(gbifValueRangeToken(value(r.y0), value(r.y1), metric)));
        }
      }
      // A plain box zooms to itself (Reset zoom or Clear to see the rest); a
      // ⌘-added one keeps the zoom, so you can go on adding in it.
      if (!add) triageZoomTo([r], r.rows ?? null);
      const picks = { rects: [], add: add ? sel.add : [], del: add ? sel.del : [] };
      setTriageSelection(picks.add.length || picks.del.length ? picks : null);
      return;
    }
    // A dot ⌘-clicked in or out. Under the box's filters only taking dots out
    // (or back in) can work: the filters AND, so one outside them can't be added.
    const next = { rects: [], add: triageRangesActive ? [] : sel.add, del: sel.del };
    setTriageSelection(next.add.length || next.del.length ? next : null);
  };
  /** A first-assessment triage box in words, for its chip: its fields and
   *  limits rather than plot units ("described 1950–1990 · 99–10K records").
   *  (The reassessment triage's boxes become ordinary filter chips instead.) */
  const triageRectLabel = (r: TriageRect): string => {
    const count = (y: number) => compactCount(Math.max(0, Math.round(10 ** y - 1)));
    return `described ${triageAsOfYear - Math.round(r.x1)}–${triageAsOfYear - Math.max(0, Math.round(r.x0))} · ${count(r.y0)}–${count(r.y1)} records`;
  };
  /** Drop one triage box (a chip's ×), or the ⌘-clicked picks; nothing left clears the selection. */
  const removeTriagePart = (part: { rect: number } | "add" | "del") => {
    if (!triageSelection) return;
    const next = {
      rects: typeof part === "object" ? triageSelection.rects.filter((_, i) => i !== part.rect) : triageSelection.rects,
      add: part === "add" ? [] : triageSelection.add,
      del: part === "del" ? [] : triageSelection.del,
    };
    setTriageSelection(next.rects.length || next.add.length ? next : null);
  };
  /** A categorical axis' row label: filter the page to that value, through
   *  the axis' own filter (⌘/Ctrl: add or remove it). Countries and FAO
   *  areas share the places filter, which holds one kind at a time. */
  // A row's click is a box over that row, every year: it filters to it and
  // zooms to it (⌘/Ctrl: adds it to, or takes it from, the rows picked and
  // the zoom). Clicking the only row picked again clears it, and the zoom.
  const onTriageRowClick = (key: string, multi: boolean) => {
    if (!triageFacet) return;
    triageLeaveHome();
    const prev = triageFacet.selected;
    const sameKind = [...prev].every((k) => isFaoCode(k) === isFaoCode(key));
    let next: Set<string>;
    if (multi && sameKind) { next = new Set(prev); if (next.has(key)) next.delete(key); else next.add(key); }
    else next = prev.size === 1 && prev.has(key) ? new Set<string>() : new Set([key]);
    triageFacet.set(next);
    // Like a box's rows: Clear (and Esc) take them off again.
    setTriageBoxRows(next.size ? { group: triageFacet.group, keys: [...next] } : null);
    if (next.size === 0) { setTriageZoomState(null); return; }
    // To the picked rows and the years their species span (their assessments' ages).
    const rows = [...next];
    let lo = Infinity, hi = -Infinity;
    for (const e of triageRowData?.eligible ?? []) {
      if (e.keys.some((k) => next.has(k))) { lo = Math.min(lo, e.years); hi = Math.max(hi, e.years); }
    }
    const span = lo <= hi ? [{ x0: lo, x1: hi, y0: 0, y1: 0 }] : [{ x0: -1, x1: 1e6, y0: -1e6, y1: 1e6 }];
    if (!multi || triageZoom) triageZoomTo(span, rows);
  };
  /** The page makes room for the open sidebar (see the data-triage-column
   *  marker). The collapsed rail needs none: it sits in the page's own right
   *  margin, so entering a taxon doesn't move the page. */
  const triageSidebarOpen = triageSidebarShown && !triageSidebarCollapsed;
  // Where the rail and panel sit. On home and the Country view, the summary
  // content's height (in a stretched grid cell, so the panel never makes the
  // row taller): the page doesn't grow for it. That is capped at the
  // viewport's, sticky, for a table taller than the window (SSC groups,
  // Table 1a), so the panel stays in view beside it as in a taxon. Until
  // measured, the cell's height. Elsewhere the viewport's height, sticky, like
  // a docked panel beside the long page.
  // Sticky only when capped: a shorter panel's cell also holds the caption
  // below the table, so a sticky panel would drift down against the table.
  const summaryCapped = summaryTriage && summaryBox != null && summaryBox.height > viewportHeight - 32;
  const triageSidebarPlace = !summaryTriage || summaryCapped ? "sticky top-4 h-[calc(100vh-2rem)]" : "absolute inset-x-0 top-0 h-full";
  const triageSidebarStyle = summaryCapped ? { marginTop: summaryBox!.top }
    : summaryTriage && summaryBox?.height ? { top: summaryBox.top, height: summaryBox.height } : undefined;
  // The plot fills the panel: home's table-high one, a taxon's viewport-high
  // one, or the overlay. While expanded, the sidebar holds a placeholder.
  const triageExpandedPlaceholder = (
    <div className="h-full min-h-[120px] flex flex-col items-center justify-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
      Expanded
      <button type="button" onClick={() => setTriageExpanded(false)}
        className="px-2 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200">
        Bring it back here
      </button>
    </div>
  );
  const triagePlot = (inOverlay: boolean) => homeNeTriage ? null : (
    <div className="flex-1 min-h-0 mt-2">
      {triageExpanded && !inOverlay ? triageExpandedPlaceholder
        : triageLoading ? (
        <div className="h-full flex flex-col items-center justify-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
          <Spinner />{summaryTriage && "Loading all species…"}
        </div>
      ) : renderTriageScatter(true, inOverlay)}
    </div>
  );
  /** The panel's contents: title, how-to or selection, its buttons, the plot
   *  and the legend. In the sidebar, or the expanded overlay (inOverlay). */
  const triagePanelBody = (inOverlay: boolean) => (
    <>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{triageTitle}</div>
            {/* How to use it; with a box, the selection in its place (same
                small text, so drawing a box shifts nothing): clear it, or go
                down to it in the table. */}
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
              {homeNeTriage ? "Pick a group to plot"
                : triageLoading ? "Loading…"
                : priorityBox ? (
                  <>
                    <span className="font-semibold text-zinc-800 dark:text-zinc-100">
                      {priorityInBox.toLocaleString()} of {triageSpeciesCount.toLocaleString()} selected
                    </span>
                    {" · "}
                    <button type="button" onClick={() => speciesTableRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
                      className="underline decoration-dotted underline-offset-2 hover:text-zinc-800 dark:hover:text-zinc-100">
                      ↓ table
                    </button>
                  </>
                ) : `${triageSpeciesCount.toLocaleString()} species plotted · drag to select`}
            </div>
          </div>
          <div className="shrink-0 flex items-center gap-1">
          {/* Clearing the selection: what a box set (its filters, and on a
              categorical axis the rows' filter), and dots ⌘-clicked out. Esc
              too, while the pointer is over the panel. */}
          {triageHelp()}
          {triageZoomButtons()}
          {triageHasSelection && (
            <button type="button" onClick={clearTriage} title="Clear the selection (Esc)"
              className="h-7 px-2 inline-flex items-center gap-1 rounded-md border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800">
              <span aria-hidden>×</span> Clear
            </button>
          )}
          {inOverlay ? (
            <button type="button" onClick={() => setTriageExpanded(false)}
              aria-label={`Close the expanded ${triageTitle}`} title="Close (Esc)"
              className="shrink-0 w-7 h-7 inline-flex items-center justify-center rounded-md text-lg leading-none text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-800 dark:hover:text-zinc-100">
              ×
            </button>
          ) : (
            <>
              {!homeNeTriage && (
                <button type="button" onClick={() => setTriageExpanded(true)}
                  aria-label={`Expand ${triageTitle}`} title={`Expand ${triageTitle}: more room to tell the dots apart`}
                  className="shrink-0 w-7 h-7 inline-flex items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-800 dark:hover:text-zinc-100">
                  <LuMaximize2 aria-hidden size={14} />
                </button>
              )}
              <button type="button" onClick={() => setTriageSidebarCollapsed(true)}
                aria-expanded={true}
                aria-label={`Hide ${triageTitle}`} title={`Hide ${triageTitle}`}
                className="shrink-0 w-7 h-7 inline-flex items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-800 dark:hover:text-zinc-100">
                <LuPanelRightClose aria-hidden size={16} />
              </button>
            </>
          )}
          </div>
        </div>
        {triagePlot(inOverlay)}
        {/* The legend, below the plot. 
            Each entry is also a filter: it drives the page's Conservation
            Status selection (same handler as that chart's bars: click to
            select one, again to clear, Cmd/Ctrl-click to add or remove), so
            the table, the other charts and these dots all follow. Unselected
            entries dim while a selection is active, as that chart's bars do. */}
        {homeNeTriage ? (
          // Awaiting 1st Assessment on home: "all" can't be loaded, so the
          // panel offers the groups. Picking one moves the page to it, the
          // panel still open, plotting it.
          <div className="mt-4 text-sm text-zinc-600 dark:text-zinc-300">
            <p>Not-evaluated species are too many to plot at once. Pick a group to see its triage:</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {TAXA.filter((g) => g.id !== "all").map((g) => (
                <button key={g.id} type="button" onClick={(e) => handleToggleTaxon(g.id, e)}
                  className="px-3 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800">
                  {g.name}
                </button>
              ))}
            </div>
          </div>
        ) : isNewAssessments ? (
          // One colour (all not evaluated), so no legend: instead, what the
          // chart can't show. Species with no year described have no place on
          // the x axis (common for plants and fungi, whose CoL records often
          // carry none).
          <div className="mt-2 text-[11px] text-zinc-500 dark:text-zinc-400">
            {neNoYear > 0
              ? `${neNoYear.toLocaleString()} more with no year described aren't shown`
              : nePoints.length > 0 ? "Every species here has a year described" : "\u00a0"}
          </div>
        ) : (
        triageCategoryLegend()
        )}

    </>
  );
  // Expanded: the panel in a large overlay. Esc or the backdrop closes it.
  // Only while the triage is on the page: a dot's click can move to a view without one.
  const triageOnPage = triageSidebarShown
    || (!triageInSidebar && (isNewAssessments ? !(isSingleSpecies && singleSpecies) : showPriority));
  const triageModal = triageExpanded && triageOnPage ? (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 sm:p-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) setTriageExpanded(false); }}>
      <div role="dialog" aria-modal="true" aria-label={triageTitle}
        onMouseEnter={() => { triagePointerInRef.current = true; }}
        onMouseLeave={() => { triagePointerInRef.current = false; }}
        // Full screen on a phone; a large card from sm up.
        className="w-full h-[100dvh] sm:w-[min(1400px,96vw)] sm:h-[min(920px,92vh)] flex flex-col bg-white dark:bg-zinc-900 sm:border border-zinc-200 dark:border-zinc-800 sm:rounded-xl shadow-2xl p-3 sm:p-4">
        {triagePanelBody(true)}
      </div>
    </div>
  ) : null;
  const triageSidebar = triageSidebarShown ? (
    triageSidebarCollapsed ? (
      // Collapsed: a slim rail in the page's triage column, styled like the
      // other cards and sticky like the open sidebar, its top level with the
      // first charts. It reads as a closed panel (the convention of editor and
      // design-tool side panels) rather than a tab on the window's edge: a
      // scatter icon and the panel's name say what opening it shows, and its
      // open-panel icon sits at the top, where the open sidebar's close-panel
      // icon is. (Panel icons rather than chevrons: a lone ‹ or › reads either
      // as "this way" or "move this way", so it looks backwards to some.)
      // It's as tall as the open sidebar, so opening or closing it changes only
      // the column's width, not its footprint (and it's a large target).
      // The whole rail is the button. A box selection still filtering the page
      // shows as a count, so a hidden filter is never invisible.
      <button type="button" onClick={() => setTriageSidebarCollapsed(false)}
        aria-expanded={false}
        aria-label={`Show ${triageTitle}${priorityBox ? ` (${priorityInBox.toLocaleString()} species selected)` : ""}`}
        title={isNewAssessments
          ? "Show First Assessment Triage: years since described against GBIF records"
          : "Show Reassessment Triage: years since assessment against GBIF records"}
        style={triageSidebarStyle}
        className={`${triageSidebarPlace} w-12 flex flex-col items-center gap-3 py-3 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-zinc-500 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800 hover:text-zinc-800 dark:hover:text-zinc-100 cursor-pointer transition-colors`}>
        <LuPanelRightOpen aria-hidden size={16} />
        <MdScatterPlot aria-hidden size={18} />
        <span className="[writing-mode:vertical-rl] rotate-180 text-sm font-semibold text-zinc-700 dark:text-zinc-200 whitespace-nowrap">{triageTitle}</span>
        {priorityBox && (
          <span className="[writing-mode:vertical-rl] rotate-180 text-[11px] font-medium px-0.5 py-1.5 rounded-md bg-zinc-800 text-white dark:bg-zinc-200 dark:text-zinc-900 whitespace-nowrap">
            {priorityInBox.toLocaleString()} selected
          </span>
        )}
      </button>
    ) : (
      // Off home: sticky, not fixed, it starts level with the page's top, then
      // stays in view while the charts and table scroll past, the viewport's
      // height, like a docked panel. On home: the summary table's height (see
      // triageSidebarPlace). The plot fills it in both.
      <aside data-triage-sidebar aria-label={triageTitle}
        onMouseEnter={() => { triagePointerInRef.current = true; }}
        onMouseLeave={() => { triagePointerInRef.current = false; }}
        style={triageSidebarStyle}
        className={`${triageSidebarPlace} flex flex-col bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4`}>
        {triagePanelBody(false)}
      </aside>
    )
  ) : null;

  return (
    // On a sidebar-wide screen, the page reaches past its right edge (-mr: the
    // triage column plus its 1rem gap) as two columns: everything at the
    // page's width, and the sticky triage sidebar (27rem, in the column
    // page.tsx reserves for it) or its rail (4rem, in the page's own right
    // margin), level with the page's top: the summary table, on home and in a
    // taxon alike, so entering a taxon never moves it. Otherwise the wrapper
    // is display: contents, leaving the flex chain below as it was.
    <div className={!triageSidebarShown ? "contents" : `${triageSidebarOpen
      ? "-mr-[27rem] grid grid-cols-[minmax(0,1fr)_26rem]"
      : "-mr-[4rem] grid grid-cols-[minmax(0,1fr)_3rem]"} gap-4 ${summaryTriage ? "items-stretch" : "items-start"}${onCountryView && !countryPicked ? " flex-1 min-h-0" : ""}`}>
    <div className="space-y-1 min-w-0 flex-1 flex flex-col min-h-0">
      {/* Always show Taxa Summary table */}
      {/* Country View's landing map is sized by a flex chain that runs from
          page.tsx's min-h-screen box, through <main>, through this component's
          root, down to TaxaSummary's own `flex-1 min-h-0` map wrapper — each
          link has to be a flex container that passes the slack down. This
          wrapper is a plain block box, so it collapsed to the
          map's intrinsic height and the landing map rendered at roughly half
          height with dead space below it. Re-join the chain here, but only for
          the landing state: once a country's picked the map lives in a 2-col
          grid whose height comes from the table beside it, and in every
          non-country layout this wrapper holds the full taxa table, which
          should keep sizing to its own content. */}
      <div ref={summaryWrapRef}
        className={layoutMode === "country" && !countryScope ? "flex-1 min-h-0 flex flex-col" : undefined}
      >
      <TaxaSummary
        gbifRecordMode={gbifRecordMode}
        onToggleTaxon={handleToggleTaxon}
        selectedTaxa={selectedTaxa}
        selectedSubgroups={selectedSubgroups}
        disableAllSpecies={isNewAssessments}
        viewMode={viewMode}
        layoutMode={layoutMode}
        onLayoutModeChange={setLayoutMode}
        countryModeContent={countryModeContent}
        countryPillsContent={countryPillsContent}
        countryScope={countryScope}
        assessmentScope={assessmentScope}
        onAssessmentScopeChange={setAssessmentScope}
        onSelectedRow={setSelectedRow}
        onHoverTaxon={hoverTaxon}
        onToggleSubgroup={(sgId) => {
          // Clicking a view root ancestor → clear subgroups to show its children.
          // If the currently-selected subgroup is an SSC group, we got here by
          // drilling out of SSC groups mode — return to that flat table instead
          // of falling through to the plain taxon tree view.
          if (selectedTaxa.has(sgId)) {
            if ([...selectedSubgroups].some(id => id.startsWith("ssc-"))) {
              returnToLayoutMode("ssc");
              return;
            }
            setSelectedSubgroups(new Set());
            return;
          }
          const wasSelected = selectedSubgroups.has(sgId);
          if (wasSelected) {
            // Already selected — no-op (TaxaSummary handles expand/collapse,
            // ancestors handle navigation)
            return;
          } else {
            // Selecting: set exactly this one subgroup
            setSelectedSubgroups(new Set([sgId]));
            // Ensure the correct view root is selected for species fetching
            const viewRoot = getViewRootForNode(sgId);
            if (viewRoot && (!selectedTaxa.has(viewRoot) || selectedTaxa.size !== 1)) {
              skipClearOnTaxaChangeRef.current = true;
              setSelectedTaxa(new Set([viewRoot]));
            }
          }
        }}
        onNavigateToSubgroup={(taxonId, subgroupId) => {
          // Navigate directly to a taxon + subgroup atomically (avoids clearAllFilters race,
          // and pushes a single history entry so one back-press undoes the whole navigation —
          // including exiting Table 1a/SSC groups mode, which this also clears)
          skipClearOnTaxaChangeRef.current = true;
          navigateToTaxonSubgroup(taxonId, subgroupId);
        }}
      />
      </div>
      {/* Error state */}
      {error && (
        <div className="bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 px-6 py-4 rounded-lg">
          <p className="font-medium">Failed to load {isNewAssessments ? "" : "Red List "}data</p>
          <p className="text-sm mt-1">{error}</p>
        </div>
      )}

      {/* Triage column: while the sidebar is open, page.tsx keeps the page at
          its usual width and reserves a 27rem column to its right for it,
          centring the two together. Collapsed, nothing is reserved: the rail
          sits in the page's right margin and the page stays where it always
          is. Awaiting 1st Assessment has no triage, so the page recentres. */}
      {triageSidebarOpen && <span data-triage-column="open" hidden />}

      {/* Wide view-mode toggle, directly above the filter charts it switches.
          Same visibility as the charts block below, and outside its "too large"
          branch so you can still switch back from that prompt. */}
      {/* Not for a searched species: its own header below says who it is, and the
          taxon's counts and view toggle describe the group, not it. */}
      {onViewModeChange && selectedTaxa.size > 0 && !isScopeLayout(layoutMode) && !(urlSpecies != null && (isSingleSpecies || speciesLoading)) && (() => {
        // One taxon selected but its row not reported yet (fresh load): hold
        // the header card's place with a placeholder rather than showing the
        // bare bar and swapping the card in. Gives up once the species list is
        // in, for a selection the summary table never reports a row for.
        const singleSelection = selectedSubgroups.size === 1 || (selectedSubgroups.size === 0 && selectedTaxa.size === 1);
        const rowPending = !selectedRow && singleSelection && !speciesListFetched;
        const inCard = !!selectedRow || rowPending;
        const toggle = (
          // A raised card on a recessed track: the chosen view is a white card,
          // the other sinks into the grey track. At this size an inverted
          // (solid black) fill outweighed the page, so selection is elevation,
          // border and full-contrast text instead. Small switches keep the fill.
          <div role="tablist" aria-label="View" className={`flex gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800/70 text-sm ${inCard ? "w-full md:w-[33rem] shrink-0" : ""}`}>
            {([
              ["reassessments", "Species Assessed", selectedRow?.assessed],
              ["new-assessments", "Awaiting 1st Assessment", selectedRow?.notEvaluated],
            ] as const).filter(([mode]) => !(assessmentScope && mode === "new-assessments")).map(([mode, label, count]) => (
              <button
                key={mode}
                type="button"
                role="tab"
                aria-selected={viewMode === mode}
                onClick={() => onViewModeChange(mode)}
                className={`flex-1 px-3 py-1.5 rounded-lg border transition-colors ${
                  viewMode === mode
                    ? "bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700 shadow-sm text-zinc-900 dark:text-zinc-100"
                    : "border-transparent text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-zinc-700/50 hover:text-zinc-700 dark:hover:text-zinc-200"
                }`}
              >
                {/* Card-style: a small header, the count big underneath (as
                    the single-species stat cards do). */}
                <span className={`flex items-center justify-center gap-1 text-xs font-medium whitespace-nowrap ${viewMode === mode ? "text-zinc-500 dark:text-zinc-400" : ""}`}>
                  {label}
                  {/* The Not Evaluated count is the CoL backbone's described
                      species minus those matched to an assessment, so it
                      depends on CoL's taxonomy. Hover tooltip (not a link or
                      button: it sits inside the tab button). */}
                  {mode === "new-assessments" && (
                    <span
                      ref={neNoteRef}
                      className="relative group/info inline-flex p-1 -m-1"
                      aria-label={NE_COUNT_NOTE}
                      // Tap opens it on touchscreens, where there's no hover.
                      // stopPropagation: the icon sits inside the tab button,
                      // so a tap must not also switch the view.
                      onClick={(e) => { e.stopPropagation(); setNeNoteOpen((o) => !o); }}
                    >
                      <FaInfoCircle size={11} className="opacity-70" aria-hidden="true" />
                      <span role="tooltip" className={`pointer-events-none absolute bottom-full right-0 mb-2 w-64 rounded-lg bg-zinc-800 dark:bg-zinc-700 px-3 py-2 text-left text-xs font-normal text-white shadow-lg ${neNoteOpen ? "opacity-100" : "opacity-0"} group-hover/info:opacity-100 transition-opacity z-50 whitespace-normal`}>
                        {NE_COUNT_NOTE}
                      </span>
                    </span>
                  )}
                </span>
                {count != null ? (
                  <span className="block text-2xl sm:text-3xl font-bold tabular-nums leading-tight">
                    {count.toLocaleString()}
                  </span>
                ) : rowPending ? (
                  // Hold the number line's height until the count arrives.
                  <span className="block text-2xl sm:text-3xl font-bold leading-tight invisible" aria-hidden="true">0</span>
                ) : null}
              </button>
            ))}
          </div>
        );
        if (rowPending) {
          return (
            <div className="mb-4 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl px-4 py-3 flex flex-col md:flex-row md:items-center gap-3">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="w-20 h-20 bg-zinc-100 dark:bg-zinc-800 rounded flex items-center justify-center flex-shrink-0">
                  <span className="inline-block animate-spin h-5 w-5 border-2 border-zinc-400 border-t-transparent rounded-full" aria-label="Loading" />
                </div>
                <div className="h-5 w-32 bg-zinc-100 dark:bg-zinc-800 rounded animate-pulse" />
              </div>
              {toggle}
            </div>
          );
        }
        // No single selected row (a multi-select) → just the toggle, full width.
        if (!selectedRow) return <div className="mb-4">{toggle}</div>;
        // Taxon header, laid out like the single-species header: photo (or the
        // taxon's icon) and name on the left, the toggle on the right.
        const rootId = parseDynamicNodeId(selectedRow.id)?.rootId ?? selectedRow.id;
        const taxonPhoto = resolveTaxonPhoto();
        const rankLine = taxonRank
          ? (selectedRow.name.startsWith(taxonRank.name) ? taxonRank.rank : <>{taxonRank.rank} <i>{taxonRank.name}</i></>)
          : null;
        return (
          <div className="mb-4 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl px-4 py-3 flex flex-col md:flex-row md:items-center gap-3">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              {taxonPhoto ? (
                <PhotoCredit
                  credit={taxonPhoto.credit}
                  className="flex-shrink-0"
                  // Same enlarged hover preview as the species header's photo.
                  onMouseEnter={(e) => showImagePreview(e.currentTarget.getBoundingClientRect(), taxonPhoto.url)}
                  onMouseLeave={hideImagePreview}
                >
                  <img src={taxonPhoto.url} alt="" className="block w-20 h-20 object-cover rounded cursor-pointer hover:ring-2 hover:ring-zinc-400" />
                </PhotoCredit>
              ) : (
                <div className="w-20 h-20 bg-zinc-100 dark:bg-zinc-800 rounded flex items-center justify-center flex-shrink-0">
                  {taxonPhoto === undefined ? (
                    <span className="inline-block animate-spin h-5 w-5 border-2 border-zinc-400 border-t-transparent rounded-full" aria-label="Loading photo" />
                  ) : (
                    <TaxaIcon taxonId={selectedRow.id} size={36} style={{ color: findNode(rootId)?.color }} />
                  )}
                </div>
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-semibold text-lg text-zinc-900 dark:text-zinc-100 truncate">{selectedRow.name}</span>
                  {/* Under a region scope everything on the page is that region's
                      assessments: said on the card every taxon opens with, in the
                      words of the list's chip, so it can't be read as global. */}
                  {assessmentScope && (
                    <span className="shrink-0 px-2 py-0.5 text-xs font-medium rounded-full bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                      {assessmentScope} assessments
                    </span>
                  )}
                </div>
                {rankLine && <div className="text-sm text-zinc-500 dark:text-zinc-400 truncate">{rankLine}</div>}
              </div>
            </div>
            {toggle}
          </div>
        );
      })()}

      {/* Charts, search, and species table - only visible after a taxon is selected.
          Hidden in the scope views too: TaxaSummary's own countryModeContent (the
          promoted WorldMap) is the entire page in country mode, and selectedTaxa is
          only "all" in that mode as a side effect of loading species for the map's own
          stats (see setLayoutMode), not a real drill-down into All Species. */}
      {selectedTaxa.size > 0 && !isScopeLayout(layoutMode) && (
      // The drill-down prompt is about not being able to list a whole giant taxon — it
      // must not swallow a specific species the user searched for, which is already in
      // hand (singleSpeciesPreview) and needs no list to render.
      neTooLarge && !singleSpeciesPreview ? (
        <div className="bg-white dark:bg-zinc-900 rounded-xl border border-amber-200 dark:border-amber-900/40 px-6 py-10 text-center">
          <p className="text-base font-medium text-zinc-700 dark:text-zinc-200">
            {neTooLarge.names.join(" & ")} has {neTooLarge.neTotal.toLocaleString()} not-evaluated species — too many to load at once.
          </p>
          {selectedTaxa.has("all") ? (
            // All Species: the table above is just its own row, so offer the landing table's groups here.
            <>
              <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400">Pick a group to view its charts and species list.</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {TAXA.filter((g) => g.id !== "all").map((g) => (
                  <button key={g.id} type="button" onClick={(e) => handleToggleTaxon(g.id, e)}
                    className="px-3 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800">
                    {g.name}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400">
              Open a sub-group (a class or order — e.g. Beetles, Crustaceans) above to view its charts and species list.
            </p>
          )}
        </div>
      ) : (
      // (The triage sidebar sits beside the whole page: see the root.)
      <div className="space-y-3 min-w-0">

          {/* Single species header — skeleton while loading */}
          {!isSingleSpecies && urlSpecies != null && speciesLoading && (
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl px-5 py-4 flex items-center gap-4 animate-pulse">
              <div className="w-24 h-24 bg-zinc-200 dark:bg-zinc-700 rounded flex-shrink-0" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="h-5 bg-zinc-200 dark:bg-zinc-700 rounded w-48" />
                <div className="h-4 bg-zinc-200 dark:bg-zinc-700 rounded w-32" />
              </div>
            </div>
          )}
          {/* Single species header */}
          {isSingleSpecies && singleSpecies && (() => {
            const details = speciesDetails[singleSpecies.species_key];
            return (
              <div
                className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl px-5 py-4 flex items-center gap-4"
              >
                {details?.inatDefaultImage === undefined ? (
                  <div className="w-24 h-24 bg-zinc-100 dark:bg-zinc-800 rounded flex-shrink-0 flex items-center justify-center">
                    <span className="inline-block animate-spin h-5 w-5 border-2 border-zinc-400 border-t-transparent rounded-full" />
                  </div>
                ) : details?.inatDefaultImage?.squareUrl ? (
                  <PhotoCredit
                    credit={details.inatDefaultImage.attribution}
                    className="flex-shrink-0"
                    onMouseEnter={(e) => showImagePreview(
                      e.currentTarget.getBoundingClientRect(),
                      details.inatDefaultImage?.mediumUrl || details.inatDefaultImage?.squareUrl || "",
                    )}
                    onMouseLeave={hideImagePreview}
                  >
                    <img
                      src={details.inatDefaultImage.mediumUrl || details.inatDefaultImage.squareUrl}
                      alt=""
                      className="block w-24 h-24 object-cover rounded cursor-pointer hover:ring-2 hover:ring-red-400"
                    />
                  </PhotoCredit>
                ) : (
                  <div className="w-24 h-24 bg-zinc-100 dark:bg-zinc-800 rounded flex items-center justify-center text-zinc-400 flex-shrink-0">
                    <TaxaIcon taxonId={singleSpecies.taxon_id || "all"} size={40} />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="italic font-semibold text-zinc-900 dark:text-zinc-100 text-lg">
                    {singleSpecies.scientific_name}
                  </div>
                  {singleSpecies.common_name && (
                    <div className="text-zinc-500 dark:text-zinc-400 text-sm">
                      {singleSpecies.common_name}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* Charts row 1: bar charts (new-assessments mode only shows GBIF Observations) */}
          {!isNewAssessments && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {/* Conservation Status */}
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col">
              <div className="flex items-center justify-between mb-1">
                <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Conservation Status</span>
                {!(isSingleSpecies && singleSpecies) && (
                  <button
                    type="button"
                    onClick={handleThreatenedClick}
                    onMouseEnter={hoverEnter("threatened", (s) => THREATENED_SET.has(s.category))}
                    onMouseLeave={hoverLeave}
                    className={chartControlClass(isThreatenedSelected, "bg-red-600 text-white border-red-600")}
                    aria-pressed={isThreatenedSelected}
                    title="Select Critically Endangered, Endangered and Vulnerable"
                  >
                    Threatened
                  </button>
                )}
              </div>
              <div className="flex-1 min-h-[150px] flex items-center justify-center">
                {speciesLoading && assessedSpecies.length === 0 ? (
                  <Spinner />
                ) : isSingleSpecies && singleSpecies ? (
                  <span
                    className="px-5 py-2.5 text-2xl font-bold rounded text-center"
                    style={{
                      backgroundColor: (CATEGORY_COLORS[singleSpecies.category] || "#999") + "20",
                      color: singleSpecies.category === "EX" || singleSpecies.category === "EW" ? "#fff" : CATEGORY_COLORS[singleSpecies.category] || "#999",
                      ...(singleSpecies.category === "EX" || singleSpecies.category === "EW" ? { backgroundColor: CATEGORY_COLORS[singleSpecies.category] } : {}),
                    }}
                  >
                    {{ EX: "Extinct", EW: "Extinct in the Wild", CR: "Critically Endangered", EN: "Endangered", VU: "Vulnerable", NT: "Near Threatened", LC: "Least Concern", DD: "Data Deficient", NE: "Not Evaluated" }[singleSpecies.category] || singleSpecies.category}
                  </span>
                ) : categoryDataWithPercent.length > 0 ? (
                  <FilterBarChart
                    data={categoryDataWithPercent}
                    dataKey="code"
                    selectedItems={selectedCategories}
                    onBarClick={handleCategoryClick}
                    onRangeSelect={rangeSelectCategories}
                    onBarHover={barHover("category", (c) => (s: Species) => s.category === c)}
                    yAxisWidth={26}
                    rightMargin={55}
                    labelFormatter={(code) => ({
                      EX: "Extinct",
                      EW: "Extinct in the Wild",
                      CR: "Critically Endangered",
                      EN: "Endangered",
                      VU: "Vulnerable",
                      NT: "Near Threatened",
                      LC: "Least Concern",
                      DD: "Data Deficient",
                    }[code] || code)}
                  />
                ) : null}
              </div>
            </div>

            {/* Years Since Assessed / Year of Latest Assessment */}
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col">
              {/* Little room here: the title, the "10+ yrs old" button and the view
                  select only just fit on one line at the 3-up grid's widest (the
                  tight gaps below are what make them fit). Narrower than that, the
                  controls wrap onto a row of their own rather than overflowing. */}
              <div className="flex flex-wrap items-center justify-between mb-1 gap-x-1.5 gap-y-1">
                <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                  {yearsChartMode === "range" ? "Years Since Assessed" : "Year of Latest Assessment"}
                </span>
                <div className="flex items-center gap-1">
                  {/* Outdated shortcut: filter to species assessed >10 years ago (mirrors the Threatened button).
                      Range-view only — the Year view's muting is only year-granular, so the button's precise
                      cutoff date doesn't line up as cleanly there. */}
                  {!(isSingleSpecies && singleSpecies) && yearsChartMode === "range" && (
                    <button
                      type="button"
                      onClick={handleOutdatedClick}
                      onMouseEnter={hoverEnter("outdated", (s) => s.category !== "NE" && isOutdated(s.assessment_date, dataAsOf))}
                      onMouseLeave={hoverLeave}
                      className={chartControlClass(isOutdatedSelected, "bg-red-600 text-white border-red-600")}
                      aria-pressed={isOutdatedSelected}
                      title={`Filter to species last assessed before ${outdatedCutoffDate(dataAsOf).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`}
                    >
                      10+ yrs old
                    </button>
                  )}
                  {/* Pagination controls (year view only, and only when multiple pages) */}
                  {!(isSingleSpecies && singleSpecies) && yearsChartMode === "year" && yearsTotalPages > 1 && (() => {
                    const firstYear = paginatedAssessmentYearsData[0]?.code;
                    const lastYear = paginatedAssessmentYearsData[paginatedAssessmentYearsData.length - 1]?.code;
                    const label = firstYear && lastYear
                      ? (firstYear === lastYear ? firstYear : `${firstYear}–${lastYear}`)
                      : "";
                    const canPrev = yearsPage > 0;
                    const canNext = yearsPage < yearsTotalPages - 1;
                    return (
                      <ChartPager
                        label={label}
                        canPrev={canPrev}
                        canNext={canNext}
                        onPrev={() => setYearsPage(p => Math.max(0, p - 1))}
                        onNext={() => setYearsPage(p => Math.min(yearsTotalPages - 1, p + 1))}
                        noun="years"
                        minLabelWidth={56}
                      />
                    );
                  })()}
                  {!(isSingleSpecies && singleSpecies) && (
                    <select
                      value={yearsChartMode}
                      onChange={(e) => setYearsChartMode(e.target.value as "range" | "year")}
                      aria-label="Year chart view"
                      className={CHART_SELECT_CLASS}
                    >
                      <option value="range">Range</option>
                      <option value="year">Year</option>
                    </select>
                  )}
                </div>
              </div>
              <div className="flex-1 min-h-[150px] flex flex-col">
                {speciesLoading && assessedSpecies.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center"><Spinner /></div>
                ) : isSingleSpecies && singleSpecies ? (
                  <div className="flex-1 flex items-center justify-center">
                    {(() => {
                      if (!singleSpecies.assessment_date) return (
                        <span className="text-4xl font-bold text-zinc-900 dark:text-zinc-100">N/A</span>
                      );
                      return (
                        <span className="text-4xl font-bold text-zinc-900 dark:text-zinc-100">
                          {formatTimeSince(singleSpecies.assessment_date)}
                        </span>
                      );
                    })()}
                  </div>
                ) : yearsChartMode === "range" ? (
                  assessmentYearData.length > 0 ? (
                    <div className="flex-1 flex items-center justify-center">
                      <FilterBarChart
                        data={assessmentYearData}
                        dataKey="shortRange"
                        selectedItems={yearRangeSelectedItems}
                        onBarClick={handleYearClick}
                        onRangeSelect={rangeSelectYearRanges}
                        onBarHover={barHover("years", (r) => (s: Species) => s.category !== "NE" && matchesYearRangeFilter(s.assessment_date, new Set([r])))}
                        barColor="#3b82f6"
                        yAxisWidth={36}
                        rightMargin={85}
                      />
                    </div>
                  ) : null
                ) : paginatedAssessmentYearsData.length > 0 ? (
                  <div className="flex-1">
                    <YearBarChart
                      data={paginatedAssessmentYearsData}
                      selectedItems={assessmentYearSelectedItems}
                      onBarClick={handleAssessmentYearClick}
                      onRangeSelect={rangeSelectAssessmentYears}
                      onBarHover={barHover("assessmentYear", (y) => (s: Species) => s.category !== "NE" && matchesAssessmentYearFilter(s.assessment_date, new Set([y])))}
                      barColor="#3b82f6"
                      yMax={yearsGlobalMax}
                    />
                  </div>
                ) : (
                  <div className="flex-1 flex items-center justify-center">
                    <span className="text-sm text-zinc-400 dark:text-zinc-500">No assessments</span>
                  </div>
                )}
              </div>
            </div>

            {/* GBIF Records */}
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col">
              <div className="flex items-center justify-between mb-1">
                <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1">GBIF Records{gbifSnapshotInfo}</span>
                <GbifChartControls value={gbifChartKey} onChange={setGbifChartKey} showMetric={showNewCounts} />
              </div>
              <div className="flex-1 min-h-[150px] flex items-center justify-center">
                {speciesLoading && assessedSpecies.length === 0 ? (
                  <Spinner />
                ) : isSingleSpecies && singleSpecies?.count_note === 'unlinked' ? (
                  // Linked to no CoL species: nothing was counted, so no number (as in the table).
                  <HoverTooltip text={countNoteText(singleSpecies.count_note, DATA_VERSIONS)}>
                    <span className="text-4xl font-bold text-zinc-400 cursor-help" aria-label="Not counted">—</span>
                  </HoverTooltip>
                ) : isSingleSpecies && singleSpecies ? (
                  <span className="text-4xl font-bold text-zinc-900 dark:text-zinc-100">
                    {formatSingleGbif(gbifMetricValue(singleSpecies, gbifChartKey), gbifKeyParts(gbifChartKey).metric)}
                    {selectedMatch.size > 0 && <span className="text-xl align-top"><MatchFlag s={singleSpecies} /></span>}
                  </span>
                ) : gbifObsData.length > 0 ? (
                  <FilterBarChart
                    data={gbifObsData}
                    dataKey="shortRange"
                    selectedItems={gbifChartSelectedItems}
                    onBarClick={handleObsClick}
                    onRangeSelect={rangeSelectObsRanges}
                    onBarHover={barHover(`obs.${gbifChartKey}`, (r) => (s: Species) => gbifBucket(gbifMetricValue(s, gbifChartKey), gbifKeyParts(gbifChartKey).metric) === r)}
                    barColor="#10b981"
                    yAxisWidth={42}
                    rightMargin={85}
                  />
                ) : null}
              </div>
            </div>
          </div>
          )}

          {/* Charts row 2 (new-assessments mode only): Country map + Year
              Described + GBIF Records, 3-col, 1/3 each. For
              reassessments, Country sits beside the Assessors chart below
              Charts row 1, and the rest (Threats, Triage, etc.) lives in More
              Filters (see countryMapCard/threatsCard, defined above). */}
          {isNewAssessments && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {countryMapCard}

            {/* Year Described */}
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col">
              <div className="flex items-center justify-between mb-1">
                <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1">
                  Year Described
                  <HoverTooltip text="Year the species was scientifically described, from the Catalogue of Life. Available for ~99% of animals; many plants, fungi and algae have no datable record in CoL and fall under 'Unknown'.">
                    <svg className="w-3 h-3 text-zinc-400 dark:text-zinc-500 cursor-help" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="10" />
                      <path d="M12 16v-4M12 8h.01" />
                    </svg>
                  </HoverTooltip>
                </span>
              </div>
              <div style={{ height: 180 }} className="flex items-center justify-center">
                {speciesLoading && assessedSpecies.length === 0 ? (
                  <Spinner />
                ) : isSingleSpecies && singleSpecies ? (
                  // One species is one bar — a chart of it says nothing the number
                  // doesn't. Show the year itself rather than its bucket: unlike the
                  // GBIF card below, the exact value is short enough to read at a glance.
                  <span className="text-4xl font-bold text-zinc-900 dark:text-zinc-100">
                    {singleSpecies.described_year ?? "Unknown"}
                  </span>
                ) : describedYearData.length > 0 ? (
                  <FilterBarChart
                    data={describedYearData}
                    dataKey="shortRange"
                    selectedItems={selectedDescribedYears}
                    onBarClick={handleDescribedYearClick}
                    onRangeSelect={rangeSelectDescribedYears}
                    onBarHover={barHover("describedYear", (r) => (s: Species) => describedYearBucket(s.described_year) === r)}
                    barColor="#3b82f6"
                    yAxisWidth={64}
                    rightMargin={85}
                  />
                ) : (
                  <span className="text-sm text-zinc-400 dark:text-zinc-500">No description-year data</span>
                )}
              </div>
            </div>

            {/* GBIF Records */}
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col">
              <div className="flex items-center justify-between mb-1">
                <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1">GBIF Records{gbifSnapshotInfo}</span>
                <GbifChartControls value={gbifChartKey} onChange={setGbifChartKey} showMetric={showNewCounts} />
              </div>
              <div style={{ height: 180 }} className="flex items-center justify-center">
                {speciesLoading && assessedSpecies.length === 0 ? (
                  <Spinner />
                ) : isSingleSpecies && singleSpecies?.count_note === 'unlinked' ? (
                  // Linked to no CoL species: nothing was counted, so no number (as in the table).
                  <HoverTooltip text={countNoteText(singleSpecies.count_note, DATA_VERSIONS)}>
                    <span className="text-4xl font-bold text-zinc-400 cursor-help" aria-label="Not counted">—</span>
                  </HoverTooltip>
                ) : isSingleSpecies && singleSpecies ? (
                  <span className="text-4xl font-bold text-zinc-900 dark:text-zinc-100">
                    {formatSingleGbif(gbifMetricValue(singleSpecies, gbifChartKey), gbifKeyParts(gbifChartKey).metric)}
                    {selectedMatch.size > 0 && <span className="text-xl align-top"><MatchFlag s={singleSpecies} /></span>}
                  </span>
                ) : (
                  <FilterBarChart
                    data={gbifObsData}
                    dataKey="shortRange"
                    selectedItems={gbifChartSelectedItems}
                    onBarClick={handleObsClick}
                    onRangeSelect={rangeSelectObsRanges}
                    onBarHover={barHover(`obs.${gbifChartKey}`, (r) => (s: Species) => gbifBucket(gbifMetricValue(s, gbifChartKey), gbifKeyParts(gbifChartKey).metric) === r)}
                    barColor="#10b981"
                    yAxisWidth={42}
                    rightMargin={85}
                  />
                )}
              </div>
            </div>
          </div>
          )}

          {/* First Assessment Triage, inline below the charts on screens too
              narrow for the sidebar (where it lives otherwise), as the
              reassessed view's sits in More Filters. Not for a single species. */}
          {isNewAssessments && !triageInSidebar && !(isSingleSpecies && singleSpecies) && (
            <div className="min-w-0 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3">
              {triageHeader}
              {neNoYear > 0 && (
                <div className="mb-1 text-[11px] text-zinc-500 dark:text-zinc-400">{neNoYear.toLocaleString()} more with no year described aren&apos;t shown</div>
              )}
              {triageExpanded ? triageExpandedPlaceholder
                : speciesLoading && nePoints.length === 0 ? (
                <div className="h-[300px] flex items-center justify-center"><Spinner /></div>
              ) : renderTriageScatter(false)}
            </div>
          )}

          {/* Country alongside the assessors/reviewers credits: always visible in
              reassessments mode, directly below Charts row 1. */}
          {!isNewAssessments && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {countryMapCard}
                {isSingleSpecies && singleSpecies ? (() => {
                  // Facilitators are absent on ~62% of latest assessments, and
                  // contributors (~67%) and institutions (~81%) more often still —
                  // each is only filled in particular circumstances — so
                  // "Contributors / None listed" is the common case, not the
                  // exception. Drop those cards rather than spend the row saying
                  // nothing. Assessors and Reviewers keep theirs: empty there is
                  // genuinely notable.
                  const cards = [
                    { title: "Assessors", names: singleSpeciesAssessors },
                    { title: "Reviewers", names: singleSpeciesReviewers },
                    ...(singleSpeciesFacilitators.length > 0
                      ? [{ title: "Facilitators", names: singleSpeciesFacilitators }]
                      : []),
                    ...(singleSpeciesContributors.length > 0
                      ? [{ title: "Contributors", names: singleSpeciesContributors }]
                      : []),
                    ...(singleSpeciesInstitutions.length > 0
                      ? [{ title: "Institutions", names: singleSpeciesInstitutions }]
                      : []),
                  ];
                  return (
                  <div className={`grid grid-cols-1 gap-3 ${cards.length >= 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
                    {cards.map(({ title, names }) => (
                      <div key={title} className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{title}</span>
                        </div>
                        <div className="overflow-y-auto mt-2" style={{ maxHeight: 260 }}>
                          {names.length > 0 ? (
                            <div className="flex flex-wrap gap-2">
                              {names.map((name) => (
                                <span key={name} className="inline-block px-3 py-1.5 text-sm rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">{name}</span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-sm text-zinc-400 dark:text-zinc-500">None listed</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                  );
                })() : (
                  <ReviewerChart
                    data={creditChartData}
                    viewMode={assessorReviewerMode}
                    onViewModeChange={setAssessorReviewerMode}
                    selectedItems={creditSelection[assessorReviewerMode].selected}
                    onBarClick={makeAssessorClick(creditSelection[assessorReviewerMode].setter)}
                    onRangeSelect={makeRangeSelect(creditSelection[assessorReviewerMode].setter)}
                    onBarHover={barHover(`credit.${assessorReviewerMode}`, (name) => {
                      const names = creditNames[assessorReviewerMode], n = name.toLowerCase();
                      return (s: Species) => names(s).some((x) => x.toLowerCase().includes(n));
                    })}
                    onItemToggle={makeAssessorToggle(creditSelection[assessorReviewerMode].setter)}
                    loading={speciesLoading && assessedSpecies.length === 0}
                  />
                )}
              </div>
          )}

          {/* Charts row 1 and the Country / Assessors row are the always-visible
              filter rows in reassessments mode. Everything else (Growth Form,
              Realm/Movement/Trend, Assessment Criteria / Number of Assessments,
              Habitat/Threats, Taxonomic revision, Reassessment Triage) lives behind the "More Filters"
              toggle below. No independently-scrollable panel here: nested
              scrollbars read as confusing, so this is plain click-to-expand. */}
          {!isNewAssessments && (
            <>
                <button
                  onClick={() => setMoreFiltersOpen(prev => !prev)}
                  className="w-full flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-zinc-700 dark:text-zinc-300 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
                >
                  <svg className={`w-3.5 h-3.5 transition-transform ${moreFiltersOpen ? "rotate-90" : ""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                  <span className="shrink-0">More Filters</span>
                  {/* What's inside, in panel order (#523): "More Filters" alone hid
                      Habitat and Threats from anyone who didn't open it. */}
                  <span className="hidden sm:block min-w-0 truncate font-normal text-zinc-400 dark:text-zinc-500">
                    · {[
                      taxaFilteredSpecies.some(s => s.growth_forms?.length) && "Growth form",
                      "Realm", "Movement", "Trend", "Criteria", "Number of assessments",
                      "Habitat", "Threats", "GBIF matching", "Taxonomic differences",
                      showPriority && !triageInSidebar && "Reassessment triage",
                    ].filter(Boolean).join(", ")}
                  </span>
                  {moreFiltersActive > 0 && (
                    <span className="shrink-0 ml-1 px-1.5 py-0.5 text-[10px] rounded-full bg-zinc-200 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300">
                      {moreFiltersActive} active
                    </span>
                  )}
                </button>
            </>
          )}

          {!isNewAssessments && moreFiltersOpen && (
            <>
                {/* Growth Form (plants/fungi only) */}
                {(() => {
                  if (speciesLoading && assessedSpecies.length === 0) {
                    return (
                      <div className="flex items-center gap-2 bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700 rounded-lg px-3 py-2">
                        <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 shrink-0 w-20">Growth</span>
                        <Spinner className="h-4 w-4" />
                      </div>
                    );
                  }
                  // Compute growth form counts cross-filtered (exclude own filter)
                  const gfCounts: Record<string, number> = {};
                  taxaFilteredSpecies.forEach(s => {
                    if (!s.growth_forms?.length) return;
                    if (!matchesSearch(s)) return;
                    if (selectedCategories.size > 0 && !selectedCategories.has(s.category)) return;
                    if (selectedCountries.size > 0 && !inPlaces(s, selectedCountries)) return;
                    if (s.category !== "NE" && selectedYearRanges.size > 0 && !matchesYearRangeFilter(s.assessment_date, selectedYearRanges)) return;
                    if (s.category !== "NE" && selectedAssessmentYears.size > 0 && !matchesAssessmentYearFilter(s.assessment_date, selectedAssessmentYears)) return;
                    if (!matchesGbifFilters(s)) return;
                    if (selectedAssessmentCounts.size > 0 && !matchesAssessmentCountFilter(s.assessment_count, selectedAssessmentCounts)) return;
                    if (selectedSystems.size > 0 && !s.systems?.some(sys => selectedSystems.has(sys))) return;
                    if (selectedPopulationTrends.size > 0 && (!s.population_trend || !selectedPopulationTrends.has(s.population_trend))) return;
                    if (selectedMovementPatterns.size > 0 && (!s.movement_pattern || !selectedMovementPatterns.has(s.movement_pattern))) return;
                    if (!matchesThreatFilter(s)) return;
                    if (selectedCriteria.size > 0 && !parseCriteriaCodes(s.criteria).some(code => Array.from(selectedCriteria).some(sel => code === sel || code.startsWith(sel)))) return;
                    if (endemicsOnly && s.countries.length !== 1) return;
                    if (!matchesAssessorsFilter(s)) return;
                    if (!matchesHabitatFilter(s)) return;
                    if (!matchesReviewersFilter(s)) return;
                    if (!matchesFacilitatorsFilter(s)) return;
                    if (!matchesContributorsFilter(s)) return;
                    if (!matchesInstitutionsFilter(s)) return;
      if (!matchesColFilter(s)) return;
      if (!matchesPriorityBox(s)) return;
                    for (const gf of s.growth_forms) {
                      gfCounts[gf] = (gfCounts[gf] || 0) + 1;
                    }
                  });
                  const sorted = Object.entries(gfCounts).sort((a, b) => b[1] - a[1]);
                  if (sorted.length === 0) return null;
                  return (
                    <div className="flex items-start gap-2 bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700 rounded-lg px-3 py-2">
                      <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 shrink-0 w-20 pt-1">Growth</span>
                      <div className="flex flex-wrap gap-1.5" onMouseLeave={hoverLeave}>
                        {sorted.map(([gf, count]) => {
                          const isSelected = selectedGrowthForms.has(gf);
                          return (
                            <button
                              key={gf}
                              onClick={(e) => {
                                const isMulti = e.metaKey || e.ctrlKey;
                                setSelectedGrowthForms(prev => {
                                  if (isMulti) { const next = new Set(prev); if (next.has(gf)) next.delete(gf); else next.add(gf); return next; }
                                  if (prev.size === 1 && prev.has(gf)) return new Set();
                                  return new Set([gf]);
                                });
                              }}
                              onMouseEnter={hoverEnter(`growth:${gf}`, (s) => !!s.growth_forms?.includes(gf))}
                              className={chartControlClass(isSelected, "bg-lime-600 text-white border-lime-600")}
                            >
                              {gf}{!isSingleSpecies && <> <span className={isSelected ? "text-white/80" : "text-zinc-400 dark:text-zinc-500"}>{count.toLocaleString()}</span></>}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

                {/* Realm, Movement, and Trend as three columns in one row. Plain
                    single-select chips (cmd/ctrl-click adds to the selection). */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {/* Realm */}
                  <div className={CHIP_CARD}>
                    <span className={CHIP_CARD_TITLE}>Realm</span>
                    <div className="flex flex-wrap gap-1" onMouseLeave={hoverLeave}>
                      {speciesLoading && assessedSpecies.length === 0 ? (
                        <Spinner className="h-4 w-4" />
                      ) : isSingleSpecies && singleSpecies ? (
                        singleTags(REALM_CHIPS, singleSpecies.systems ?? [])
                      ) : REALM_CHIPS.map(({ value: system, icon, colors }) => (
                        <ChartChip
                          key={system}
                          icon={icon}
                          label={system}
                          count={realmCounts[system] ?? 0}
                          active={selectedSystems.has(system)}
                          activeColors={colors}
                          onClick={(e) => setSelectedSystems(prev => chipSelection(prev, system, e))}
                          onMouseEnter={hoverEnter(`realm:${system}`, (s) => !!s.systems?.includes(system))}
                        />
                      ))}
                    </div>
                  </div>

                  {/* Movement Patterns */}
                  {!isNewAssessments && (
                    <div className={CHIP_CARD}>
                      <span className={CHIP_CARD_TITLE}>Movement</span>
                      <div className="flex flex-wrap gap-1" onMouseLeave={hoverLeave}>
                        {speciesLoading && assessedSpecies.length === 0 ? (
                          <Spinner className="h-4 w-4" />
                        ) : isSingleSpecies && singleSpecies ? (
                          singleTags(MOVEMENT_CHIPS, singleSpecies.movement_pattern ? [singleSpecies.movement_pattern] : [])
                        ) : MOVEMENT_CHIPS.map(({ value: pattern, icon, title }) => {
                          const count = movementPatternCounts[pattern] ?? 0;
                          if (count === 0) return null;
                          return (
                            <ChartChip
                              key={pattern}
                              icon={icon}
                              label={pattern}
                              title={title}
                              count={count}
                              active={selectedMovementPatterns.has(pattern)}
                              activeColors="bg-teal-600 text-white border-teal-600"
                              onClick={(e) => setSelectedMovementPatterns(prev => chipSelection(prev, pattern, e))}
                              onMouseEnter={hoverEnter(`movement:${pattern}`, (s) => s.movement_pattern === pattern)}
                            />
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Trend */}
                  <div className={CHIP_CARD}>
                    <span className={CHIP_CARD_TITLE}>Trend</span>
                    <div className="flex flex-wrap gap-1" onMouseLeave={hoverLeave}>
                      {speciesLoading && assessedSpecies.length === 0 ? (
                        <Spinner className="h-4 w-4" />
                      ) : isSingleSpecies && singleSpecies ? (
                        singleTags(TREND_CHIPS, singleSpecies.population_trend ? [singleSpecies.population_trend] : [])
                      ) : TREND_CHIPS.map(({ value: trend, icon }) => (
                        <ChartChip
                          key={trend}
                          icon={icon}
                          label={trend}
                          count={populationTrendCounts[trend] ?? 0}
                          active={selectedPopulationTrends.has(trend)}
                          activeColors="bg-orange-500 text-white border-orange-500"
                          onClick={(e) => setSelectedPopulationTrends(prev => chipSelection(prev, trend, e))}
                          onMouseEnter={hoverEnter(`trend:${trend}`, (s) => s.population_trend === trend)}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                {/* Assessment Criteria alongside Number of Assessments. */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {/* Criteria — top-level A-E bar chart (see criteriaCard);
                      clicking a bar both selects it as a filter AND expands
                      its next level below (number -> sub-clause -> roman
                      numeral, as deep as that branch goes) as pill rows via
                      renderCriteriaLevel, since criteria nests up to 4
                      levels vs. Threats/Habitat's 2. Cmd/ctrl-click for real
                      multi-select — any number of branches can be drilled
                      into and selected simultaneously (e.g. B1b(iii) AND
                      C2a(i) together), each independently expanded via
                      expandedCriteria (a Set, not a single "last expanded"
                      value). A species can satisfy multiple codes under the
                      same letter too (e.g. B1+B2, or B1a and B1b together),
                      so selecting any code matches species with that code
                      OR a more specific one beneath it (see
                      parseCriteriaCodes' startsWith-based matching). */}
                  {!isNewAssessments && criteriaCard}

                  {/* Number of Assessments (#423 item 1) — how many times a
                      species has been assessed, with a "Reassessed" shortcut
                      selecting every bucket >= 2 in one click (1+ reassessment
                      = 2+ total assessments, per the issue's explicit ask),
                      same shape as the Outdated shortcut next to Years Since
                      Assessed. */}
                  {!isNewAssessments && (
                    <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Number of Assessments</span>
                        {!isSingleSpecies && (
                        <button
                          type="button"
                          onClick={handleReassessedClick}
                          onMouseEnter={hoverEnter("reassessed", (s) => (s.assessment_count ?? 1) >= 2)}
                          onMouseLeave={hoverLeave}
                          className={chartControlClass(isReassessedSelected, "bg-red-600 text-white border-red-600")}
                          aria-pressed={isReassessedSelected}
                          title="Filter to species assessed 2 or more times (reassessed at least once)"
                        >
                          Reassessed
                        </button>
                        )}
                      </div>
                      <div style={{ height: 170 }} className="flex items-center justify-center">
                        {speciesLoading && assessedSpecies.length === 0 ? (
                          <Spinner />
                        ) : isSingleSpecies && singleSpecies ? (
                          <span className="text-4xl font-bold text-zinc-900 dark:text-zinc-100">
                            {singleSpecies.assessment_count ?? "—"}
                          </span>
                        ) : assessmentCountData.length > 0 ? (
                          <FilterBarChart
                            data={assessmentCountData}
                            dataKey="shortRange"
                            selectedItems={selectedAssessmentCounts}
                            onBarClick={handleAssessmentCountClick}
                            onRangeSelect={rangeSelectAssessmentCounts}
                            onBarHover={barHover("assessmentCount", (r) => (s: Species) => assessmentCountBucket(s.assessment_count) === r)}
                            barColor="#8b5cf6"
                            yAxisWidth={42}
                            rightMargin={85}
                          />
                        ) : null}
                      </div>
                    </div>
                  )}
                </div>

                {/* Habitat alongside Threats. */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {habitatCard}
                  {threatsCard}
                </div>

                {/* The two reconciliation cards side by side: how each Red List
                    name was matched to CoL for GBIF's counts, and where CoL's
                    taxonomy differs from the Red List's (assessed-only: an NE
                    row has no assessment to differ from). */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {gbifMatchCard}
                  {!isNewAssessments && taxonomicRevisionCard}
                </div>

                {/* Reassessment Triage, full width at the bottom of More Filters: years
                    since assessment against GBIF records (not for a single species).
                    On wide screens it lives in the sidebar instead (triageSidebar). */}
                  {!isNewAssessments && showPriority && !triageInSidebar && (
                    <div className="min-w-0 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3">
                      {triageHeader}
                      {triageExpanded ? triageExpandedPlaceholder
                        : speciesLoading && assessedSpecies.length === 0 ? (
                        <div className="h-[300px] flex items-center justify-center"><Spinner /></div>
                      ) : renderTriageScatter(false)}
                      {!triageExpanded && triageCategoryLegend()}

                    </div>
                  )}

            </>
          )}
          {/* Where there's no sidebar (phones, tablets, narrower laptops), the
              triage is a card at the bottom of More Filters: this, just below
              it, puts a way to it in view, opening it full screen, where a
              finger can draw boxes (PriorityScatter's touchSelect). */}
          {!triageInSidebar && showPriority && !moreFiltersOpen && (
            <button type="button" onClick={() => setTriageExpanded(true)}
              className="w-full flex items-center gap-2 px-3 py-2 text-left bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors">
              <MdScatterPlot aria-hidden size={18} className="shrink-0 text-zinc-500" />
              <span className="min-w-0 flex-1 text-sm font-medium text-zinc-800 dark:text-zinc-100">{triageTitle}</span>
              <LuMaximize2 aria-hidden size={14} className="shrink-0 text-zinc-500" />
            </button>
          )}

      {/* Species Table */}
      <div ref={speciesTableRef} className="scroll-mt-4 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl">
        {/* Applied filters — every currently-active filter (including the
            selected taxon/subgroup/breakdown-name) as a removable pill,
            directly above the table they filter. Clear all resets everything
            here, taxon/subgroup included — Home is for the "go back to
            nothing selected at all" case; this is for "same taxon, different
            filters". The free-text box narrows the visible table by name in
            place, composing with the pills beside it — distinct from the page
            header's SpeciesSearchBar, which navigates elsewhere instead of
            narrowing here (see DebouncedSearchInput's own doc comment). */}
        <div className="p-3 md:p-4 border-b border-zinc-200 dark:border-zinc-800 rounded-t-xl">
          <div className="flex flex-wrap items-center gap-2 md:gap-4">
            <div className="relative flex-1 min-w-[140px] max-w-md">
              <DebouncedSearchInput
                onSearch={handleSearch}
                initialValue={searchFilter}
                className="w-full px-3 md:px-4 py-2 pl-9 md:pl-10 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-400 dark:focus:ring-zinc-500 text-sm"
              />
              <svg
                className="absolute left-2.5 md:left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400 pointer-events-none"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>
            {(isNewAssessments || selectedTaxa.size > 0 || selectedSubgroups.size > 0 || selectedCategories.size > 0 || selectedYearRanges.size > 0 || selectedAssessmentYears.size > 0 || selectedDescribedYears.size > 0 || hasGbifRanges(gbifRanges) || selectedAssessmentCounts.size > 0 || selectedCountries.size > 0 || selectedSystems.size > 0 || endemicsOnly || selectedGrowthForms.size > 0 || selectedPopulationTrends.size > 0 || selectedMovementPatterns.size > 0 || selectedThreats.size > 0 || selectedCriteria.size > 0 || selectedHabitat.size > 0 || habitatBreadth || colMatch || selectedColReasons.size > 0 || selectedMatch.size > 0 || habitatImportanceActive || habitatSeasonsActive || habitatSuitabilityActive || selectedAssessors.size > 0 || selectedReviewers.size > 0 || selectedFacilitators.size > 0 || selectedContributors.size > 0 || selectedInstitutions.size > 0 || showOnlyStarred || exactFilters.outdated || !!triageSelection) && (
              <button
                onClick={() => {
                  // The "Awaiting 1st assessment" chip is cleared with the rest,
                  // like every other chip in this row. View first: its handler
                  // pushes the entry and re-reads the URL, and the clear below
                  // then replaces that entry, so one back-press undoes the lot.
                  const switchView = isNewAssessments && !!onViewModeChange;
                  if (switchView) onViewModeChange("reassessments");
                  // Already a complete clear, so the taxa-change effect needn't
                  // run its own pass (a second history entry). Only raised when
                  // the taxa will change, since that's the only time it's read.
                  if (selectedTaxa.size > 0) skipClearOnTaxaChangeRef.current = true;
                  clearAllFiltersAndTaxa({ replace: switchView });
                  setTriageSelection(null);
                  setShowOnlyStarred(false);
                  setExpandedThreat(new Set());
                  setExpandedCriteria(new Set());
                  setExpandedHabitat(new Set());
                }}
                title="Reset all filters and the selected taxon, and go back to assessed species"
                className="px-2 md:px-3 py-1.5 rounded-lg text-xs md:text-sm font-medium transition-colors flex items-center gap-1 md:gap-1.5 bg-white text-zinc-700 border border-zinc-200 hover:bg-zinc-50 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700 shrink-0"
              >
                <svg className="w-3.5 h-3.5 md:w-4 md:h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
                <span className="hidden sm:inline">Clear all</span>
              </button>
            )}
            {pinnedSpecies.length > 0 && (
              <button
                onClick={() => setShowOnlyStarred(!showOnlyStarred)}
                className={`px-2 md:px-3 py-1.5 rounded-lg text-xs md:text-sm font-medium transition-colors flex items-center gap-1 md:gap-1.5 ${
                  showOnlyStarred
                    ? "bg-amber-500 text-white"
                    : "bg-white text-zinc-700 border border-zinc-200 hover:bg-zinc-50 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700"
                }`}
              >
                <svg className="w-4 h-4" fill={showOnlyStarred ? "currentColor" : "none"} stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
                </svg>
                <span className="hidden sm:inline">Starred</span> ({pinnedSpecies.length})
              </button>
            )}
            {/* The Not Evaluated view is itself a narrowing of the list, so it
                gets a chip like any filter; Assessed is the default and has none.
                Removing it switches back to the Assessed view. */}
            {isNewAssessments && (
              <button
                type="button"
                onClick={() => onViewModeChange?.("reassessments")}
                disabled={!onViewModeChange}
                title={onViewModeChange ? "Back to assessed species" : undefined}
                className="px-3 py-1.5 text-sm font-medium rounded-full bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 flex items-center gap-1 hover:opacity-80 disabled:hover:opacity-100 disabled:cursor-default"
              >
                Awaiting 1st assessment
                {onViewModeChange && <span className="text-sm">×</span>}
              </button>
            )}
            {/* A region scope (lib/region-scope.ts) reads different assessments
                altogether, so it is shown wherever the list is, as a chip like
                any filter; removing it goes back to global assessments. */}
            {assessmentScope && (
              <button
                type="button"
                onClick={() => setAssessmentScope(null)}
                title="Back to global assessments"
                className="px-3 py-1.5 text-sm font-medium rounded-full bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 flex items-center gap-1 hover:opacity-80"
              >
                {assessmentScope} assessments
                <span className="text-sm">×</span>
              </button>
            )}
            {Array.from(selectedTaxa).map(taxonId => (
              <button
                key={taxonId}
                onClick={() => setSelectedTaxa(prev => { const next = new Set(prev); next.delete(taxonId); return next; })}
                className="px-3 py-1.5 text-sm font-medium rounded-full flex items-center gap-1 hover:opacity-80"
                style={{ backgroundColor: (TAXA_BY_ID[taxonId]?.color || "#666") + "20", color: TAXA_BY_ID[taxonId]?.color || "#666" }}
              >
                {TAXA_BY_ID[taxonId]?.name || taxonId}
                <span className="text-sm">×</span>
              </button>
            ))}
            {Array.from(selectedSubgroups).map(sgId => {
              const sgInfo = getNodeDef(sgId);
              return (
                <button
                  key={sgId}
                  onClick={() => setSelectedSubgroups(prev => { const next = new Set(prev); next.delete(sgId); return next; })}
                  className="px-3 py-1.5 text-sm font-medium rounded-full bg-violet-100 text-violet-600 dark:bg-violet-900/30 dark:text-violet-400 flex items-center gap-1 hover:opacity-80"
                >
                  {sgInfo?.node.name ?? dynamicNodeDisplayName(sgId)}
                  <span className="text-sm">×</span>
                </button>
              );
            })}
            {breakdownFilter && selectedSubgroups.has(breakdownFilter.nodeId) && (
              <button
                onClick={() => setBreakdownFilter(null)}
                className="px-3 py-1.5 text-sm font-medium rounded-full bg-violet-100 text-violet-600 dark:bg-violet-900/30 dark:text-violet-400 flex items-center gap-1 hover:opacity-80"
              >
                {breakdownDisplayName(breakdownFilter.rank, breakdownFilter.name)}
                {breakdownFilter.onlyIds?.length ? " — No CoL Match" : breakdownFilter.excludeIds?.length ? " — CoL Match" : ""}
                <span className="text-sm">×</span>
              </button>
            )}
            {!isNewAssessments && Array.from(selectedCategories).map(cat => (
              <button
                key={cat}
                onClick={() => setSelectedCategories(prev => { const next = new Set(prev); next.delete(cat); return next; })}
                className="px-3 py-1.5 text-sm font-medium rounded-full flex items-center gap-1 hover:opacity-80"
                style={{ backgroundColor: CATEGORY_COLORS[cat] + "20", color: CATEGORY_COLORS[cat] }}
              >
                {cat}
                <span className="text-sm">×</span>
              </button>
            ))}
            {!isNewAssessments && Array.from(selectedYearRanges).map(range => (
              <button
                key={range}
                onClick={() => setSelectedYearRanges(prev => { const next = new Set(prev); next.delete(range); return next; })}
                className="px-3 py-1.5 text-sm font-medium rounded-full bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400 flex items-center gap-1 hover:opacity-80"
              >
                {range}
                <span className="text-sm">×</span>
              </button>
            ))}
            {/* Consecutive years as one chip ("Assessed 2014–2018", as a triage
                box sets them); × removes the run. */}
            {!isNewAssessments && [...selectedAssessmentYears].filter(v => parseAssessmentRange(v)).map(v => (
              <button
                key={`ay-${v}`}
                onClick={() => setSelectedAssessmentYears(prev => { const next = new Set(prev); next.delete(v); return next; })}
                className="px-3 py-1.5 text-sm font-medium rounded-full bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400 flex items-center gap-1 hover:opacity-80"
              >
                Assessed {assessmentValueLabel(v)}
                <span className="text-sm">×</span>
              </button>
            ))}
            {!isNewAssessments && yearRuns([...selectedAssessmentYears].filter(v => !parseAssessmentRange(v))).map(run => (
              <button
                key={`ay-${run[0]}`}
                onClick={() => setSelectedAssessmentYears(prev => { const next = new Set(prev); run.forEach(y => next.delete(y)); return next; })}
                className="px-3 py-1.5 text-sm font-medium rounded-full bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400 flex items-center gap-1 hover:opacity-80"
              >
                Assessed {run.length > 1 ? `${run[run.length - 1]}–${run[0]}` : run[0]}
                <span className="text-sm">×</span>
              </button>
            ))}
            {isNewAssessments && Array.from(selectedDescribedYears).map(range => (
              <button
                key={`dy-${range}`}
                onClick={() => setSelectedDescribedYears(prev => { const next = new Set(prev); next.delete(range); return next; })}
                className="px-3 py-1.5 text-sm font-medium rounded-full bg-violet-100 text-violet-600 dark:bg-violet-900/30 dark:text-violet-400 flex items-center gap-1 hover:opacity-80"
              >
                Described {range}
                <span className="text-sm">×</span>
              </button>
            ))}
            {GBIF_RANGE_KEYS.flatMap(key => Array.from(gbifRanges[key]).map((range: string) => (
              <button
                key={`${key}-${range}`}
                onClick={() => setGbifRanges(key, (prev: Set<string>) => { const next = new Set(prev); next.delete(range); return next; })}
                className="px-3 py-1.5 text-sm font-medium rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400 flex items-center gap-1 hover:opacity-80"
              >
                GBIF {gbifRangeKeyLabel(key)}: {gbifSelectionLabel(range, gbifKeyParts(key).metric)}
                <span className="text-sm">×</span>
              </button>
            )))}
            {Array.from(selectedAssessmentCounts).map(count => (
              <button
                key={`assessment-count-${count}`}
                onClick={() => setSelectedAssessmentCounts(prev => { const next = new Set(prev); next.delete(count); return next; })}
                className="px-3 py-1.5 text-sm font-medium rounded-full bg-violet-100 text-violet-600 dark:bg-violet-900/30 dark:text-violet-400 flex items-center gap-1 hover:opacity-80"
              >
                {count} {count === "1" ? "assessment" : "assessments"}
                <span className="text-sm">×</span>
              </button>
            ))}
            {(() => {
              if (selectedCountries.size === 0) return null;
              // A selection that exactly covers whole IUCN regions reads as those
              // regions rather than as their countries — two ticked regions is two
              // pills, not the nineteen country pills it expands to underneath.
              const regions = matchingRegions(selectedCountries);
              if (regions.length > 0) {
                return regions.map(region => (
                  <button
                    key={`region-${region}`}
                    onClick={() => setSelectedCountries(prev => {
                      const next = new Set(prev);
                      iucnRegionCountries(region).forEach(c => next.delete(c));
                      return next;
                    })}
                    className="px-3 py-1.5 text-sm font-medium rounded-full bg-green-100 text-green-600 dark:bg-green-900/30 dark:text-green-400 flex items-center gap-1 hover:opacity-80"
                  >
                    {region}
                    <span className="text-sm">×</span>
                  </button>
                ));
              }
              // Otherwise show individual country pills
              return Array.from(selectedCountries).map(code => (
                <button
                  key={code}
                  onClick={() => setSelectedCountries(prev => { const next = new Set(prev); next.delete(code); return next; })}
                  className="px-3 py-1.5 text-sm font-medium rounded-full bg-green-100 text-green-600 dark:bg-green-900/30 dark:text-green-400 flex items-center gap-1 hover:opacity-80"
                >
                  {getCountryName(code)}
                  <span className="text-sm">×</span>
                </button>
              ));
            })()}
            {Array.from(selectedGrowthForms).map(gf => (
              <button
                key={`gf-${gf}`}
                onClick={() => setSelectedGrowthForms(prev => { const next = new Set(prev); next.delete(gf); return next; })}
                className="px-3 py-1.5 text-sm font-medium rounded-full bg-lime-100 text-lime-600 dark:bg-lime-900/30 dark:text-lime-400 flex items-center gap-1 hover:opacity-80"
              >
                {gf}
                <span className="text-sm">×</span>
              </button>
            ))}
            {endemicsOnly && (
              <button
                onClick={() => setEndemicsOnly(false)}
                className="px-3 py-1.5 text-sm font-medium rounded-full bg-teal-100 text-teal-600 dark:bg-teal-900/30 dark:text-teal-400 flex items-center gap-1 hover:opacity-80"
              >
                Endemics only
                <span className="text-sm">×</span>
              </button>
            )}
            {Array.from(selectedPopulationTrends).map(trend => (
              <button
                key={`trend-${trend}`}
                onClick={() => setSelectedPopulationTrends(prev => { const next = new Set(prev); next.delete(trend); return next; })}
                className="px-3 py-1.5 text-sm font-medium rounded-full bg-orange-100 text-orange-600 dark:bg-orange-900/30 dark:text-orange-400 flex items-center gap-1 hover:opacity-80"
              >
                {trend}
                <span className="text-sm">×</span>
              </button>
            ))}
            {Array.from(selectedMovementPatterns).map(pattern => (
              <button
                key={`mov-${pattern}`}
                onClick={() => setSelectedMovementPatterns(prev => { const next = new Set(prev); next.delete(pattern); return next; })}
                className="px-3 py-1.5 text-sm font-medium rounded-full bg-teal-100 text-teal-600 dark:bg-teal-900/30 dark:text-teal-400 flex items-center gap-1 hover:opacity-80"
              >
                {pattern}
                <span className="text-sm">×</span>
              </button>
            ))}
            {Array.from(selectedThreats).map(code => {
              const cat = THREAT_CATEGORIES.find(c => c.code === code);
              const sub = !cat ? THREAT_CATEGORIES.flatMap(c => c.children).find(c => c.code === code) : null;
              const label = cat?.label || sub?.label || code;
              return (
                <button
                  key={`threat-${code}`}
                  onClick={() => setSelectedThreats(prev => { const next = new Set(prev); next.delete(code); return next; })}
                  className="px-3 py-1.5 text-sm font-medium rounded-full bg-rose-100 text-rose-600 dark:bg-rose-900/30 dark:text-rose-400 flex items-center gap-1 hover:opacity-80"
                >
                  {label}
                  <span className="text-sm">×</span>
                </button>
              );
            })}
            {/* The threats scope only narrows anything once a threat is picked
                (see matchesThreatFilter), so it earns a chip exactly then —
                a permanent chip for a default that isn't filtering would be
                noise, and no chip at all would hide the fact that the species
                list has quietly dropped every non-threatened match. × widens to
                all species rather than clearing the threat itself. */}
            {selectedThreats.size > 0 && threatsScope === "threatened" && (
              <button
                onClick={() => setThreatsScope("all")}
                title="Threat data is only counted for Critically Endangered, Endangered and Vulnerable species"
                className="px-3 py-1.5 text-sm font-medium rounded-full bg-rose-100 text-rose-600 dark:bg-rose-900/30 dark:text-rose-400 flex items-center gap-1 hover:opacity-80"
              >
                Threatened only
                <span className="text-sm">×</span>
              </button>
            )}
            {Array.from(selectedCriteria).map(code => {
              const label = findCriteriaNode(CRITERIA_CATEGORIES, code)?.label || code;
              return (
                <button
                  key={`criteria-${code}`}
                  onClick={() => setSelectedCriteria(prev => { const next = new Set(prev); next.delete(code); return next; })}
                  className="px-3 py-1.5 text-sm font-medium rounded-full bg-indigo-100 text-indigo-600 dark:bg-indigo-900/30 dark:text-indigo-400 flex items-center gap-1 hover:opacity-80"
                >
                  {label}
                  <span className="text-sm">×</span>
                </button>
              );
            })}
            {Array.from(selectedHabitat).map(code => {
              const cat = HABITAT_CATEGORIES.find(c => c.code === code);
              const sub = !cat ? HABITAT_CATEGORIES.flatMap(c => c.children).find(c => c.code === code) : null;
              const label = cat?.label || sub?.label || code;
              return (
                <button
                  key={`habitat-${code}`}
                  onClick={() => setSelectedHabitat(prev => { const next = new Set(prev); next.delete(code); return next; })}
                  className="px-3 py-1.5 text-sm font-medium rounded-full bg-teal-100 text-teal-600 dark:bg-teal-900/30 dark:text-teal-400 flex items-center gap-1 hover:opacity-80"
                >
                  {label}
                  <span className="text-sm">×</span>
                </button>
              );
            })}
            {/* Taxonomic-revision chips. colReasons implies flagged, so when
                reasons are picked they ARE the chips — a redundant "Flagged"
                chip beside them would need its own × that means something
                different (clear the toggle, keep the reasons?), which is a
                distinction without a use. */}
            {[...selectedMatch].map(k => (
              <button
                key={`match-${k}`}
                onClick={() => setMatch(prev => { const n = new Set(prev); n.delete(k); return n; })}
                className="px-3 py-1.5 text-sm font-medium rounded-full bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-500 flex items-center gap-1 hover:opacity-80"
              >
                {k === "flagged" ? "⚑ Flagged GBIF match" : k === "exact" ? "Exact GBIF match" : `GBIF match: ${barLabel(k)}`}
                <span className="text-sm">×</span>
              </button>
            ))}
            {selectedColReasons.size === 0 && colMatch && (
              <button
                onClick={() => setColMatch(null)}
                className="px-3 py-1.5 text-sm font-medium rounded-full bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-400 flex items-center gap-1 hover:opacity-80"
              >
                {colMatch === "flagged" ? "≠ Differs from Catalogue of Life" : "Clean CoL match"}
                <span className="text-sm">×</span>
              </button>
            )}
            {/* One chip per BAR, not per reason: "No 1:1 CoL match" covers six
                reasons, and six chips for one click would read as six filters. */}
            {REVISION_BARS.filter(bar => bar.reasons.some(r => selectedColReasons.has(r))).map(bar => (
              <button
                key={`col-bar-${bar.key}`}
                onClick={() => setColReasons(prev => {
                  const next = new Set(prev);
                  bar.reasons.forEach(r => next.delete(r));
                  return next;
                })}
                title={bar.reasons.map(r => REVISION_REASON_SUMMARY[r]).filter(Boolean).join("; ")}
                className="px-3 py-1.5 text-sm font-medium rounded-full bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-400 flex items-center gap-1 hover:opacity-80"
              >
                ≠ {bar.label}
                <span className="text-sm">×</span>
              </button>
            ))}
            {habitatBreadth && (
              <button
                onClick={() => setHabitatBreadth(null)}
                className="px-3 py-1.5 text-sm font-medium rounded-full bg-teal-100 text-teal-600 dark:bg-teal-900/30 dark:text-teal-400 flex items-center gap-1 hover:opacity-80"
              >
                Habitat {habitatBreadth === "specialist" ? "specialists" : "generalists"}
                <span className="text-sm">×</span>
              </button>
            )}
            {/* Importance/Season both default to "everything checked". The chip
                shows what's actually SELECTED (positive framing) rather than what's
                excluded — narrowing down to one or two values (e.g. "Major",
                "Resident") is the more common case, and reads far more clearly than
                spelling out every other unchecked value ("No Minor", "No Unknown",
                "No Breeding", ...). Clicking × removes it from the selection. */}
            {habitatImportanceActive && HABITAT_IMPORTANCE_OPTIONS.filter(({ value }) => selectedHabitatImportance.has(value)).map(({ value, short }) => (
              <button
                key={`habitat-importance-${value}`}
                onClick={() => setSelectedHabitatImportance(prev => { const next = new Set(prev); next.delete(value); return next; })}
                className="px-3 py-1.5 text-sm font-medium rounded-full bg-teal-100 text-teal-600 dark:bg-teal-900/30 dark:text-teal-400 flex items-center gap-1 hover:opacity-80"
              >
                {short} habitat
                <span className="text-sm">×</span>
              </button>
            ))}
            {habitatSeasonsActive && HABITAT_SEASON_OPTIONS.filter(({ value }) => selectedHabitatSeasons.has(value)).map(({ value, short }) => (
              <button
                key={`habitat-season-${value}`}
                onClick={() => setSelectedHabitatSeasons(prev => { const next = new Set(prev); next.delete(value); return next; })}
                className="px-3 py-1.5 text-sm font-medium rounded-full bg-teal-100 text-teal-600 dark:bg-teal-900/30 dark:text-teal-400 flex items-center gap-1 hover:opacity-80"
              >
                {short}
                <span className="text-sm">×</span>
              </button>
            ))}
            {habitatSuitabilityActive && HABITAT_SUITABILITY_OPTIONS.filter(({ value }) => selectedHabitatSuitability.has(value)).map(({ value, short }) => (
              <button
                key={`habitat-suitability-${value}`}
                onClick={() => setSelectedHabitatSuitability(prev => { const next = new Set(prev); next.delete(value); return next; })}
                className="px-3 py-1.5 text-sm font-medium rounded-full bg-teal-100 text-teal-600 dark:bg-teal-900/30 dark:text-teal-400 flex items-center gap-1 hover:opacity-80"
              >
                {short} suitability
                <span className="text-sm">×</span>
              </button>
            ))}
            {Array.from(selectedSystems).map(system => (
              <button
                key={system}
                onClick={() => setSelectedSystems(prev => { const next = new Set(prev); next.delete(system); return next; })}
                className={`px-3 py-1.5 text-sm font-medium rounded-full flex items-center gap-1 hover:opacity-80 ${
                  system === "Terrestrial" ? "bg-amber-100 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400"
                  : system === "Freshwater" ? "bg-cyan-100 text-cyan-600 dark:bg-cyan-900/30 dark:text-cyan-400"
                  : "bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400"
                }`}
              >
                {system}
                <span className="text-sm">×</span>
              </button>
            ))}
            {/* The triage selection, a chip per box in its fields' terms (not
                plot units), and one each for the dots ⌘-clicked in or out. */}
            {isNewAssessments && triageSelection?.rects.map((r, i) => (
              <button
                key={`triage-${i}`}
                type="button"
                onClick={() => removeTriagePart({ rect: i })}
                title={`${triageTitle} box`}
                className="px-3 py-1.5 text-sm font-medium rounded-full bg-zinc-800 text-white dark:bg-zinc-200 dark:text-zinc-900 flex items-center gap-1 hover:opacity-80"
              >
                {triageRectLabel(r)}
                <span className="text-sm">×</span>
              </button>
            ))}
            {triageSelection && triageSelection.add.length > 0 && (
              <button type="button" onClick={() => removeTriagePart("add")}
                className="px-3 py-1.5 text-sm font-medium rounded-full bg-zinc-800 text-white dark:bg-zinc-200 dark:text-zinc-900 flex items-center gap-1 hover:opacity-80">
                +{triageSelection.add.length.toLocaleString()} picked on the triage
                <span className="text-sm">×</span>
              </button>
            )}
            {triageSelection && triageSelection.del.length > 0 && (
              <button type="button" onClick={() => removeTriagePart("del")}
                className="px-3 py-1.5 text-sm font-medium rounded-full bg-zinc-800 text-white dark:bg-zinc-200 dark:text-zinc-900 flex items-center gap-1 hover:opacity-80">
                −{triageSelection.del.length.toLocaleString()} left out of the triage boxes
                <span className="text-sm">×</span>
              </button>
            )}
            {!isNewAssessments && Array.from(selectedAssessors).map(name => (
              <button
                key={`a-${name}`}
                onClick={() => setSelectedAssessors(prev => { const next = new Set(prev); next.delete(name); return next; })}
                className="px-3 py-1.5 text-sm font-medium rounded-full bg-violet-100 text-violet-600 dark:bg-violet-900/30 dark:text-violet-400 flex items-center gap-1 hover:opacity-80"
              >
                {name} <span className="text-[10px] opacity-60">(assessor)</span>
                <span className="text-sm">×</span>
              </button>
            ))}
            {!isNewAssessments && Array.from(selectedReviewers).map(name => (
              <button
                key={`r-${name}`}
                onClick={() => setSelectedReviewers(prev => { const next = new Set(prev); next.delete(name); return next; })}
                className="px-3 py-1.5 text-sm font-medium rounded-full bg-fuchsia-100 text-fuchsia-600 dark:bg-fuchsia-900/30 dark:text-fuchsia-400 flex items-center gap-1 hover:opacity-80"
              >
                {name} <span className="text-[10px] opacity-60">(reviewer)</span>
                <span className="text-sm">×</span>
              </button>
            ))}
            {!isNewAssessments && Array.from(selectedFacilitators).map(name => (
              <button
                key={`f-${name}`}
                onClick={() => setSelectedFacilitators(prev => { const next = new Set(prev); next.delete(name); return next; })}
                className="px-3 py-1.5 text-sm font-medium rounded-full bg-teal-100 text-teal-600 dark:bg-teal-900/30 dark:text-teal-400 flex items-center gap-1 hover:opacity-80"
              >
                {name} <span className="text-[10px] opacity-60">(facilitator)</span>
                <span className="text-sm">×</span>
              </button>
            ))}
            {!isNewAssessments && Array.from(selectedContributors).map(name => (
              <button
                key={`c-${name}`}
                onClick={() => setSelectedContributors(prev => { const next = new Set(prev); next.delete(name); return next; })}
                className="px-3 py-1.5 text-sm font-medium rounded-full bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 flex items-center gap-1 hover:opacity-80"
              >
                {name} <span className="text-[10px] opacity-60">(contributor)</span>
                <span className="text-sm">×</span>
              </button>
            ))}
            {/* Institution names run far longer than the person-name pills above
                ("Centro Nacional de Conservação da Flora (CNCFlora)"), so this one
                truncates rather than pushing the whole row off screen; the full
                name stays available on hover. */}
            {!isNewAssessments && Array.from(selectedInstitutions).map(name => (
              <button
                key={`i-${name}`}
                onClick={() => setSelectedInstitutions(prev => { const next = new Set(prev); next.delete(name); return next; })}
                title={name}
                className="px-3 py-1.5 text-sm font-medium rounded-full bg-sky-100 text-sky-700 dark:bg-sky-900/30 dark:text-sky-400 flex items-center gap-1 hover:opacity-80 max-w-[22rem]"
              >
                <span className="truncate">{name}</span>
                <span className="text-[10px] opacity-60 shrink-0">(institution)</span>
                <span className="text-sm shrink-0">×</span>
              </button>
            ))}
            {exactFilters.outdated && (
              <button
                onClick={() => setExactFilters({ outdated: null })}
                className="px-3 py-1.5 text-sm font-medium rounded-full bg-slate-100 text-slate-600 dark:bg-slate-800/60 dark:text-slate-300 flex items-center gap-1 hover:opacity-80"
              >
                {exactFilters.outdated === "yes" ? "Needs updating (>10 yrs)" : "Current (≤10 yrs)"}
                <span className="text-sm">×</span>
              </button>
            )}
            <span className="ml-auto text-sm md:text-base font-semibold text-zinc-700 dark:text-zinc-300 tabular-nums flex items-center gap-2">
              {speciesLoading && totalFiltered === 0 && !singleSpeciesPreview ? (
                <Spinner className="h-4 w-4" />
              ) : (
                // Which list this is shows as the "Awaiting 1st assessment" chip.
                <>{totalFiltered.toLocaleString()} species</>
              )}
            </span>
          </div>
        </div>

        {/* Species table */}
        {speciesLoading && assessedSpecies.length === 0 && !singleSpeciesPreview ? (
          <div className="flex items-center justify-center py-12">
            <Spinner className="h-6 w-6" />
          </div>
        ) : (
        <>
        <div className="relative">
          {speciesLoading && !singleSpeciesPreview && (
            <div className="absolute inset-0 z-20 flex items-center justify-center">
              <Spinner className="h-6 w-6" />
            </div>
          )}
        {neTruncation && (
          <div className="mb-3 rounded-lg border border-amber-300 bg-amber-50 dark:border-amber-700/50 dark:bg-amber-900/20 px-4 py-2.5 text-sm text-amber-800 dark:text-amber-200">
            This group is very large — showing the first <strong>{neTruncation.shown.toLocaleString()}</strong>
            {neTruncation.neTotal > neTruncation.shown ? <> of {neTruncation.neTotal.toLocaleString()}</> : null} not-evaluated species. Open a sub-group (e.g. a class or order) to browse the rest.
          </div>
        )}
        <div
          ref={tableScrollRef}
          className={`bg-white dark:bg-zinc-900 rounded-xl shadow-sm border border-zinc-200 dark:border-zinc-800 overflow-x-auto transition-opacity duration-150 ${speciesLoading && !singleSpeciesPreview ? "opacity-50 pointer-events-none" : ""}`}
          onScroll={(e) => {
            e.currentTarget.style.setProperty('--scroll-left', `${e.currentTarget.scrollLeft}px`);
          }}
        >
          <table className="w-full text-sm">
            <thead className="bg-zinc-50 dark:bg-zinc-800">
              {/* The GBIF columns sit under one GBIF Records heading carrying the
                  record-mode toggle (two header rows): Total, New and % New for
                  assessed species, Total alone for Not Evaluated ones. */}
              {(() => {
                const gbifHeadRows = 2;
                const gbifColumns = (
                  <>
                <th
                  className={`${SPECIES_TH} text-right min-w-[60px] ${SPECIES_TH_SORTABLE}`}
                  onClick={(e) => handleSort("totalGbif", e)}
                >
                  <span className="flex items-center justify-end gap-1">
                    <span className={SPECIES_TH_NOWRAP}>Total</span>
                    {DATA_VERSIONS.gbifSnapshot && (
                    <HoverTooltip text={`Counts as of GBIF's ${DATA_VERSIONS.gbifSnapshot} snapshot.`}>
                      <svg className="w-3 h-3 text-zinc-400 dark:text-zinc-500 cursor-help" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="10" />
                        <path d="M12 16v-4M12 8h.01" />
                      </svg>
                    </HoverTooltip>
                    )}
                    <SortIndicator field="totalGbif" />
                  </span>
                </th>
                {showNewCounts && (
                <th
                  className={`${SPECIES_TH} text-right min-w-[60px] ${SPECIES_TH_SORTABLE}`}
                  onClick={(e) => handleSort("newGbif", e)}
                >
                  <span className="flex items-center justify-end gap-1">
                    <span className={SPECIES_TH_NOWRAP}>New</span>
                    <HoverTooltip text="Records dated after the assessment date.">
                      <svg className="w-3 h-3 text-zinc-400 dark:text-zinc-500 cursor-help" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="10" />
                        <path d="M12 16v-4M12 8h.01" />
                      </svg>
                    </HoverTooltip>
                    <SortIndicator field="newGbif" />
                  </span>
                </th>
                )}
                {showNewCounts && (
                <th
                  className={`${SPECIES_TH} text-right min-w-[60px] ${SPECIES_TH_SORTABLE}`}
                  onClick={(e) => handleSort("pctNewGbif", e)}
                >
                  <span className="flex items-center justify-end gap-1">
                    <span className={SPECIES_TH_NOWRAP}>% New</span>
                    <HoverTooltip text="New records as a share of Total.">
                      <svg className="w-3 h-3 text-zinc-400 dark:text-zinc-500 cursor-help" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="10" />
                        <path d="M12 16v-4M12 8h.01" />
                      </svg>
                    </HoverTooltip>
                    <SortIndicator field="pctNewGbif" />
                  </span>
                </th>
                )}
                {isNewAssessments && (
                <>
                <th
                  className={`${SPECIES_TH} text-right min-w-[60px] ${SPECIES_TH_SORTABLE} border-l border-zinc-200 dark:border-zinc-700`}
                  onClick={(e) => handleSort("openalexWorks", e)}
                >
                  <span className="flex items-center justify-end gap-1">
                    <span className={SPECIES_TH_NOWRAP}>OpenAlex</span>
                    <HoverTooltip text={literatureColumnNote("openalex", DATA_VERSIONS.openalex)}>
                      <svg className="w-3 h-3 text-zinc-400 dark:text-zinc-500 cursor-help" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="10" />
                        <path d="M12 16v-4M12 8h.01" />
                      </svg>
                    </HoverTooltip>
                    <SortIndicator field="openalexWorks" />
                  </span>
                </th>
                <th
                  className={`${SPECIES_TH} text-right min-w-[60px] ${SPECIES_TH_SORTABLE}`}
                  onClick={(e) => handleSort("bhlWorks", e)}
                >
                  <span className="flex items-center justify-end gap-1">
                    <span className={SPECIES_TH_NOWRAP}>BHL</span>
                    <HoverTooltip text={literatureColumnNote("bhl", DATA_VERSIONS.bhl)}>
                      <svg className="w-3 h-3 text-zinc-400 dark:text-zinc-500 cursor-help" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="10" />
                        <path d="M12 16v-4M12 8h.01" />
                      </svg>
                    </HoverTooltip>
                    <SortIndicator field="bhlWorks" />
                  </span>
                </th>
                </>
                )}
                                </>
                );
                return (
                  <>
              <tr>
                <th rowSpan={gbifHeadRows} className="border-b border-zinc-200 dark:border-zinc-700 sticky left-0 z-10 bg-zinc-50 dark:bg-zinc-800 px-2 py-3 text-center text-sm font-bold text-zinc-600 dark:text-zinc-300 w-10">
                  <svg className="w-4 h-4 mx-auto text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
                  </svg>
                </th>
                <th rowSpan={gbifHeadRows} className="border-b border-zinc-200 dark:border-zinc-700 sticky left-[40px] z-10 bg-zinc-50 dark:bg-zinc-800 px-2 md:px-4 py-3 text-left text-sm font-bold text-zinc-600 dark:text-zinc-300">
                  Species
                </th>
                {!isNewAssessments && (
                <th rowSpan={gbifHeadRows}
                  className={`${SPECIES_TH} border-b border-zinc-200 dark:border-zinc-700 text-left ${SPECIES_TH_NOWRAP} ${SPECIES_TH_SORTABLE}`}
                  onClick={(e) => handleSort("category", e)}
                >
                  <span className="flex items-center gap-1">
                    Category
                    <SortIndicator field="category" />
                  </span>
                </th>
                )}
                {!isNewAssessments && (
                <th rowSpan={gbifHeadRows}
                  className={`${SPECIES_TH} border-b border-zinc-200 dark:border-zinc-700 text-left ${SPECIES_TH_SORTABLE}`}
                  onClick={(e) => handleSort("year", e)}
                >
                  <span className="flex items-center gap-1">
                    <span className={`${SPECIES_TH_LABEL} w-[84px]`}>Assessment Date</span>
                    <SortIndicator field="year" />
                  </span>
                </th>
                )}
                {isNewAssessments && (
                <th rowSpan={gbifHeadRows}
                  className={`${SPECIES_TH} border-b border-zinc-200 dark:border-zinc-700 text-left ${SPECIES_TH_SORTABLE}`}
                  onClick={(e) => handleSort("describedYear", e)}
                >
                  <span className="flex items-center gap-1">
                    <span className={`${SPECIES_TH_LABEL} w-[104px]`}>Year Described</span>
                    <SortIndicator field="describedYear" />
                  </span>
                </th>
                )}
                {/* One heading over the GBIF columns, with the record-mode toggle:
                    the mode is said once here, not under every column. */}
                <th colSpan={showNewCounts ? 3 : 1} className="px-2 md:px-4 pt-2 pb-1 border-b border-zinc-200 dark:border-zinc-700">
                  <span className="flex items-center justify-end gap-2">
                    <span className="flex items-center gap-1 text-sm font-bold text-zinc-600 dark:text-zinc-300">GBIF Records</span>
                    {setGbifRecordMode && <GbifRecordModeToggle mode={gbifRecordMode} onChange={setGbifRecordMode} />}
                  </span>
                </th>
                {/* Literature, for Not Evaluated species only for now: the
                    assessed table stays as assessors know it. */}
                {isNewAssessments && (
                <th colSpan={2} className="px-2 md:px-4 pt-2 pb-1 border-b border-l border-zinc-200 dark:border-zinc-700 text-right text-sm font-bold text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
                  Literature
                </th>
                )}
              </tr>
              <tr className="border-b border-zinc-200 dark:border-zinc-700">{gbifColumns}</tr>
                  </>
                );
              })()}
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {paginatedSpecies.map((s) => {
                const speciesKey = s.species_key;
                const assessmentDateObj = s.assessment_date ? new Date(s.assessment_date) : null;
                const assessmentYear = assessmentDateObj ? assessmentDateObj.getFullYear() : null;
                const yearsSinceAssessment = assessmentDateObj
                  ? Math.floor(yearsSince(assessmentDateObj))
                  : null;
                const details = speciesDetails[s.species_key];
                const gbifSpeciesKey = s.gbif_species_key || details?.gbifUrl?.split('/').pop() || null;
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
                const isPinned = pinnedSet.has(speciesKey);
                const isDragging = draggedSpecies === speciesKey;
                const isDragOver = dragOverSpecies === speciesKey && draggedSpecies !== speciesKey;
                return (
                  <React.Fragment key={speciesKey}>
                  <tr
                    className={`group hover:bg-zinc-50 dark:hover:bg-zinc-800/50 cursor-pointer ${selectedSpeciesKey === speciesKey ? "bg-zinc-100 dark:bg-zinc-800" : ""} ${isDragging ? "opacity-50" : ""} ${isDragOver ? "border-t-2 border-amber-500" : ""}`}
                    data-species-row={speciesKey}
                    onClick={() => { setSelectedSpeciesKey(selectedSpeciesKey === speciesKey ? null : speciesKey); }}
                    draggable={isPinned && showOnlyStarred}
                    onDragStart={(e) => handleDragStart(e, speciesKey)}
                    onDragOver={(e) => handleDragOver(e, speciesKey)}
                    onDragLeave={handleDragLeave}
                    onDrop={(e) => handleDrop(e, speciesKey)}
                    onDragEnd={handleDragEnd}
                  >
                    <td className={`sticky left-0 z-10 px-2 py-2 text-center ${selectedSpeciesKey === speciesKey ? "bg-zinc-100 dark:bg-zinc-800" : "bg-white dark:bg-zinc-900"}`}>
                      <div className="flex items-center justify-center gap-1">
                        {isPinned && showOnlyStarred && (
                          <span className="cursor-grab text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300" title="Drag to reorder">
                            <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 24 24">
                              <path d="M8 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0zm0 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0zm0 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0zm8-12a2 2 0 1 1-4 0 2 2 0 0 1 4 0zm0 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0zm0 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0z" />
                            </svg>
                          </span>
                        )}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            togglePinned(speciesKey);
                          }}
                          className={`p-1 rounded transition-colors ${isPinned ? "text-amber-500 hover:text-amber-600" : "text-zinc-300 hover:text-amber-400 dark:text-zinc-600 dark:hover:text-amber-400"}`}
                          title={isPinned ? "Unpin species" : "Pin species"}
                        >
                          <svg className="w-4 h-4" fill={isPinned ? "currentColor" : "none"} stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
                          </svg>
                        </button>
                      </div>
                    </td>
                    <td className={`sticky left-[40px] z-10 px-2 md:px-4 py-2 ${selectedSpeciesKey === speciesKey ? "bg-zinc-100 dark:bg-zinc-800" : "bg-white dark:bg-zinc-900"}`}>
                      <div className="flex items-center gap-2">
                        {/* iNat profile pic */}
                        {details?.inatDefaultImage === undefined ? (
                          <div className="w-8 h-8 md:w-10 md:h-10 bg-zinc-100 dark:bg-zinc-800 rounded flex-shrink-0 flex items-center justify-center">
                            <span className="inline-block animate-spin h-4 w-4 border-2 border-zinc-400 border-t-transparent rounded-full" />
                          </div>
                        ) : details?.inatDefaultImage?.squareUrl ? (
                          <PhotoCredit
                            credit={details.inatDefaultImage.attribution}
                            className="flex-shrink-0"
                            iconSize={12}
                            onMouseEnter={(e) => showImagePreview(
                              e.currentTarget.getBoundingClientRect(),
                              details.inatDefaultImage?.mediumUrl || details.inatDefaultImage?.squareUrl || "",
                              true,
                            )}
                            onMouseLeave={hideImagePreview}
                          >
                            <img
                              src={details.inatDefaultImage.squareUrl}
                              alt=""
                              className="block w-8 h-8 md:w-10 md:h-10 object-cover rounded cursor-pointer hover:ring-2 hover:ring-red-400"
                            />
                          </PhotoCredit>
                        ) : (
                          <div className="w-8 h-8 md:w-10 md:h-10 bg-zinc-100 dark:bg-zinc-800 rounded flex items-center justify-center text-zinc-400 flex-shrink-0">
                            <TaxaIcon taxonId={s.taxon_id || "all"} size={18} />
                          </div>
                        )}
                        <div className="min-w-0">
                          <span
                            className="italic font-medium text-zinc-900 dark:text-zinc-100 text-xs md:text-sm"
                          >
                            {s.scientific_name}
                          </span>
                          {/* Possible-taxonomic-revision flag — see the
                              "Taxonomic differences from Catalogue of Life"
                              filter card. It opens the
                              CoL record the flag is about: the tooltip says what
                              CoL did, and the obvious next question is "show
                              me", which the filter chart already answers for the
                              "give me all of these" case. A species can carry
                              both signals, hence a list of sentences.

                              Shown only while that card is actually filtering
                              (colFilterActive). The flag answers a question the
                              reader has to have asked — "which of these differ
                              from CoL, and how?" — and on the unfiltered table
                              it was answering it unprompted, putting a caveat
                              about a second checklist beside names in a list
                              that is otherwise about assessments. Once a
                              flagged/clean or reason filter is on, the marker
                              earns its place: it says which signal each row
                              matched on, which is exactly what was asked.
                              Showing it on every row was tried in #607 and
                              backed out for now. */}
                          {colFilterActive && isFlagged(s.col_revision) && (
                            <SelectableHoverTooltip
                              content={<RevisionTooltipContent flag={s.col_revision!} name={s.scientific_name} category={s.category} />}
                              prepare={s.col_revision!.colId ? () => prefetchColProvenance(s.col_revision!.colId!) : undefined}
                            >
                              <a
                                href={colTaxonUrl(s.col_revision!, s.scientific_name)}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                aria-label={`Differs from Catalogue of Life — ${revisionReasons(s.col_revision!).map(r => REVISION_REASON_SUMMARY[r] ?? r).join("; ")}. Open in Catalogue of Life`}
                                className="ml-1 align-middle text-violet-600 dark:text-violet-400 hover:text-violet-700 dark:hover:text-violet-300 text-xs"
                              >
                                ≠
                              </a>
                            </SelectableHoverTooltip>
                          )}
                          {s.common_name && (
                            <div className="text-zinc-500 dark:text-zinc-400 text-xs truncate max-w-[140px] md:max-w-none">
                              {s.common_name}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    {!isNewAssessments && (
                    <td className="px-2 md:px-4 py-3 whitespace-nowrap">
                      {(() => {
                        const criteria = s.criteria ?? details?.criteria;
                        return criteria && !["DD", "LC", "NT", "EX", "EW", "NE"].includes(s.category) ? (
                        <HoverTooltip text={`${criteria}${explainCriteria(criteria)}`}>
                          <span
                            className="px-2 py-0.5 text-xs font-medium rounded cursor-help"
                            style={{
                              backgroundColor: CATEGORY_COLORS[s.category] + "20",
                              color: CATEGORY_COLORS[s.category],
                            }}
                          >
                            {s.category}
                          </span>
                        </HoverTooltip>
                      ) : (
                        <span
                          className="px-2 py-0.5 text-xs font-medium rounded"
                          style={{
                            backgroundColor: CATEGORY_COLORS[s.category] + "20",
                            color: s.category === "EX" || s.category === "EW" ? "#fff" : CATEGORY_COLORS[s.category],
                            ...(s.category === "EX" || s.category === "EW" ? { backgroundColor: CATEGORY_COLORS[s.category] } : {})
                          }}
                        >
                          {s.category}
                        </span>
                        );
                      })()}
                    </td>
                    )}
                    {!isNewAssessments && (
                    <td className="px-2 md:px-4 py-3 text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                      {isNE(s) ? <span className="text-zinc-400">N/A</span> : (
                        <>
                          <HoverTooltip
                            text={`Published: ${s.year_published || "N/A"}`}
                          >
                            <span
                              className="cursor-help"
                            >
                              {s.assessment_date
                                ? new Date(s.assessment_date).toLocaleDateString("en-GB", {
                                    day: "numeric",
                                    month: "short",
                                    year: "numeric",
                                  })
                                : "—"}
                            </span>
                          </HoverTooltip>
                          {yearsSinceAssessment !== null && isOutdated(s.assessment_date, dataAsOf) && (
                            <span className="ml-1 text-xs text-amber-600">({yearsSinceAssessment}y ago)</span>
                          )}
                        </>
                      )}
                    </td>
                    )}
                    {/* Year Described (CoL) */}
                    {isNewAssessments && (
                    <td className="px-2 md:px-4 py-3 text-zinc-600 dark:text-zinc-400 text-sm tabular-nums whitespace-nowrap">
                      {/* The searched-species preview row is built from the search result,
                          which carries no CoL description year — so it has none to show
                          until the taxon's own list lands. A "—" there says CoL has no
                          datable record for the name (the real meaning of the dash in this
                          column) when the year is merely late, so spin instead while the
                          list is still in flight. Once it isn't, the dash is honest again:
                          a preview still standing in after the fetch settles is a species
                          the list genuinely doesn't carry. */}
                      {s.described_year ?? (
                        s === singleSpeciesPreview && speciesLoading
                          ? <Spinner />
                          : <span className="text-zinc-400">—</span>
                      )}
                    </td>
                    )}
                    {/* Total GBIF */}
                    <td className="px-4 py-3 text-right text-zinc-600 dark:text-zinc-400 text-sm tabular-nums whitespace-nowrap">
                      {s.count_note === 'unlinked' ? (
                        <HoverTooltip text={countNoteText(s.count_note, DATA_VERSIONS)}>
                          <span className="text-zinc-400 cursor-help" aria-label="Not counted">—</span>
                        </HoverTooltip>
                      ) : s.gbif_records != null && s.gbif_species_key ? (
                        <>
                        <a
                          href={`/api/gbif-link?key=${s.gbif_species_key}&${gbifFiltersFor(s.taxon_group)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={TABLE_NUMBER_LINK}
                          title="Open these records on GBIF"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {s.gbif_records.toLocaleString()}
                        </a>
                        {/* Opt-in, like the CoL card's ≠: only once a GBIF-match bar or toggle is selected. */}
                        {selectedMatch.size > 0 && <MatchFlag s={s} />}
                        </>
                      ) : details?.gbifMatchStatus?.matchType === 'HIGHERRANK' || details?.gbifMatchStatus?.matchType === 'NONE' ? (
                        <HoverTooltip
                          text={details.gbifMatchStatus.matchType === 'HIGHERRANK'
                            ? `Name not found in GBIF (matched to ${details.gbifMatchStatus.matchedRank?.toLowerCase() || 'higher rank'} instead). May be due to a taxonomic split, synonym, or naming difference.`
                            : "Species not found in GBIF. May be due to a taxonomic split, synonym, or naming difference."}
                        >
                          <span className="text-zinc-400 cursor-help">?</span>
                        </HoverTooltip>
                      ) : "—"}
                    </td>
                    {/* New GBIF */}
                    {showNewCounts && (
                    <td className="px-4 py-3 text-right text-zinc-600 dark:text-zinc-400 text-sm tabular-nums whitespace-nowrap">
                      {isNE(s) ? (
                        <span className="text-zinc-400">N/A</span>
                      ) : (() => {
                        const newObs = s.gbif_records_since_assessment;
                        // Not linked to a CoL species: nothing was counted, so no number (Total GBIF says why).
                        if (newObs == null || s.count_note === 'unlinked') return "—";
                        const key = details?.gbifUrl?.split('/').pop() ?? s.gbif_species_key;
                        // The count starts the day after the assessment date, and
                        // so does the search it links to. A null count already
                        // means there is no window (an assessment dated today or later).
                        const since = sinceAssessmentStart(s.assessment_date);
                        if (key && since) {
                          return (
                            <a
                              href={`/api/gbif-link?key=${key}&eventDate=${since},*&${gbifFiltersFor(s.taxon_group)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={TABLE_NUMBER_LINK}
                              title="Open the new records on GBIF"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {newObs.toLocaleString()}
                            </a>
                          );
                        }
                        return newObs.toLocaleString();
                      })()}
                    </td>
                    )}
                    {/* % New GBIF */}
                    {showNewCounts && (
                    <td className="px-4 py-3 text-right text-zinc-600 dark:text-zinc-400 text-sm tabular-nums whitespace-nowrap">
                      {isNE(s) ? <span className="text-zinc-400">N/A</span> : (() => {
                        const total = s.gbif_records;
                        const newObs = s.gbif_records_since_assessment;
                        if (total == null || total === 0 || newObs == null) return "—";
                        const pct = (newObs / total) * 100;
                        return `${pct < 1 && pct > 0 ? "<1" : Math.round(pct)}%`;
                      })()}
                    </td>
                    )}
                    {/* Literature (Not Evaluated): works in each source, never summed */}
                    {isNewAssessments && (
                    <>
                    <td className="px-4 py-3 text-right text-zinc-600 dark:text-zinc-400 text-sm tabular-nums whitespace-nowrap border-l border-zinc-200 dark:border-zinc-800">
                      <LiteratureCount n={s.openalex_works} title={LITERATURE_LINK_NOTE.openalex} href={literatureLinkHref(s)} />
                    </td>
                    <td className="px-4 py-3 text-right text-zinc-600 dark:text-zinc-400 text-sm tabular-nums whitespace-nowrap">
                      <LiteratureCount n={s.bhl_works} title={LITERATURE_LINK_NOTE.bhl} href={literatureSearchUrl("bhl", s.scientific_name)} />
                    </td>
                    </>
                    )}
                  </tr>
                  {selectedSpeciesKey === speciesKey && (
                    <tr>
                      <td colSpan={isNewAssessments ? 6 : showNewCounts ? 7 : 5} className="p-0 bg-zinc-50 dark:bg-zinc-800/30" style={{ width: 0 }}>
                        <div style={{ width: 'var(--view-width, 100%)', maxWidth: '100%', transform: 'translateX(var(--scroll-left, 0px))' }}>
                          {/* Tab bar */}
                          <div className="flex flex-wrap items-center border-b border-zinc-200 dark:border-zinc-700" onClick={(e) => e.stopPropagation()}>
                                <button
                                  className={`shrink-0 px-2 sm:px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors ${activeDetailTab === "gbif" ? "text-zinc-900 dark:text-zinc-100 border-b-2 border-zinc-800 dark:border-zinc-200" : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-300"}`}
                                  onClick={() => setActiveDetailTab("gbif")}
                                >
                                  {gbifSpeciesKey ? "GBIF" : "iNaturalist"}
                                </button>
                                {(assessmentYear || s.category === "NE") && (
                                  <button
                                    className={`shrink-0 px-2 sm:px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors ${activeDetailTab === "literature" ? "text-zinc-900 dark:text-zinc-100 border-b-2 border-zinc-800 dark:border-zinc-200" : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-300"}`}
                                    onClick={() => setActiveDetailTab("literature")}
                                  >
                                    Literature
                                  </button>
                                )}
                                {s.category !== "NE" && (
                                  <button
                                    className={`shrink-0 px-2 sm:px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors ${activeDetailTab === "redlist" ? "text-zinc-900 dark:text-zinc-100 border-b-2 border-zinc-800 dark:border-zinc-200" : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-300"}`}
                                    onClick={() => setActiveDetailTab("redlist")}
                                  >
                                    {/* The full name costs a phone most of the
                                        tab strip on its own. */}
                                    <span className="sm:hidden">Red List</span>
                                    <span className="hidden sm:inline">IUCN Red List Assessments</span>
                                  </button>
                                )}
                                <button
                                  className={`shrink-0 px-2 sm:px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors ${activeDetailTab === "cites" ? "text-zinc-900 dark:text-zinc-100 border-b-2 border-zinc-800 dark:border-zinc-200" : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-300"}`}
                                  onClick={() => setActiveDetailTab("cites")}
                                >
                                  CITES
                                </button>
                                <button
                                  className={`shrink-0 px-2 sm:px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors ${activeDetailTab === "col" ? "text-zinc-900 dark:text-zinc-100 border-b-2 border-zinc-800 dark:border-zinc-200" : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-300"}`}
                                  onClick={() => setActiveDetailTab("col")}
                                >
                                  {/* The full name is a third of a phone's tab strip. */}
                                  <span className="sm:hidden">CoL</span>
                                  <span className="hidden sm:inline">Catalogue of Life</span>
                                </button>
                                {SHOW_EOL_TAB && (
                                  <button
                                    className={`shrink-0 px-2 sm:px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors ${activeDetailTab === "eol" ? "text-zinc-900 dark:text-zinc-100 border-b-2 border-zinc-800 dark:border-zinc-200" : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-300"}`}
                                    onClick={() => setActiveDetailTab("eol")}
                                  >
                                    Encyclopedia of Life
                                  </button>
                                )}
                                {SHOW_WIKIPEDIA_TAB && (
                                  <button
                                    className={`shrink-0 px-2 sm:px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors ${activeDetailTab === "wikipedia" ? "text-zinc-900 dark:text-zinc-100 border-b-2 border-zinc-800 dark:border-zinc-200" : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-300"}`}
                                    onClick={() => setActiveDetailTab("wikipedia")}
                                  >
                                    Wikipedia
                                  </button>
                                )}
                                {s.category === "NE" && (
                                  <button
                                    className={`shrink-0 px-2 sm:px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors ${activeDetailTab === "candidates" ? "text-zinc-900 dark:text-zinc-100 border-b-2 border-zinc-800 dark:border-zinc-200" : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-300"}`}
                                    onClick={() => setActiveDetailTab("candidates")}
                                  >
                                    Suggested Experts
                                  </button>
                                )}
                          </div>
                          {/* Content — overflow-hidden so child components don't extend past viewport */}
                          <div style={{ overflow: 'hidden', width: '100%' }}>
                          {gbifSpeciesKey ? (
                            (visitedTabs.has("gbif")) && (
                            <div style={{ display: activeDetailTab === "gbif" ? undefined : "none" }}>
                              {/* nativeCountriesRedList is withheld for Not
                                  Evaluated species: there is no assessment, so
                                  `countries` there is derived from the GBIF
                                  occurrences themselves, and offering it as the
                                  "IUCN native range" would check the occurrence
                                  data against itself. */}
                              <OccurrenceMapRow
                                speciesKey={gbifSpeciesKey}
                                mounted={mounted}
                                assessmentYear={assessmentYear}
                                assessmentDate={s.assessment_date}
                                assessmentId={s.assessment_id}
                                sisTaxonId={s.sis_taxon_id}
                                category={s.category}
                                criteria={s.criteria}
                                taxonGroup={s.taxon_group}
                                scientificName={s.scientific_name}
                                nativeCountriesRedList={s.category === "NE" ? undefined : s.countries}
                                previousAssessments={(s.sis_taxon_id ? assessmentHistory[s.sis_taxon_id] : null) ?? s.previous_assessments}
                                onEmpty={s.category === "NE" ? handleOccurrenceEmpty : undefined}
                              />
                            </div>
                            )
                          ) : (visitedTabs.has("gbif")) && (
                            <div style={{ display: activeDetailTab === "gbif" ? undefined : "none" }}>
                              <InatObservationsPanel scientificName={s.scientific_name} mounted={mounted} onEmpty={s.category === "NE" ? handleOccurrenceEmpty : undefined} />
                            </div>
                          )}
                          {(assessmentYear || s.category === "NE") && (visitedTabs.has("literature")) && (
                            <div className="p-4" style={{ display: activeDetailTab === "literature" ? undefined : "none" }}>
                              <LiteratureTimeline
                                scientificName={s.scientific_name}
                                assessmentDate={s.assessment_date ?? null}
                                assessmentId={s.assessment_id ? String(s.assessment_id) : null}
                                assessmentYear={assessmentYear}
                                syncedCounts={isNewAssessments ? { openalex: s.openalex_works ?? null, bhl: s.bhl_works ?? null } : undefined}
                              />
                            </div>
                          )}
                          {(visitedTabs.has("col")) && (() => {
                            const syn = synonymsBySpecies[s.species_key];
                            return (
                            <div style={{ display: activeDetailTab === "col" ? undefined : "none" }}>
                              {!syn ? (
                                <div className="flex items-center justify-center p-8">
                                  <svg className="w-5 h-5 animate-spin text-zinc-400" fill="none" viewBox="0 0 24 24">
                                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                                  </svg>
                                </div>
                              ) : !syn.col_id ? (
                                <div className="text-sm text-zinc-400 italic p-4">No Catalogue of Life match for <span className="italic">{s.scientific_name}</span>.</div>
                              ) : (
                                <div className="p-4 text-sm space-y-3">
                                  <div>
                                    <div className="text-xs uppercase tracking-wider text-zinc-400 mb-1">{syn.held_as ? "In Catalogue of Life" : "Accepted name (CoL)"}</div>
                                    <span className="italic text-zinc-900 dark:text-zinc-100">{syn.accepted_name ?? s.scientific_name}</span>
                                    {syn.accepted_authorship && <span className="text-zinc-500 dark:text-zinc-400"> {syn.accepted_authorship}</span>}
                                    {syn.held_as && (
                                      <div className="text-zinc-500 dark:text-zinc-400 mt-0.5">
                                        {syn.held_as.status.includes("synonym") ? "a synonym CoL folds into " : `a ${syn.held_as.rank} of `}
                                        <span className="italic">{syn.held_as.species_name}</span>
                                      </div>
                                    )}
                                  </div>
                                  <div>
                                    <div className="text-xs uppercase tracking-wider text-zinc-400 mb-1">Synonyms ({syn.synonyms.length})</div>
                                    {syn.synonyms.length === 0 ? (
                                      <div className="text-zinc-500 dark:text-zinc-400">No synonyms recorded.</div>
                                    ) : (
                                      <ul className="space-y-0.5">
                                        {syn.synonyms.map((x, i) => (
                                          <li key={i}>
                                            <span className="italic text-zinc-700 dark:text-zinc-300">{x.name}</span>
                                            {x.authorship && <span className="text-zinc-500 dark:text-zinc-400"> {x.authorship}</span>}
                                            {x.status === "ambiguous synonym" && <span className="ml-1 text-xs text-amber-600 dark:text-amber-500">(ambiguous)</span>}
                                          </li>
                                        ))}
                                      </ul>
                                    )}
                                  </div>
                                  <a
                                    href={`https://www.catalogueoflife.org/data/taxon/${syn.col_id}`}
                                    target="_blank" rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline"
                                  >
                                    View on Catalogue of Life ↗
                                  </a>
                                </div>
                              )}
                            </div>
                            );
                          })()}
                          {SHOW_EOL_TAB && (visitedTabs.has("eol")) && (
                            <div style={{ display: activeDetailTab === "eol" ? undefined : "none" }}>
                              <EolSummary scientificName={s.scientific_name} />
                            </div>
                          )}
                          {s.category !== "NE" && (visitedTabs.has("redlist")) && (
                            <div style={{ display: activeDetailTab === "redlist" ? undefined : "none" }}>
                              {s.sis_taxon_id ? (
                              // With a switch between the species' global and regional assessments.
                              <ScopedRedListAssessments
                                sisTaxonId={s.sis_taxon_id}
                                pageScope={assessmentScope}
                                current={{ assessmentId: s.assessment_id ?? 0, category: s.category, date: s.assessment_date ?? null }}
                                globalHistory={assessmentScope ? null : (assessmentHistory[s.sis_taxon_id] ?? null)}
                              />
                              ) : (
                              <RedListAssessments
                                sisTaxonId={s.sis_taxon_id ?? undefined}
                                currentAssessmentId={s.assessment_id ?? 0}
                                currentCategory={s.category}
                                currentAssessmentDate={s.assessment_date}
                                previousAssessments={((s.sis_taxon_id ? assessmentHistory[s.sis_taxon_id] : null) ?? s.previous_assessments ?? []).map((a) => ({ year: a.year, assessment_id: a.id, category: a.category, assessors: a.assessors, reviewers: a.reviewers, facilitators: a.facilitators, contributors: a.contributors, institutions: a.institutions }))}
                                speciesUrl={`https://www.iucnredlist.org/species/${s.sis_taxon_id}/${s.assessment_id}`}
                              />
                              )}
                            </div>
                          )}
                          {SHOW_WIKIPEDIA_TAB && (visitedTabs.has("wikipedia")) && (
                          <div style={{ display: activeDetailTab === "wikipedia" ? undefined : "none" }}>
                            <WikipediaSummary scientificName={s.scientific_name} />
                          </div>
                          )}
                          {(visitedTabs.has("cites")) && (
                          <div style={{ display: activeDetailTab === "cites" ? undefined : "none" }}>
                            <CitesSummary scientificName={s.scientific_name} />
                          </div>
                          )}
                          {s.category === "NE" && (visitedTabs.has("candidates")) && (
                            <div style={{ display: activeDetailTab === "candidates" ? undefined : "none" }}>
                              <CandidatesTable role={candidateRole ?? (s.taxon_group === "birds" ? "facilitators" : "assessors")} onRoleChange={setCandidateRole} species={candidateSpecies} />
                            </div>
                          )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                  </React.Fragment>
                );
              })}
              {totalFiltered === 0 && !speciesLoading && (
                <tr>
                  <td colSpan={isNewAssessments ? 6 : showNewCounts ? 7 : 5} className="px-4 py-8 text-center text-zinc-500">
                    No species found
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        </div>

        {/* Pagination */}
        {totalFiltered > 0 && (
          <div className="flex flex-col sm:flex-row items-center justify-between px-3 md:px-4 py-3 border-t border-zinc-200 dark:border-zinc-800 gap-2">
            <div className="flex items-center gap-3">
              <div className="text-xs md:text-sm text-zinc-500">
                {(currentPage - 1) * PAGE_SIZE + 1}-{Math.min(currentPage * PAGE_SIZE, totalFiltered)} of {totalFiltered}
              </div>
              {/* Secondary-sort hint. Shown only while a secondary is NOT set, so
                  it teaches the gesture and then gets out of the way — the ①/②
                  header badges carry the state once it is in use. Hidden on
                  small screens, where the modifier gesture isn't available. */}
              {!sortField2 && (
                <span className="hidden lg:inline text-xs text-zinc-400 dark:text-zinc-500">
                  ⇧ or ⌘/Ctrl+click a second column to sort within the first
                </span>
              )}
              {sortField2 && (
                <button
                  onClick={() => { setSort2(null, "desc"); setCurrentPage(1); }}
                  className="hidden lg:inline text-xs text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300 underline decoration-dotted"
                  title="Remove the secondary sort"
                >
                  Clear 2nd sort
                </button>
              )}
              <label className="flex items-center gap-1.5 text-xs md:text-sm text-zinc-500">
                <span>Rows</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-1 text-xs md:text-sm text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 focus:outline-none cursor-pointer"
                >
                  {[1, 2, 3, 5, 10, 25, 50, 100].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {totalPages > 1 && (
              <ChartPager
                size="toolbar"
                label={`${currentPage.toLocaleString()} / ${totalPages.toLocaleString()}`}
                canPrev={currentPage > 1}
                canNext={currentPage < totalPages}
                onPrev={() => setCurrentPage((p) => Math.max(1, p - 1))}
                onNext={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                noun="page"
              />
            )}
          </div>
        )}
        </>
        )}
      </div>
      </div>
      ))}

      {triageModal}

      {/* Fixed image preview portal */}
      <div
        id="image-preview"
        className="fixed z-[9999] w-48 h-48 rounded shadow-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 pointer-events-none overflow-hidden"
        style={{ display: 'none' }}
      >
        <img alt="" className="block w-48 h-48 object-cover" />
      </div>
    </div>
    {/* Capped, the cell ends where the table does, so the sticky panel stops level with it. */}
    {summaryTriage && triageSidebar ? <div className="relative" style={summaryCapped ? { height: summaryBox!.top + summaryBox!.height } : undefined}>{triageSidebar}</div> : triageSidebar}
    </div>
  );
}
