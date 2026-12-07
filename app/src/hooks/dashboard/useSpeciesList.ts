"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { loadAssessmentScopes, loadScopeHistory } from "@/components/redlist/ScopedRedListAssessments";
import { ALPHA2_TO_NAME } from "@/lib/countries";
import { pickPlace, placeName } from "@/lib/fao-areas";
import { findNode } from "@/lib/taxonomy-utils";
import { isFlagged } from "@/lib/col-revision";
import { isScopeLayout, type SortField } from "@/hooks/useFilterParams";
import { useSpeciesRowDetails } from "@/hooks/useSpeciesRowDetails";

import { compareBy } from "@/lib/species-sort";
import { prefetchColProvenanceAll } from "@/components/redlist/revision-tooltips";
import { SKIP_NONE, type Species } from "@/lib/dashboard/values";
import {  } from "@/components/dashboard/parts";
import type { DashboardFiltersState } from "@/hooks/dashboard/useDashboardFilters";
import type { DashboardSpeciesState } from "@/hooks/dashboard/useDashboardSpecies";
import type { TriageDataState } from "@/hooks/dashboard/useTriageData";
import type { ChartDataState } from "@/hooks/dashboard/useChartData";

/** The filtered, sorted and paged species list, the searched single species,
 *  sorting, and the lazily fetched per-row details. */
export function useSpeciesList(input: DashboardFiltersState & DashboardSpeciesState & TriageDataState & ChartDataState) {
  const {
    PAGE_SIZE, assessmentHistory, assessmentScope, cache, colFilterActive, currentPage,
    exitLayoutModeForTaxon, filterKey, getSpeciesAssessors, getSpeciesContributors, getSpeciesFacilitators,
    getSpeciesInstitutions, getSpeciesReviewers, habitatBreadth, habitatImportanceActive,
    habitatSeasonsActive, habitatSuitabilityActive, isNewAssessments, layoutMode,
    matchesDescribedYearFilter, matchesFilters, onCountryView, onHome, pageSize, panesActive, pinnedSet, pinnedSpecies,
    priorityBox, selectedAssessmentCounts, selectedCriteria, selectedGrowthForms, selectedHabitat,
    selectedMovementPatterns, selectedPopulationTrends, selectedSpeciesKey, selectedSubgroups,
    selectedSystems, selectedTaxa, setAssessmentHistory, setCurrentPage, setSelectedCountries,
    setSelectedSpeciesKey, setSelectedTaxa, setSort, setSort2, setSynonymsBySpecies, setTriageSelection,
    showOnlyStarred, singleSpeciesPreview, sortDirection, sortDirection2, sortField, sortField2,
    speciesApiUrl, synonymsBySpecies, taxaFilteredSpecies, triageInSidebar, triagePoints, urlSpecies,
    urlSpeciesHandledRef, visitedTabs, error, resolvePhoto, speciesListFetched,
  } = input;
  // ── Client-side filtering and sorting ──────────────────────────────
  const { filteredSpecies, sortedSpecies } = useMemo(() => {
    // Every filter (matchesFilters, skipping nothing), plus two the charts
    // don't apply: the Year Described selection, on NE rows only (the only
    // ones carrying described_year; the triage scatter applies it too), and
    // Starred.
    const filtered = taxaFilteredSpecies.filter((s) =>
      matchesFilters(s, SKIP_NONE)
      && (s.category !== "NE" || matchesDescribedYearFilter(s.described_year))
      && (!showOnlyStarred || pinnedSet.has(s.species_key)));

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
  }, [taxaFilteredSpecies, matchesFilters, matchesDescribedYearFilter, showOnlyStarred, pinnedSet, pinnedSpecies, sortField, sortDirection, sortField2, sortDirection2, isNewAssessments]);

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
  // The taxon header's photo, once there is a list (or there never will be one) to pick it from.
  const resolveTaxonPhoto = () => resolvePhoto(!!(speciesListFetched || neTooLarge || error));

  // ── Client-side pagination ─────────────────────────────────────────
  const totalFiltered = filteredSpecies.length;
  const totalPages = Math.ceil(sortedSpecies.length / PAGE_SIZE);
  // Memoised: as a bare slice this was a new array on every render, which made
  // paginatedSpecies new too and re-ran every effect keyed on the page's rows.
  const paginatedSpeciesBase = useMemo(
    () => sortedSpecies.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE),
    [sortedSpecies, currentPage, PAGE_SIZE]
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

  // The page's rows for the per-row data effects below (thumbnails, criteria,
  // history, synonyms), changing identity only when the page shows different
  // species. paginatedSpecies itself is rebuilt by anything that re-filters or
  // re-sorts to the same rows (a record-mode switch, a filter that drops
  // nothing on this page), and each rebuild used to abort the page's requests
  // in flight and start them again. The effects read only what identifies a
  // species (its keys, names, classification, category), which such a rebuild
  // doesn't change, so rows from an earlier build of the same page serve.
  const pageRowsKey = paginatedSpecies.map((s) => s.species_key).join("|");
  const pageRows = useMemo(() => paginatedSpecies, [pageRowsKey]); // eslint-disable-line react-hooks/exhaustive-deps -- keyed on the rows' keys, see above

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
    // In the panes the open species is the pane's only row, already at its top.
    if (!panesActive) row.scrollIntoView({ behavior: "smooth", block: "start" });
    setScrollToSpecies(null);
  }, [scrollToSpecies, sortedSpecies, pageSize, currentPage, setCurrentPage, panesActive]);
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

  // Reset to page 1 when any filter changes. Keyed on the hook's one
  // serialised filter key, not a hand-kept list of filters: the list named a
  // dozen and the rest (threats, habitat, criteria, three of the credits, the
  // CoL and GBIF match filters...) left the table part-way through a new list.
  useEffect(() => {
    setCurrentPage(1);
  }, [filterKey, showOnlyStarred, setCurrentPage]);
  // And whenever the page is past the last one (a shorter list from something
  // that isn't a filter: the record mode, the view).
  useEffect(() => {
    if (currentPage > Math.max(1, totalPages)) setCurrentPage(1); // corrects a page left out of range
  }, [currentPage, totalPages, setCurrentPage]);

  // Auto-navigate to the page containing the URL-selected species
  useEffect(() => {
    if (urlSpeciesHandledRef.current || selectedSpeciesKey == null || sortedSpecies.length === 0) return;
    const idx = sortedSpecies.findIndex(s => s.species_key === selectedSpeciesKey);
    if (idx >= 0) {
      const page = Math.floor(idx / PAGE_SIZE) + 1;
      setCurrentPage(page);
      urlSpeciesHandledRef.current = true;
    }
  }, [sortedSpecies, selectedSpeciesKey, isNewAssessments, PAGE_SIZE, setCurrentPage, urlSpeciesHandledRef]);

  const speciesDetails = useSpeciesRowDetails(pageRows, selectedSpeciesKey);

  // Lazily fetch the full assessment history for the open species (the list
  // carries only the latest assessors/reviewers/facilitators; the history array is
  // fetched here on demand for the Red List Assessments tab).
  useEffect(() => {
    if (!selectedSpeciesKey) return;
    const s = pageRows.find((sp) => sp.species_key === selectedSpeciesKey);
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
  }, [selectedSpeciesKey, pageRows, assessmentHistory, assessmentScope, setAssessmentHistory]);

  // Lazily fetch CoL synonyms for the open species — only once the CoL tab is opened.
  // Keyed by the row key, which already encodes which id the lookup uses (`col-…` →
  // by CoL id, `sis-…` → resolved server-side through assessment_link).
  useEffect(() => {
    if (selectedSpeciesKey == null || !visitedTabs.has("col")) return;
    const s = pageRows.find((sp) => sp.species_key === selectedSpeciesKey);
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
  }, [selectedSpeciesKey, visitedTabs, pageRows, synonymsBySpecies, setSynonymsBySpecies]);

  return {
    sortedSpecies, neTruncation, neTooLarge, resolveTaxonPhoto, totalFiltered, totalPages, paginatedSpecies,
    isSingleSpecies, singleSpecies, showPriority, moreFiltersActive, wideTaxonLayout,
    openSpeciesFromScatter, singleSpeciesAssessors, singleSpeciesReviewers, singleSpeciesFacilitators,
    singleSpeciesContributors, singleSpeciesInstitutions, getCountryName, handleCountrySelect, handleSort,
    speciesDetails,
  };
}

export type SpeciesListState = ReturnType<typeof useSpeciesList>;
