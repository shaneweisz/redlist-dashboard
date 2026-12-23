"use client";

import { useTextSnippets } from "@/hooks/dashboard/useTextSnippets";
import { type SynInfo } from "@/hooks/dashboard/types";
import React, { useState, useEffect, useMemo, useCallback } from "react";
import { loadAssessmentScopes, loadScopeHistory } from "@/components/redlist/ScopedRedListAssessments";
import { ALPHA2_TO_NAME } from "@/lib/countries";
import { pickPlace, placeName } from "@/lib/fao-areas";
import { findNode } from "@/lib/taxonomy-utils";
import { type SortField } from "@/hooks/useFilterParams";
import { useSpeciesRowDetails } from "@/hooks/useSpeciesRowDetails";

import { compareBy, defaultSortField } from "@/lib/species-sort";
import { lumpPageStarts, pageOfStarts } from "@/lib/dashboard/species-step";
import { SKIP_NONE, type Species } from "@/lib/dashboard/values";
import {  } from "@/components/dashboard/parts";
import type { DashboardFiltersState } from "@/hooks/dashboard/useDashboardFilters";
import type { DashboardSpeciesState } from "@/hooks/dashboard/useDashboardSpecies";
import type { TriageDataState } from "@/hooks/dashboard/useTriageData";
import type { ChartDataState } from "@/hooks/dashboard/useChartData";
import { isNotEvaluatedRowKey } from "@/lib/species-row-key";

/** The filtered, sorted and paged species list, the searched single species,
 *  sorting, and the lazily fetched per-row details. */
export function useSpeciesList(input: DashboardFiltersState & DashboardSpeciesState & TriageDataState & ChartDataState) {
  const {
    PAGE_SIZE, assessmentHistory, assessmentScope, cache, currentPage,
    filterKey,
    isNewAssessments,
    matchesDescribedYearFilter, matchesFilters, panesActive,
    priorityBox,
    selectedSpeciesKey, selectedSubgroups,
    selectedTaxa, setAssessmentHistory, setCurrentPage, setSelectedCountries,
    setSelectedSpeciesKey, setSort, setSort2, setSynonymsBySpecies, setTriageSelection,
    searchedSpeciesRow, sortDirection, sortDirection2, sortField, sortField2,
    speciesApiUrl, synonymsBySpecies, taxaFilteredSpecies,
    urlSpeciesHandledRef, error, resolvePhoto, speciesListFetched, assessmentText,
  } = input;
  // ── Client-side filtering and sorting ──────────────────────────────
  const textRank = assessmentText.rank;
  // GBIF records in the place, for the list's sort by them.
  const placeRecords = input.placeState.answer?.records;
  const defaultField = defaultSortField(isNewAssessments, !!assessmentText.answer, !!placeRecords);
  const { filteredSpecies, sortedSpecies, byLump } = useMemo(() => {
    // Every filter (matchesFilters, skipping nothing), plus one the charts
    // don't apply: the Year Described selection, on NE rows only (the only
    // ones carrying described_year; the triage scatter applies it too).
    const filtered = taxaFilteredSpecies.filter((s) =>
      matchesFilters(s, SKIP_NONE)
      && (s.category !== "NE" || matchesDescribedYearFilter(s.described_year)));

    // Every row in a lump (the sum's "assessments lumped in MDD"), no sort chosen: each lump's
    // assessments together under a heading naming its species (SpeciesTable), lumps in order of
    // that name.
    const byLump = !sortField && filtered.length > 0 && filtered.every((s) => s.described_lumps?.length);
    const lumpName = (s: Species) => s.described_lump_names?.[0] ?? s.scientific_name;
    const sorted = [...filtered].sort((a, b) => {
      if (byLump) {
        const lump = lumpName(a).localeCompare(lumpName(b)) || a.described_lumps![0].localeCompare(b.described_lumps![0]);
        if (lump !== 0) return lump;
        return a.scientific_name.localeCompare(b.scientific_name);
      }
      // Primary, then the user's chosen secondary (shift/cmd-click a second
      // header), then total GBIF desc, then row key. compareBy is shared by the
      // first two so "sort by X then Y" means the same thing at either level.
      // With no explicit sort, new-assessments defaults to total GBIF desc,
      // a text search to its best matches first, and everything else to
      // assessment date desc.
      const primaryField: SortField = sortField ?? defaultField;
      const primaryCmp = compareBy(primaryField, a, b, textRank, placeRecords);
      const primary = sortDirection === "asc" ? primaryCmp : -primaryCmp;
      if (primary !== 0) return primary;

      if (sortField2 && sortField2 !== primaryField) {
        const secondaryCmp = compareBy(sortField2, a, b, textRank, placeRecords);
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

    return { filteredSpecies: filtered, sortedSpecies: sorted, byLump };
  }, [taxaFilteredSpecies, matchesFilters, matchesDescribedYearFilter, sortField, sortDirection, sortField2, sortDirection2, defaultField, textRank, placeRecords]);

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
  // Where each page starts: every PAGE_SIZE rows, but for a list of lumps,
  // whose headings take room and whose lumps aren't split (lumpPageStarts).
  const pageStarts = useMemo(() => byLump
    ? lumpPageStarts(sortedSpecies.map((s) => s.described_lumps![0]), PAGE_SIZE)
    : Array.from({ length: Math.max(1, Math.ceil(sortedSpecies.length / PAGE_SIZE)) }, (_, i) => i * PAGE_SIZE),
  [byLump, sortedSpecies, PAGE_SIZE]);
  const totalPages = sortedSpecies.length ? pageStarts.length : 0;
  /** The page (from 1) holding the list's `index`-th species. */
  const pageOf = useCallback((index: number) => pageOfStarts(index, pageStarts), [pageStarts]);
  /** The page's first row and the one after its last: none for a page past the
   *  end, until the effect below turns back to page 1. */
  const pageStart = pageStarts[currentPage - 1] ?? sortedSpecies.length;
  const pageEnd = pageStarts[currentPage] ?? sortedSpecies.length;
  // Memoised: as a bare slice this was a new array on every render, which made
  // paginatedSpecies new too and re-ran every effect keyed on the page's rows.
  const paginatedSpeciesBase = useMemo(
    () => sortedSpecies.slice(pageStart, pageEnd),
    [sortedSpecies, pageStart, pageEnd]
  );

  const paginatedSpecies = paginatedSpeciesBase;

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


  // The charts always describe the group, a searched species included: it
  // opens in its own pane beside them (issue #722).
  const showPriority = !isNewAssessments;

  /** A species by row key: from the list, else the species picked in the
   *  search while its group's list is still loading. */
  const findSpecies = useCallback(
    (key: string) =>
      paginatedSpecies.find((p) => p.species_key === key) ??
      sortedSpecies.find((p) => p.species_key === key) ??
      (searchedSpeciesRow?.species_key === key ? searchedSpeciesRow : undefined),
    [paginatedSpecies, sortedSpecies, searchedSpeciesRow],
  );

  // Clicking a dot on the triage scatter opens that species in the table and
  // scrolls to it: turn to the page it is on, then scroll once the row renders.
  // A dot outside the scatter's own box is faded but still clickable; its
  // species isn't in the table, so the box is cleared first.
  const [scrollToSpecies, setScrollToSpecies] = useState<string | null>(null);
  const openSpeciesFromScatter = useCallback((key: string, added?: boolean) => {
    // A dot outside the selection drops it (not one a ⌘-click just added).
    if (!added && priorityBox && !priorityBox.keys.has(key)) setTriageSelection(null);
    setSelectedSpeciesKey(key);
    setScrollToSpecies(key);
  }, [setSelectedSpeciesKey, priorityBox, setTriageSelection]);
  useEffect(() => {
    if (!scrollToSpecies) return;
    const index = sortedSpecies.findIndex((s) => s.species_key === scrollToSpecies);
    if (index < 0) return; // not in the table (yet): wait for the next render
    const page = pageOf(index);
    // In the panes the page is turned and that is all: the species pane
    // brings the open row into view itself, and while the scatter is the
    // view shown there is no row to wait for (waiting kept this alive, and
    // the next page turned in the table was turned back).
    if (panesActive) {
      if (page !== currentPage) setCurrentPage(page);
      setScrollToSpecies(null);
      return;
    }
    if (page !== currentPage) { setCurrentPage(page); return; }
    const row = document.querySelector(`[data-species-row="${CSS.escape(scrollToSpecies)}"]`);
    if (!row) return;
    row.scrollIntoView({ behavior: "smooth", block: "start" });
    setScrollToSpecies(null);
  }, [scrollToSpecies, sortedSpecies, pageOf, currentPage, setCurrentPage, panesActive]);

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

    // Best match reads one way only, and only first: choosing it goes back to
    // the default it is while a search is on.
    if (field === "relevance") {
      setSort(null, "desc");
      if (sortField2 === "relevance") setSort2(null, "desc");
      setCurrentPage(1);
      return;
    }

    if (isSecondary) {
      // A secondary that matches the primary would be a no-op tiebreaker;
      // promote it to primary instead of silently doing nothing.
      if (field === (sortField ?? defaultField)) {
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

    // Listed by lump, no column is sorted yet: a click sorts by it, descending.
    const currentField = byLump ? null : sortField ?? defaultField;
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
  }, [filterKey, setCurrentPage]);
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
      setCurrentPage(pageOf(idx));
      urlSpeciesHandledRef.current = true;
    }
  }, [sortedSpecies, selectedSpeciesKey, isNewAssessments, pageOf, setCurrentPage, urlSpeciesHandledRef]);

  // The details (photo, GBIF link…), text snippets and assessment history are
  // fetched for the page's rows, and for the species picked in the search
  // while its group's list loads: it is open in its pane though no row shows
  // it yet.
  const detailRows = useMemo(
    () => searchedSpeciesRow && !pageRows.some((s) => s.species_key === searchedSpeciesRow.species_key)
      ? [...pageRows, searchedSpeciesRow]
      : pageRows,
    [pageRows, searchedSpeciesRow],
  );
  const speciesDetails = useSpeciesRowDetails(detailRows, selectedSpeciesKey);
  // The sentence each row matched the Assessment text filter with.
  const { snippets: textSnippets, pending: snippetsPending } = useTextSnippets(detailRows, assessmentText);

  // Lazily fetch the full assessment history for the open species (the list
  // carries only the latest assessors/reviewers/facilitators; the history array is
  // fetched here on demand for the Red List Assessments tab).
  useEffect(() => {
    if (!selectedSpeciesKey) return;
    const s = detailRows.find((sp) => sp.species_key === selectedSpeciesKey);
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
  }, [selectedSpeciesKey, detailRows, assessmentHistory, assessmentScope, setAssessmentHistory]);

  // Fetch the Taxonomy tab's lookup as soon as a species opens, not when the tab
  // does: it takes a second or two, and the tab holds its CoL record back until
  // the authorship is in (rather than show the name, then the author late). Keyed by the row key, which already encodes which id the lookup uses (`col-…` →
  // by CoL id, `sis-…` → resolved server-side through assessment_link).
  useEffect(() => {
    // From the key alone, not a row on the list's current page: a species opened
    // from a link needn't be on it, and then nothing was ever asked.
    const key = selectedSpeciesKey;
    if (key == null || synonymsBySpecies[key]) return;
    // An assessed row carries everything the tab shows; only a Not Evaluated one asks, for its
    // CoL authorship, and (a mammal's, cheap: one group's file) its authorship as MDD gives it.
    if (!isNotEvaluatedRowKey(key)) return;
    const qs = [key.startsWith("col-") ? `col=${encodeURIComponent(key.slice(4))}` : "", `row=${encodeURIComponent(key)}`].filter(Boolean).join("&");
    let aborted = false;
    const failed: SynInfo = { col_id: null, accepted_name: null, accepted_authorship: null, failed: true };
    (async () => {
      try {
        const res = await fetch(`/api/redlist/synonyms?${qs}`);
        const data: SynInfo = res.ok ? await res.json() : failed;
        if (!aborted) setSynonymsBySpecies((prev) => ({ ...prev, [key]: data }));
      } catch { if (!aborted) setSynonymsBySpecies((prev) => ({ ...prev, [key]: failed })); }
    })();
    return () => { aborted = true; };
  }, [selectedSpeciesKey, synonymsBySpecies, setSynonymsBySpecies]);

  return {
    sortedSpecies, byLump, neTruncation, neTooLarge, resolveTaxonPhoto, totalFiltered, totalPages, paginatedSpecies, pageOf, pageStart,
    showPriority, findSpecies,
    openSpeciesFromScatter, getCountryName, handleCountrySelect, handleSort,
    speciesDetails, textSnippets, snippetsPending,
  };
}

export type SpeciesListState = ReturnType<typeof useSpeciesList>;
