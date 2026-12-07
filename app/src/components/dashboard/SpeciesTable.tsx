"use client";

import React from "react";
import { literatureColumnNote } from "@/lib/literature";
import { DATA_VERSIONS } from "@/lib/data/data-versions";
import { LuChevronLeft, LuChevronRight } from "react-icons/lu";
import { ChartPager } from "@/components/redlist/chart-controls";
import { type SortField } from "@/hooks/useFilterParams";

import { DebouncedSearchInput } from "@/components/redlist/DebouncedSearchInput";
import { HoverTooltip } from "@/components/redlist/tooltips";
import {  } from "@/lib/dashboard/values";
import {
  GbifRecordModeToggle, SPECIES_TH, SPECIES_TH_LABEL, SPECIES_TH_NOWRAP, SPECIES_TH_SORTABLE, Spinner,
} from "@/components/dashboard/parts";
import { ActiveFilterChips } from "@/components/dashboard/ActiveFilterChips";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { SpeciesRow } from "@/components/dashboard/SpeciesRow";

/** The species list: name search, starred toggle and (without the Filters
 *  column) the active filters above it, the sortable table, the pager. */
/** `condensed`: a list's columns (the two-line date, one abbreviated GBIF
 *  total; New and % New are the scatter's to show) under sortable headings and over a small footer, with
 *  nothing above the table: the panes' form. There the open species is
 *  marked in the list and shown in a pane of its own. */
export function SpeciesTable({ condensed = false }: { condensed?: boolean } = {}) {
  const {
    PAGE_SIZE, anyFilterActive, assessedSpecies, clearAllActiveFilters, currentPage, filtersPanelShown,
    gbifRecordMode, handleSearch, handleSort, isNewAssessments, neTruncation, pageSize, paginatedSpecies,
    pinnedSpecies, searchFilter, setCurrentPage, setGbifRecordMode, setPageSize, setShowOnlyStarred,
    setSort2, showNewCounts, showOnlyStarred, singleSpeciesPreview, sortDirection, sortDirection2,
    sortField, sortField2, speciesLoading, speciesTableRef, tableScrollRef, totalFiltered, totalPages,
  } = useDashboard();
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
  if (condensed) {
    const columns = isNewAssessments ? 6 : 5;
    const PAGE_BUTTON = "inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 disabled:hover:bg-white dark:disabled:hover:bg-zinc-900";
    const TH = "py-1.5 cursor-pointer hover:text-zinc-900 dark:hover:text-zinc-100 whitespace-nowrap";
    return (
      <div className="h-full flex flex-col min-h-0">
        <div data-species-scroll className={`flex-1 min-h-0 overflow-y-auto transition-opacity duration-150 ${speciesLoading && !singleSpeciesPreview ? "opacity-50" : ""}`}>
          {/* The table stays up while a list loads: its heading holds the
              name filter, which must keep its focus. */}
            <table className="w-full table-fixed text-sm">
              <colgroup>
                <col className="w-8" /><col />
                {!isNewAssessments && <col className="w-12" />}
                <col className="w-16" /><col className="w-16" />
                {isNewAssessments && <><col className="w-20" /><col className="w-16" /></>}
              </colgroup>
              {/* The star heading is its Starred toggle, once anything is starred. */}
              <thead className="sticky top-0 z-20 bg-zinc-50 dark:bg-zinc-800 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 select-none">
                <tr className="border-b border-zinc-200 dark:border-zinc-700">
                  <th className="pl-2 py-1.5 text-center">
                    {pinnedSpecies.length > 0 ? (
                      <button type="button" onClick={() => setShowOnlyStarred(!showOnlyStarred)} aria-pressed={showOnlyStarred}
                        title={showOnlyStarred ? "Showing starred species only: show all" : `Show only the ${pinnedSpecies.length.toLocaleString()} starred`}
                        className={`block mx-auto rounded p-0.5 ${showOnlyStarred ? "text-amber-500" : "text-zinc-400 hover:text-amber-500"}`}>
                        <svg className="w-3.5 h-3.5" fill={showOnlyStarred ? "currentColor" : "none"} stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
                        </svg>
                      </button>
                    ) : (
                      <svg className="w-3.5 h-3.5 mx-auto text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-label="Starred">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
                      </svg>
                    )}
                  </th>
                  {/* The name filter, beside the heading of the column it searches. */}
                  <th className="px-2 py-1 text-left">
                    <div className="flex items-center gap-2">
                      <span>Name</span>
                      <div className="relative min-w-0 flex-1 max-w-52 font-normal">
                        <DebouncedSearchInput
                          onSearch={handleSearch}
                          initialValue={searchFilter}
                          placeholder="Filter by name..."
                          className="w-full pl-6 pr-2 py-0.5 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-400 dark:focus:ring-zinc-500"
                        />
                        <svg className="absolute left-1.5 top-1/2 -translate-y-1/2 w-3 h-3 text-zinc-400 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                        </svg>
                      </div>
                    </div>
                  </th>
                  {!isNewAssessments && (
                    <th className={`px-1 text-center ${TH}`} title="Sort by category" onClick={(e) => handleSort("category", e)}>
                      Cat. <SortIndicator field="category" />
                    </th>
                  )}
                  <th className={`px-1 text-right ${TH}`}
                    title={isNewAssessments ? "Sort by the year described" : "Sort by assessment date"}
                    onClick={(e) => handleSort(isNewAssessments ? "describedYear" : "year", e)}>
                    {isNewAssessments ? "Descr." : "Date"} <SortIndicator field={isNewAssessments ? "describedYear" : "year"} />
                  </th>
                  <th className={`${isNewAssessments ? "px-1" : "pl-1 pr-3"} text-right ${TH}`} title="GBIF records in all: sort" onClick={(e) => handleSort("totalGbif", e)}>
                    GBIF <SortIndicator field="totalGbif" />
                  </th>
                  {isNewAssessments && (<>
                    <th className={`px-1 text-right ${TH}`} title={`${literatureColumnNote("openalex", DATA_VERSIONS.openalex)} Sort`} onClick={(e) => handleSort("openalexWorks", e)}>
                      OpenAlex <SortIndicator field="openalexWorks" />
                    </th>
                    <th className={`pl-1 pr-2 text-right ${TH}`} title={`${literatureColumnNote("bhl", DATA_VERSIONS.bhl)} Sort`} onClick={(e) => handleSort("bhlWorks", e)}>
                      BHL <SortIndicator field="bhlWorks" />
                    </th>
                  </>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {paginatedSpecies.map((s) => <SpeciesRow key={s.species_key} s={s} condensed />)}
                {speciesLoading && assessedSpecies.length === 0 && !singleSpeciesPreview && (
                  <tr><td colSpan={columns} className="py-12"><span className="flex justify-center"><Spinner className="h-6 w-6" /></span></td></tr>
                )}
                {totalFiltered === 0 && !speciesLoading && (
                  <tr><td colSpan={columns} className="px-4 py-8 text-center text-zinc-500">No species found</td></tr>
                )}
              </tbody>
            </table>
        </div>
        {totalFiltered > 0 && (
          <div className="shrink-0 border-t border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400">
            {/* The pages, first and largest: Previous and Next at the list's
                edges, where it is between them. */}
            <nav aria-label="Pages of species" className="flex items-center justify-between gap-2 px-2 py-1.5">
              {totalPages > 1 && (
                <button type="button" onClick={() => setCurrentPage((p) => Math.max(1, p - 1))} disabled={currentPage <= 1} className={PAGE_BUTTON}>
                  <LuChevronLeft aria-hidden className="w-3.5 h-3.5" /> Previous
                </button>
              )}
              <span className="flex-1 text-center tabular-nums whitespace-nowrap" aria-live="polite" aria-atomic="true">
                {totalPages > 1 && <><span className="font-semibold text-zinc-800 dark:text-zinc-100">Page {currentPage.toLocaleString()} of {totalPages.toLocaleString()}</span> · </>}
                {((currentPage - 1) * PAGE_SIZE + 1).toLocaleString()}-{Math.min(currentPage * PAGE_SIZE, totalFiltered).toLocaleString()} of {totalFiltered.toLocaleString()}
              </span>
              {totalPages > 1 && (
                <button type="button" onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))} disabled={currentPage >= totalPages} className={PAGE_BUTTON}>
                  Next <LuChevronRight aria-hidden className="w-3.5 h-3.5" />
                </button>
              )}
            </nav>
            <div className="flex items-center justify-between gap-3 px-2 py-1.5 border-t border-zinc-100 dark:border-zinc-800/70">
              <label className="flex items-center gap-1">
                Rows
                <select value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setCurrentPage(1); }}
                  className="rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-1 py-0.5 text-xs text-zinc-700 dark:text-zinc-200">
                  {[10, 25, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
              {setGbifRecordMode && (
                <span className="ml-auto flex items-center gap-1.5">GBIF counts <GbifRecordModeToggle mode={gbifRecordMode} onChange={setGbifRecordMode} /></span>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }
  return (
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
          {!filtersPanelShown && anyFilterActive && (
            <button
              onClick={clearAllActiveFilters}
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
          {!filtersPanelShown && <ActiveFilterChips grouped={false} />}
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
            {paginatedSpecies.map((s) => <SpeciesRow key={s.species_key} s={s} />)}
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
  );
}
