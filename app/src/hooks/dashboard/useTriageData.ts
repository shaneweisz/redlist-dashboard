"use client";

import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  gbifRecordCount,
  gbifRecordsSinceAssessment,
  type GbifRecordMode,
  gbifKeyParts,
  gbifBucketsFor,
  gbifBucket,
  gbifMetricValue,
  gbifSelectionInterval,
  inGbifSelection,
  type GbifRangeKey,
} from "@/lib/gbif-records";
import { assessmentValueYearsAgo } from "@/lib/assessment-date-range";
import { ALPHA2_TO_NAME } from "@/lib/countries";
import { faoAreaLabel, placesOf } from "@/lib/fao-areas";
import { CATEGORY_COLORS, TAXA } from "@/config/taxa";
import { nameSearchPredicate, yearRangeOf, YEAR_RANGES, speciesFilter, type FilterAxis } from "@/lib/species-filters";
import { speciesMatchesNode } from "@/lib/taxonomy-utils";
import { inTriageRowSelection, toPlotY, triageXExtent, inTriageSelection, rowY, triageTest, type PriorityBox, type PriorityPoint, type TriageRect, type TriageRow, type TriageZoom, type YScale } from "@/components/redlist/PriorityScatter";
import { type TriageGroup } from "@/hooks/useFilterParams";
import { parseCriteriaCodes } from "@/lib/criteria";
import { matchesHabitatFilter as matchesHabitatCriteria } from "@/lib/habitat-filter";
import { usePinnedSpecies } from "@/hooks/usePinnedSpecies";
import { yearsSince } from "@/lib/outdated";

import {
  REALM_ORDER, REGIONAL_ONLY_CATEGORIES, SKIP_CATEGORIES, SKIP_OBS, SKIP_PRIORITY, SKIP_TRIAGE,
  SKIP_TRIAGE_ROWS, SKIP_YEARS, THREATENED_SET, TRIAGE_LEGEND, TRIAGE_ROWS_PER_PAGE, assessedYearsAgo,
  inGbifMode, priorityOf, skipSet, type Species,
} from "@/lib/dashboard/values";
import {  } from "@/components/dashboard/parts";
import type { DashboardFiltersState } from "@/hooks/dashboard/useDashboardFilters";
import type { PanesHookState } from "@/hooks/dashboard/usePanes";
import type { DashboardSpeciesState } from "@/hooks/dashboard/useDashboardSpecies";
import { createHoverPreviewStore } from "@/lib/dashboard/hover-preview";

/** What the triage plots: its axes, the species as points or grouped rows,
 *  the box drawn on it, and what a hover elsewhere on the page previews. */
export function useTriageData(input: DashboardFiltersState & DashboardSpeciesState & PanesHookState) {
  const {
    YEARS_PAGE_SIZE, assessorTest, birdsOnly, creditTests, dataAsOf, facilitatorTest, filterKey, filters,
    gbifChartKey, gbifRanges, gbifRecordMode, getSpeciesAssessors, getSpeciesContributors,
    getSpeciesFacilitators, getSpeciesInstitutions, getSpeciesReviewers, habitatBreadth, homeAllSpecies,
    institutionTest, isNewAssessments, matchesAssessmentYearFilter, matchesDescribedYearFilter,
    onCountryView, onHome, reviewerTest, searchFilter, selectedAssessmentYears, selectedAssessors,
    selectedCountries, selectedFacilitators, selectedHabitatImportance, selectedHabitatSeasons,
    selectedHabitatSuitability, selectedInstitutions, selectedReviewers, selectedSubgroups, selectedSystems,
    selectedTaxa, setSelectedAssessors, setSelectedCountries, setSelectedFacilitators,
    setSelectedInstitutions, setSelectedReviewers, setSelectedSystems, setTriageAxis, setYearsPage,
    showNewCounts, singleSpeciesPreview, summarySpecies, summaryTriage, taxaFilteredSpeciesBase,
    taxaFilteredSpeciesNoPreview, threatsScope, triageGroup, triageInSidebar, triageKey, triageNeMode,
    triageSelection, triageSidebarCollapsed, yearsChartMode, yearsPage,
    panesActive, panesTriageVisible,
  } = input;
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

  useEffect(() => {
    setMounted(true);
  }, []);

  const {
    pinnedSpecies, pinnedSet, togglePinned,
    draggedSpecies, dragOverSpecies,
    handleDragStart, handleDragOver, handleDragLeave, handleDrop, handleDragEnd,
  } = usePinnedSpecies(isNewAssessments);

  // ── Cross-filter chart data (client-computed) ────────────────────────

  // Case-insensitive whatever casing the URL carries (see nameSearchPredicate).
  const matchesSearch = useMemo(() => nameSearchPredicate(searchFilter), [searchFilter]);

  // ── One filter predicate for every cross-filter chart ────────────────
  //
  // lib/species-filters' speciesFilter over the URL state: every chart, the
  // chip counts and the species table go through it, each passing the axes it
  // leaves out (the SKIP_* sets). The two that add to it say so where they do
  // (the table: Year Described and starred; the Year Described chart keeps its
  // own shorter list).
  //
  // Rebuilt when a filter changes (filterKey: the filters by value, so opening
  // a species or sorting leaves every chart's memo alone), not when `filters`,
  // the whole URL state, changes identity.
  const activeFilter = useMemo(
    () => speciesFilter(filters, { asOf: dataAsOf, gbifChartKey, triageGbifKey: priorityKey, creditTests, matchesTriage: matchesPriorityBox }),
    [filterKey, dataAsOf, gbifChartKey, priorityKey, creditTests, matchesPriorityBox]); // eslint-disable-line react-hooks/exhaustive-deps -- filterKey stands for filters
  const matchesFilters = activeFilter.matches;
  const {
    assessors: matchesAssessorsFilter, reviewers: matchesReviewersFilter, facilitators: matchesFacilitatorsFilter,
    contributors: matchesContributorsFilter, institutions: matchesInstitutionsFilter,
  } = activeFilter.credit;

  // Category chart: apply all filters EXCEPT category
  const categoryDataWithPercent = useMemo(() => {
    const counts: Record<string, number> = {};
    taxaFilteredSpecies.forEach(s => {
      if (s.category === "NE") return;
      if (!matchesFilters(s, SKIP_CATEGORIES)) return;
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
  }, [taxaFilteredSpecies, matchesFilters]);

  // Year chart: apply all filters EXCEPT year range AND outdated (see
  // taxaFilteredSpeciesBase above) — buckets align exactly with the
  // isOutdated() threshold (>10 years) so the Outdated toggle mutes rather than
  // zeroes out the buckets that don't match.
  const assessmentYearData = useMemo(() => {
    const ranges = YEAR_RANGES.map((r) => ({ ...r, count: 0 }));
    const byRange: Record<string, number> = Object.fromEntries(ranges.map((r, i) => [r.range, i]));
    taxaFilteredSpeciesBase.forEach(s => {
      if (!matchesFilters(s, SKIP_YEARS)) return;
      if (!s.assessment_date || s.category === "NE") return;
      // To dataAsOf, and by the same rule as a bar click filters by (see
      // matchesYearRangeFilter), so a bar selects exactly what it counts.
      const range = yearRangeOf(yearsSince(s.assessment_date, dataAsOf));
      if (range != null) ranges[byRange[range]].count++;
    });
    const total = ranges.reduce((sum, r) => sum + r.count, 0);
    return ranges.map(r => ({
      ...r,
      label: `${r.count.toLocaleString()} (${total > 0 ? Math.round((r.count / total) * 100) : 0}%)`,
    }));
  }, [taxaFilteredSpeciesBase, matchesFilters, dataAsOf]);

  // Assessments-by-year chart  }, [taxaFilteredSpeciesBase, matchesFilters]);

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
    [assessmentYearsByYearData, yearsPage, YEARS_PAGE_SIZE]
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
  }, [yearsChartMode, yearsTotalPages, setYearsPage]);
  // Clamp yearsPage into the valid range when the dataset shrinks beneath it,
  // but preserve the user's current page otherwise so cross-filter tweaks
  // don't bounce them away from the years they were browsing.
  useEffect(() => {
    if (yearsPage > yearsTotalPages - 1) {
      setYearsPage(Math.max(0, yearsTotalPages - 1));
    }
  }, [yearsPage, yearsTotalPages, setYearsPage]);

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
  // Kept in a store, not state: only the scatter that draws the preview
  // re-renders as the pointer moves, not the charts and table under it.
  const [hoverStore] = useState(() => createHoverPreviewStore<Species>());
  // Only while the panel is open: closed, a hover sets nothing (and costs no render).
  const triageHoverOn = panesActive ? panesTriageVisible : triageInSidebar && !triageSidebarCollapsed;
  // A click on a hovered row navigates, and its row may never see the pointer
  // leave: a preview belongs to the selection it was made under, and one
  // made under another is ignored (activePreview).
  const hoverScopeRef = useRef(selectedTaxa);
  useEffect(() => { hoverScopeRef.current = selectedTaxa; }, [selectedTaxa]);
  // Hovering a summary-table row or a country still re-renders the page, as
  // every hover did when the preview was state, and a new selection still
  // renders twice (the render-time reset below). Both are kept on purpose: in
  // development the number of history entries a taxon click leaves (the known
  // double push) changed without them. Bars, chips and the legend, whose
  // clicks only replace the URL, re-render the triage alone.
  const [navigationHover, setNavigationHover] = useState<unknown>(null);
  const [triageHoverTaxa, setTriageHoverTaxa] = useState(selectedTaxa);
  if (triageHoverTaxa !== selectedTaxa) {
    setTriageHoverTaxa(selectedTaxa);
    if (navigationHover !== null) setNavigationHover(null);
  }
  /** Preview `match` on the scatter, under an id naming what is hovered (the
   *  same id keeps the current preview); null clears it. */
  const previewOnTriage = useCallback((id: string | null, match?: (s: Species) => boolean) => {
    hoverStore.preview(id, match, hoverScopeRef.current);
  }, [hoverStore]);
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
    if (id == null) previewOnTriage(null);
    else previewOnTriage(`taxon:${id}`, TAXA.some((t) => t.id === id) ? (s) => s.taxon_id === id : (s) => speciesMatchesNode(s, id));
    setNavigationHover(hoverStore.get());
  }, [previewOnTriage, hoverStore]);
  const hoverCountry = useCallback((code: string | null) => {
    previewOnTriage(code && `country:${code}`, (s) => placesOf(s).includes(code!));
    setNavigationHover(hoverStore.get());
  }, [previewOnTriage, hoverStore]);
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
  // Each plotted dot's species, for matching a hover against.
  const triagePointSpecies = useMemo(() => {
    const byKey = new Map<string, Species>();
    for (const s of summaryTriage ? (summarySpecies ?? []) : taxaFilteredSpecies) byKey.set(s.species_key, s);
    return triagePoints.map((p) => byKey.get(p.key));
  }, [triagePoints, summaryTriage, summarySpecies, taxaFilteredSpecies]);

  return {
    priorityKey, changePriorityKey, neTriageMode, changeNeTriageMode, triageDefaultGroup, triageGroupOn,
    triageFacet, changeTriageGroup, triageScale, triageAsOfYear, triageSelectionEff, matchesPriorityBox,
    taxaFilteredSpecies, mounted, pinnedSpecies, pinnedSet, togglePinned, draggedSpecies, dragOverSpecies,
    handleDragStart, handleDragOver, handleDragLeave, handleDrop, handleDragEnd, matchesSearch,
    matchesFilters, matchesAssessorsFilter, matchesReviewersFilter, matchesFacilitatorsFilter,
    matchesContributorsFilter, matchesInstitutionsFilter, categoryDataWithPercent, assessmentYearData,
    assessmentYearsByYearData, yearsTotalPages, paginatedAssessmentYearsData, yearsGlobalMax, gbifObsData,
    triageRowData, triageZoomCtx, setTriageZoomState, triageZoom, triageRowSearch, setTriageRowSearch,
    triageRowsShown, triageRowsPerPage, triageRowPageCount, triageRowPage, setTriageRowPage, priorityPoints,
    triageLegend, triageAllYearsCtx, setTriageAllYearsState, triageAllYears, priorityExtent, nePoints,
    neNoYear, neExtent, triagePoints, triageSpeciesCount, triageRangesActive, priorityBox, priorityInBox,
    triagePageRowsCounted, triageCanZoom, hoverStore, triageHoverOn, previewOnTriage, barHover, hoverEnter,
    hoverLeave, hoverTaxon, hoverCountry, matchCriterion, matchThreat, matchHabitat, creditNames,
    summaryWrapRef, summaryBox, countryPicked, triagePointSpecies,
  };
}

export type TriageDataState = ReturnType<typeof useTriageData>;
