"use client";

import { useAssessmentText } from "@/hooks/dashboard/useAssessmentText";
import { usePlace } from "@/hooks/dashboard/usePlace";
import { loadPlaceAwaiting, placeListAddress } from "@/lib/species-lists/place-awaiting";
import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { matchesGbifRanges, type GbifRangeKey } from "@/lib/gbif-records";
import { matchesMatchFilter } from "@/lib/gbif-match";
import { creditMatcher } from "@/lib/credit-match";
import { matchesYearRanges, matchesAssessmentYears, creditNames as creditNamesOf } from "@/lib/species-filters";
import { speciesMatchesNode, findNode, matchesBreakdownName } from "@/lib/taxonomy-utils";
import { loadsBySubgroup, speciesSourceIds, uniqueSpecies } from "@/lib/dashboard/species-sources";
import { search } from "@/lib/search-shards/client";
import { type RedListSpecies } from "@/hooks/useRedListSpeciesQuery";
import { useTaxonPhoto } from "@/hooks/useTaxonPhoto";
import { isOutdated } from "@/lib/outdated";

import { getLastSearchResult, clearLastSearchResult, type SearchResult } from "@/components/SpeciesSearchBar";
import { previewFromSearchResult } from "@/components/redlist/species-preview";
import { inGbifMode, knownCredits, type DetailTab, type Species, visibleTab } from "@/lib/dashboard/values";
import { DEFAULT_DETAIL_TAB } from "@/lib/filter-params";
import {  } from "@/components/dashboard/parts";
import type { DashboardFiltersState } from "@/hooks/dashboard/useDashboardFilters";
import { type SynInfo } from "@/hooks/dashboard/types";

/** The species of the selected taxa: loading them, the per-filter predicates
 *  the charts and table share, and which species is open on which tab. */
export function useDashboardSpecies(input: DashboardFiltersState) {
  const {
    breakdownFilter, cache, dataAsOf, exactFilters, gbifRanges, gbifRecordMode, isNewAssessments,
    searchFilter, selectedAssessmentYears, selectedAssessors,
    selectedContributors, selectedDescribedYears, selectedFacilitators,
    selectedInstitutions, selectedMatch, selectedReviewers, selectedRow, selectedSubgroups, selectedTaxa,
    setSpeciesParam, setTabParam, speciesApiUrl, taxonRank, placeHere,
    urlSpecies, urlTab, assessmentTextQuery, textFuzzy, assessmentScope, filters,
  } = input;
  // The Place filter's species, the "place" axis of speciesFilter.
  const { placeState, matchesPlace } = usePlace(filters.place);
  /**
   * In a place, the awaiting list is the place's own (docs/specs/place.md, R22):
   * its species' rows asked for by key, kept under the answer they were asked
   * for. Only where the reader is in the place: a place that is a filter on
   * another view's taxon narrows that taxon's whole list, as any filter does.
   */
  const placeList = isNewAssessments && !assessmentScope && placeHere ? placeState : null;
  const placeAnswer = placeList?.answer ?? null;
  const listUrl = useCallback((taxonId: string, categoryParam: string) => {
    const url = speciesApiUrl(taxonId, categoryParam);
    return placeList ? placeListAddress(url, placeAnswer?.id ?? null) : url;
  }, [speciesApiUrl, placeList, placeAnswer]);
  const error = useMemo(() => {
    if (selectedTaxa.size === 0) return null;
    const fetchSet = speciesSourceIds(selectedTaxa, selectedSubgroups, isNewAssessments);
    const categoryParam = isNewAssessments ? "&category=NE" : "";
    for (const t of fetchSet) {
      const err = cache.errors[listUrl(t, categoryParam)];
      if (err) return err;
    }
    return null;
  }, [selectedTaxa, selectedSubgroups, isNewAssessments, cache.errors, listUrl]);

  // Determine which taxa need fetching, and request them from the shared cache
  useEffect(() => {
    if (selectedTaxa.size === 0) return;

    // In new-assessments mode, a drill-down fetches the SUB-GROUP directly so a sub-group of
    // a too-large aggregate (e.g. crustaceans under invertebrates, beetles under insects)
    // loads on its own instead of being filtered out of the parent's empty (tooLarge) result.
    // A Specialist Group does in either view (lib/dashboard/species-sources.ts).
    const fetchSet = speciesSourceIds(selectedTaxa, selectedSubgroups, isNewAssessments);
    const categoryParam = isNewAssessments ? "&category=NE" : "";

    // If "all" is already cached, no individual fetches needed — "all" data covers everything.
    // Not a tooLarge "all" (new-assessments): that has no rows, so each taxon is still fetched.
    const allCached = cache.entries[listUrl("all", categoryParam)];
    if (allCached && !allCached.tooLarge && !selectedTaxa.has("all")) return;

    // A place's awaiting list waits for the place's answer, which names its species.
    if (placeList && !placeAnswer) return;
    const keys = placeAnswer ? [...placeAnswer.records.keys()] : null;
    for (const taxonId of fetchSet) {
      cache.request(listUrl(taxonId, categoryParam), keys ? (signal) => loadPlaceAwaiting(taxonId, keys, signal) : undefined);
    }
  // cache.entries (for the "all" fast-path check above) + cache.request
  // specifically, not the whole cache object: the linter conservatively wants
  // the whole object for any method call off a hook-returned value, but
  // cache.request's identity only ever changes together with cache.entries (see
  // SpeciesCacheContext) — depending on the whole object would additionally
  // re-run this on every loadingUrls/errors-only update.
  }, [selectedTaxa, selectedSubgroups, isNewAssessments, cache.entries, cache.request, listUrl, placeList, placeAnswer]); // eslint-disable-line react-hooks/exhaustive-deps

  // "Loading" means one of the currently-relevant URLs is still in flight —
  // deliberately not "is anything in the shared cache loading", which can include
  // requests for a selection the user has already moved on from.
  const speciesLoading = useMemo(() => {
    if (selectedTaxa.size === 0) return false;
    const fetchSet = speciesSourceIds(selectedTaxa, selectedSubgroups, isNewAssessments);
    const categoryParam = isNewAssessments ? "&category=NE" : "";
    return fetchSet.some(t => cache.loadingUrls.has(listUrl(t, categoryParam)));
  }, [selectedTaxa, selectedSubgroups, isNewAssessments, cache.loadingUrls, listUrl]);

  // Merge species from all fetched taxa relevant to current selection
  const assessedSpecies = useMemo(() => {
    if (selectedTaxa.size === 0) return [];
    const categoryParam = isNewAssessments ? "&category=NE" : "";
    // If "all" is cached for this mode, use it directly (unless it's a tooLarge "all",
    // which has no rows and so covers nothing).
    const allEntry = cache.entries[listUrl("all", categoryParam)];
    if (allEntry && !allEntry.tooLarge) return allEntry.species;
    // In new-assessments mode a drill-down is fetched per sub-group, so merge those caches
    // when sub-groups are selected; otherwise merge the per-taxon caches.
    const sourceIds = speciesSourceIds(selectedTaxa, selectedSubgroups, isNewAssessments);
    let merged: RedListSpecies[] = [];
    for (const taxonId of sourceIds) {
      const entry = cache.entries[listUrl(taxonId, categoryParam)];
      if (entry) merged = merged.concat(entry.species);
    }
    return sourceIds.length > 1 ? uniqueSpecies(merged) : merged;
  }, [selectedTaxa, selectedSubgroups, cache.entries, isNewAssessments, listUrl]);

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
    // Species fetched per sub-group (new-assessments mode, or a Specialist Group) are the
    // sub-group's whatever taxon they sit under, so the speciesMatchesNode filter below is
    // authoritative — skip the parent taxon_id filter, which would otherwise drop them
    // (also when the taxon's rows are loaded beside a group's, for another kind of sub-group).
    if (selectedTaxa.size > 0 && !selectedTaxa.has("all") && !loadsBySubgroup(selectedSubgroups, isNewAssessments)) {
      // Display-root entries (the 8 taxa) match by taxon_id. Any selected taxon
      // that isn't a taxonomy node — an arbitrary rank like ?taxa=turdidae or
      // ?taxa=panthera — is matched against the species' own class/order/family/genus
      // (#261). Genus as the server's resolveWhere has it (genusOfRow).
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
      filtered = filtered.filter(s => matchesBreakdownName(s, breakdownFilter.rank, breakdownFilter.name));
      // An id list, from a link made before #715 (assessed species only: such
      // links always came with view=reassessments).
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

  const resolvePhoto = useTaxonPhoto(taxaFilteredSpeciesBase, selectedRow, taxonRank, !placeList);
  // Whether the current selection's species list has been fetched at all —
  // speciesLoading alone is also false in the render before the fetch starts,
  // which would otherwise read as "no species, show the icon".
  const speciesListFetched = useMemo(() => {
    if (selectedTaxa.size === 0) return false;
    const categoryParam = isNewAssessments ? "&category=NE" : "";
    const allEntry = cache.entries[listUrl("all", categoryParam)];
    if (allEntry && !allEntry.tooLarge) return true;
    const ids = speciesSourceIds(selectedTaxa, selectedSubgroups, isNewAssessments);
    return ids.every((t) => cache.entries[listUrl(t, categoryParam)]);
  }, [selectedTaxa, selectedSubgroups, isNewAssessments, cache.entries, listUrl]);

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

  // The year filters for one bar's worth of selection (the charts' hover
  // previews); the rules themselves are lib/species-filters'.
  const matchesYearRangeFilter = useCallback(
    (assessmentDate: string | null, yearRanges: Set<string>): boolean => matchesYearRanges(assessmentDate, yearRanges, dataAsOf),
    [dataAsOf]);
  // Its values are years (the chart's bars) or month ranges (a triage box): lib/assessment-date-range.
  const matchesAssessmentYearFilter = useCallback(
    (assessmentDate: string | null, years: Set<string> = selectedAssessmentYears): boolean => matchesAssessmentYears(assessmentDate, years),
    [selectedAssessmentYears]);

  // Helper to check if species matches GBIF observation range filter
  // Every GBIF Records selection (six: Total / New / % New, each all records or
  // georeferenced) must hold, the way assessors and reviewers combine. `skip`
  // is the chart's own key, so its bars keep showing what clicking would select.
  const matchesGbifFilters = useCallback((s: Species, skip?: GbifRangeKey): boolean =>
    matchesGbifRanges(s, gbifRanges, skip), [gbifRanges]);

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

  // The names on each credit line of the latest assessment (lib/species-filters).
  const getSpeciesAssessors = creditNamesOf.assessors;
  const getSpeciesReviewers = creditNamesOf.reviewers;
  // Facilitators are the individuals behind an organisational assessor. Every
  // bird assessment credits "BirdLife International" as the assessor, so the
  // assessor filter cannot pick out one person's work — the facilitator can.
  const getSpeciesFacilitators = creditNamesOf.facilitators;
  // Contributors are credited without being assessor or reviewer — workshop
  // participants, data providers. The longest of the credit lines by a distance
  // (~8.5 names per assessment), so this is the costliest getter to run.
  const getSpeciesContributors = creditNamesOf.contributors;
  const getSpeciesInstitutions = creditNamesOf.institutions;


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
  // The five, for the page's filter (speciesFilter) to match credits the same way.
  const creditTests = useMemo(
    () => ({ assessors: assessorTest, reviewers: reviewerTest, facilitators: facilitatorTest, contributors: contributorTest, institutions: institutionTest }),
    [assessorTest, reviewerTest, facilitatorTest, contributorTest, institutionTest]);

  // The GBIF matching reconciliation card's filter (lib/gbif-match.ts), the "revision" axis of
  // speciesFilter: every chart's cross-filter applies it, and the card's own tally skips it.
  const matchesGbifMatch = useCallback((s: Species): boolean => matchesMatchFilter(s, selectedMatch), [selectedMatch]);

  // The Assessment text filter's matches, the "text" axis of speciesFilter.
  const { assessmentText, matchesText } = useAssessmentText(assessmentTextQuery, textFuzzy, assessmentScope);
  /**
   * Whether the charts and the list have what they need to draw: the species,
   * and the answers the server gives (a text search's matches, a place's
   * species). Each shows its spinner until all are in, rather than drawing the
   * unfiltered group and then jumping to the matches.
   */
  const answerPending = assessmentText.loading || placeState.loading;
  const chartsLoading = (speciesLoading && assessedSpecies.length === 0) || answerPending;


  // Lazy assessment-history cache, keyed by sis_taxon_id. The species list no
  // longer carries the full history array; it's fetched when a detail row opens.
  const [assessmentHistory, setAssessmentHistory] = useState<Record<number, Species["previous_assessments"]>>({});
  const [synonymsBySpecies, setSynonymsBySpecies] = useState<Record<string, SynInfo>>({});

  // Row expansion state (initialized from URL params if present)
  const [selectedSpeciesKey, setSelectedSpeciesKeyRaw] = useState<string | null>(urlSpecies);
  const [activeDetailTab, setActiveDetailTabRaw] = useState<DetailTab>(visibleTab(urlTab));
  // Track which tabs have been visited so we only mount (and fetch data for) a tab on first click
  const [visitedTabs, setVisitedTabs] = useState<Set<string>>(new Set([visibleTab(urlTab)]));
  const urlSpeciesHandledRef = useRef(false);
  // Track whether a tab change was initiated programmatically (click) vs URL navigation (popstate)
  const programmaticTabChangeRef = useRef(false);
  // Wrap setters to sync with URL
  // `tab`: open it on that tab, not the first (Taxonomy).
  const setSelectedSpeciesKey = useCallback((key: string | null, opts?: { replace?: boolean; tab?: DetailTab }) => {
    const tab = opts?.tab ?? DEFAULT_DETAIL_TAB;
    setSelectedSpeciesKeyRaw(key);
    setSpeciesParam(key, tab, opts?.replace === true);
    if (key != null) {
      setActiveDetailTabRaw(tab);
      setVisitedTabs(new Set([tab]));
    }
  }, [setSpeciesParam]);

  const setActiveDetailTab = useCallback((tab: DetailTab) => {
    setActiveDetailTabRaw(tab);
    programmaticTabChangeRef.current = true;
    setTabParam(tab);
    setVisitedTabs(prev => {
      if (prev.has(tab)) return prev;
      const next = new Set(prev);
      next.add(tab);
      return next;
    });
  }, [setTabParam]);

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
      urlSpeciesHandledRef.current = false; // allow auto-page-navigate for new species
    } else {
      // `species=` is gone — close the detail panel. Not just the back button:
      // navigating to another taxa/sub-group row drops the species drill-down
      // with it (SPECIES_SCOPED_RESET in useFilterParams), and without this the
      // row expansion is local state that would keep the old species' panel
      // open under a table it no longer belongs to.
      setSelectedSpeciesKeyRaw(null);
      setActiveDetailTabRaw(DEFAULT_DETAIL_TAB);
      setVisitedTabs(new Set([DEFAULT_DETAIL_TAB]));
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
    const bulkUrl = listUrl(bulkTaxon, isNewAssessments ? "&category=NE" : "");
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
      // With `search=` the list is this one species, and there is no page
      // to turn to. Without it (the panes open the species beside its
      // group's whole list) the list still has to turn to the species' page.
      urlSpeciesHandledRef.current = !!searchFilter;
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

  // The selection's assessed species, and its awaiting ones, whatever the view,
  // for the header's # Described panel (lib/described-sum.ts): a view loads only
  // its own rows, so the panel asks for the others (requestSumRows) when it
  // opens. Null until they're all in (or, for a too-large awaiting list, for
  // good). Only for node selections (the header's), matched as each view
  // matches them.
  const sumRowsOf = useCallback((category: "" | "&category=NE"): RedListSpecies[] | null => {
    if (selectedTaxa.size === 0) return null;
    const ne = category !== "";
    const bySubgroup = loadsBySubgroup(selectedSubgroups, ne);
    const all = cache.entries[speciesApiUrl("all", category)];
    let rows: RedListSpecies[] = [];
    if (all && !all.tooLarge) rows = all.species;
    else {
      const sources = speciesSourceIds(selectedTaxa, selectedSubgroups, ne);
      for (const t of sources) {
        const e = cache.entries[speciesApiUrl(t, category)];
        if (!e || e.tooLarge) return null;
        rows = rows.concat(e.species);
      }
      if (sources.length > 1) rows = uniqueSpecies(rows);
    }
    const roots = [...selectedTaxa].filter((t) => t !== "all" && findNode(t));
    return rows.filter((s) => (s.category === "NE") === ne
      && (bySubgroup || selectedTaxa.has("all") || (s.taxon_id != null && selectedTaxa.has(s.taxon_id)) || (ne && roots.some((t) => speciesMatchesNode(s, t))))
      && (selectedSubgroups.size === 0 || [...selectedSubgroups].some((sg) => speciesMatchesNode(s, sg))));
  }, [selectedTaxa, selectedSubgroups, cache.entries, speciesApiUrl]);
  const sumAssessedRows = useMemo(() => sumRowsOf(""), [sumRowsOf]);
  const sumAwaitingRows = useMemo(() => sumRowsOf("&category=NE"), [sumRowsOf]);
  // A failed request for them: the panel says so, and asking again retries.
  const sumError = useMemo(() => speciesSourceIds(selectedTaxa, selectedSubgroups, false).some((t) => cache.errors[speciesApiUrl(t, "")])
    || speciesSourceIds(selectedTaxa, selectedSubgroups, true).some((t) => cache.errors[speciesApiUrl(t, "&category=NE")]),
    [selectedTaxa, selectedSubgroups, cache.errors, speciesApiUrl]);
  const requestSumRows = useCallback((awaiting = false) => {
    for (const t of speciesSourceIds(selectedTaxa, selectedSubgroups, false)) cache.request(speciesApiUrl(t, ""));
    if (awaiting) for (const t of speciesSourceIds(selectedTaxa, selectedSubgroups, true)) cache.request(speciesApiUrl(t, "&category=NE"));
  }, [selectedTaxa, selectedSubgroups, cache.request, speciesApiUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  // Clear preview once the species appears in bulk-loaded data
  useEffect(() => {
    if (!singleSpeciesPreview) return;
    if (assessedSpecies.some(s => s.species_key === singleSpeciesPreview.species_key)) {
      setSingleSpeciesPreview(null);
    }
  }, [assessedSpecies, singleSpeciesPreview]);

  return {
    error, speciesLoading,
    assessedSpecies, taxaFilteredSpeciesBase, resolvePhoto, speciesListFetched, listUrl,
    taxaFilteredSpeciesNoPreview, matchesYearRangeFilter, matchesAssessmentYearFilter, matchesGbifFilters,
    describedYearBucket, matchesDescribedYearFilter, getSpeciesAssessors, getSpeciesReviewers,
    getSpeciesFacilitators, getSpeciesContributors, getSpeciesInstitutions,
    assessorTest, reviewerTest,
    facilitatorTest, institutionTest, creditTests, matchesGbifMatch, assessmentText, matchesText, placeState, matchesPlace, answerPending, chartsLoading,
    assessmentHistory, setAssessmentHistory, synonymsBySpecies, setSynonymsBySpecies, selectedSpeciesKey,
    activeDetailTab, visitedTabs, urlSpeciesHandledRef, setSelectedSpeciesKey, setActiveDetailTab,
    singleSpeciesPreview, sumAssessedRows, sumAwaitingRows, requestSumRows, sumError,
  };
}

export type DashboardSpeciesState = ReturnType<typeof useDashboardSpecies>;
