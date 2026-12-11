"use client";

import React from "react";
import { literatureColumnNote } from "@/lib/literature";
import { DATA_VERSIONS } from "@/lib/data/data-versions";
import { LuChevronLeft, LuChevronRight } from "react-icons/lu";
import { type SortField } from "@/hooks/useFilterParams";

import { DebouncedSearchInput } from "@/components/redlist/DebouncedSearchInput";
import {
  GbifRecordModeToggle, Spinner,
} from "@/components/dashboard/parts";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { SpeciesRow } from "@/components/dashboard/SpeciesRow";

/** The species list, filling the species pane: a list's columns (the
 *  two-line date, the GBIF total and the records since the assessment,
 *  abbreviated; with the list given the width, the criteria, trend, % New
 *  and the literature counts too) under sortable headings, the name filter beside its
 *  column's heading, and a footer with the pager. The open species is marked
 *  in the list and shown in a pane of its own. */
export function SpeciesTable() {
  const {
    PAGE_SIZE, assessedSpecies, currentPage,
    gbifRecordMode, handleSearch, handleSort, isNewAssessments, listWide, pageSize, paginatedSpecies,
    pinnedSpecies, searchFilter, setCurrentPage, setGbifRecordMode, setPageSize, setShowOnlyStarred,
    showOnlyStarred, singleSpeciesPreview, sortDirection, sortDirection2,
    sortField, sortField2, speciesLoading, totalFiltered, totalPages,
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
  // The wide list's extra columns, for assessed species (the Not Evaluated
  // list has its literature counts already, and no assessment to measure).
  const wide = listWide && !isNewAssessments;
  const columns = wide ? 11 : 6;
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
              {wide && <><col className="w-28" /><col className="w-14" /></>}
              <col className="w-16" /><col className="w-16" />
              {!isNewAssessments && <col className="w-14" />}
              {wide && <><col className="w-16" /><col className="w-20" /><col className="w-16" /></>}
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
                {wide && (<>
                  <th className="px-1 py-1.5 text-left whitespace-nowrap" title="The criteria the category was assessed under">Criteria</th>
                  <th className={`px-1 text-center ${TH}`} title="Population trend: sort" onClick={(e) => handleSort("trend", e)}>
                    Trend <SortIndicator field="trend" />
                  </th>
                </>)}
                <th className={`px-1 text-right ${TH}`}
                  title={isNewAssessments ? "Sort by the year described" : "Sort by assessment date"}
                  onClick={(e) => handleSort(isNewAssessments ? "describedYear" : "year", e)}>
                  {isNewAssessments ? "Descr." : "Date"} <SortIndicator field={isNewAssessments ? "describedYear" : "year"} />
                </th>
                <th className={`px-1 text-right ${TH}`} title="GBIF records in all: sort" onClick={(e) => handleSort("totalGbif", e)}>
                  GBIF <SortIndicator field="totalGbif" />
                </th>
                {!isNewAssessments && (
                  <th className={`${wide ? "px-1" : "pl-1 pr-3"} text-right ${TH}`} title="GBIF records dated after the assessment date: sort" onClick={(e) => handleSort("newGbif", e)}>
                    New <SortIndicator field="newGbif" />
                  </th>
                )}
                {wide && (<>
                  <th className={`px-1 text-right ${TH}`} title="New records as a share of all: sort" onClick={(e) => handleSort("pctNewGbif", e)}>
                    % New <SortIndicator field="pctNewGbif" />
                  </th>
                  <th className={`px-1 text-right ${TH}`} title={`${literatureColumnNote("openalex", DATA_VERSIONS.openalex)} Sort`} onClick={(e) => handleSort("openalexWorks", e)}>
                    OpenAlex <SortIndicator field="openalexWorks" />
                  </th>
                  <th className={`pl-1 pr-3 text-right ${TH}`} title={`${literatureColumnNote("bhl", DATA_VERSIONS.bhl)} Sort`} onClick={(e) => handleSort("bhlWorks", e)}>
                    BHL <SortIndicator field="bhlWorks" />
                  </th>
                </>)}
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
              {paginatedSpecies.map((s) => <SpeciesRow key={s.species_key} s={s} />)}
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
