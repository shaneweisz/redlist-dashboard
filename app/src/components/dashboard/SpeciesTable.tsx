"use client";

import React, { useEffect, useRef } from "react";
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
 *  two-line date, one abbreviated GBIF total; with the list given the
 *  width, the criteria and three
 *  groups of Total and New: GBIF records, OpenAlex papers and BHL
 *  works) under sortable headings, the name filter beside its
 *  column's heading, and a footer with the pager. The open species is marked
 *  in the list and shown in a pane of its own. */
export function SpeciesTable() {
  const {
    PAGE_SIZE, assessedSpecies, assessmentScope, currentPage,
    gbifRecordMode, handleSearch, handleSort, isNewAssessments, listWide, paginatedSpecies, rowsChoice, setFitRows,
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
  // A region scope shows totals only: a count since the assessment would be
  // measured from the global assessment's date.
  const showNew = !assessmentScope;
  const perGroup = showNew ? 2 : 1;
  // Rows: Fit counts the whole rows the list's pane shows under its heading,
  // again whenever the pane or its heading (the wide list's has two rows)
  // changes height.
  const scrollRef = useRef<HTMLDivElement>(null);
  const hasRows = paginatedSpecies.length > 0;
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => {
      const head = el.querySelector("thead")?.getBoundingClientRect().height ?? 0;
      const row = el.querySelector("tbody tr[data-species-row]")?.getBoundingClientRect().height || 53;
      setFitRows(Math.max(5, Math.floor((el.clientHeight - head) / row)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    const head = el.querySelector("thead");
    if (head) ro.observe(head);
    return () => ro.disconnect();
  }, [setFitRows, wide, hasRows]);
  const columns = wide ? 8 + 3 * perGroup : isNewAssessments ? 6 : 5;
  // The wide list's three groups, each its total and since the assessment.
  const groups: { label: string; title: string; total: SortField; fresh: SortField }[] = [
    { label: "GBIF records", title: "Records on GBIF; New: dated after the assessment date.", total: "totalGbif", fresh: "newGbif" },
    { label: "OpenAlex papers", title: `${literatureColumnNote("openalex", DATA_VERSIONS.openalex)} New: published after the assessment date.`, total: "openalexWorks", fresh: "newOpenalex" },
    { label: "BHL works", title: `${literatureColumnNote("bhl", DATA_VERSIONS.bhl)} New: published after the assessment date.`, total: "bhlWorks", fresh: "newBhl" },
  ];
  // A heading beside the wide list's groups spans both its heading rows.
  const span = wide ? 2 : undefined;
  const PAGE_BUTTON = "inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 disabled:hover:bg-white dark:disabled:hover:bg-zinc-900";
  const TH = "py-1.5 cursor-pointer hover:text-zinc-900 dark:hover:text-zinc-100 whitespace-nowrap";
  return (
    <div className="h-full flex flex-col min-h-0">
      <div ref={scrollRef} data-species-scroll className={`flex-1 min-h-0 overflow-y-auto transition-opacity duration-150 ${speciesLoading && !singleSpeciesPreview ? "opacity-50" : ""}`}>
        {/* The table stays up while a list loads: its heading holds the
            name filter, which must keep its focus. */}
          <table className="w-full table-fixed text-sm">
            <colgroup>
              <col className="w-8" /><col />
              {!isNewAssessments && <col className={wide ? "w-[4.5rem]" : "w-12"} />}
              {wide && <col className="w-24" />}
              <col className={wide ? "w-[5.5rem]" : "w-16"} />
              {/* Assessments, realm, countries. */}
              {wide && <><col className="w-[4.5rem]" /><col className="w-14" /><col className="w-20" /></>}
              {/* A group's last column has the gap to the next group (w-[4.5rem]: its padding, pr-5). */}
              {wide ? groups.map((g, i) => {
                const end = i < groups.length - 1 ? "w-[4.5rem]" : "w-14";
                return <React.Fragment key={g.label}><col className={showNew ? "w-14" : end} />{showNew && <col className={end} />}</React.Fragment>;
              }) : <col className="w-16" />}
              {isNewAssessments && <><col className="w-20" /><col className="w-16" /></>}
            </colgroup>
            {/* The star heading is its Starred toggle, once anything is starred. */}
            <thead className="sticky top-0 z-20 bg-zinc-50 dark:bg-zinc-800 text-xs font-semibold text-zinc-500 dark:text-zinc-400 select-none">
              <tr className={wide ? "" : "border-b border-zinc-200 dark:border-zinc-700"}>
                <th rowSpan={span} className="pl-2 py-1.5 text-center">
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
                <th rowSpan={span} className="px-2 py-1 text-left">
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
                  <th rowSpan={span} className={`px-1 text-center ${TH}`} title="Sort by category" onClick={(e) => handleSort("category", e)}>
                    {wide ? "Category" : "Cat."} <SortIndicator field="category" />
                  </th>
                )}
                {wide && <th rowSpan={2} className="px-1 py-1.5 text-left whitespace-nowrap" title="The Red List criteria the category was assessed under">Criteria</th>}
                {/* The wide list's headings have two rows, so a long name wraps in place of its abbreviation. */}
                <th rowSpan={span} className={`px-1 text-right ${TH} ${wide ? "!whitespace-normal leading-tight" : ""}`}
                  title={isNewAssessments ? "Sort by the year described" : "Sort by assessment date"}
                  onClick={(e) => handleSort(isNewAssessments ? "describedYear" : "year", e)}>
                  {isNewAssessments ? "Descr." : wide ? "Assessment date" : "Date"} <SortIndicator field={isNewAssessments ? "describedYear" : "year"} />
                </th>
                {wide && (<>
                  <th rowSpan={2} className={`px-1 text-right ${TH} !whitespace-normal leading-tight`} title="Times assessed for the Red List: sort" onClick={(e) => handleSort("assessmentCount", e)}>
                    Times assessed <SortIndicator field="assessmentCount" />
                  </th>
                  <th rowSpan={2} className="px-1 py-1.5 text-center whitespace-nowrap" title="Terrestrial, freshwater or marine, as the assessment records it">Realm</th>
                  <th rowSpan={2} className={`pl-1 pr-4 text-right ${TH}`} title="Countries the assessment records it in: sort by how many" onClick={(e) => handleSort("countryCount", e)}>
                    Countries <SortIndicator field="countryCount" />
                  </th>
                </>)}
                {wide ? groups.map((g, i) => (
                  <th key={g.label} colSpan={perGroup} title={g.title}
                    className={`pt-1.5 pb-0 pl-1 ${i < groups.length - 1 ? "pr-5" : "pr-3"} text-right whitespace-nowrap`}>
                    {/* The rule under a group's name spans its columns: the grouping, without lines between them. */}
                    <span className="block pb-0.5 border-b border-zinc-300 dark:border-zinc-600">{g.label}</span>
                  </th>
                )) : (<>
                  <th className={`${isNewAssessments ? "px-1" : "pl-1 pr-3"} text-right ${TH}`} title="GBIF records in all: sort" onClick={(e) => handleSort("totalGbif", e)}>
                    GBIF <SortIndicator field="totalGbif" />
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
              {wide && (
                <tr className="border-b border-zinc-200 dark:border-zinc-700 font-normal">
                  {groups.map((g, i) => (
                    <React.Fragment key={g.label}>
                      <th className={`${showNew ? "px-1" : i < groups.length - 1 ? "pl-1 pr-5" : "pl-1 pr-3"} text-right ${TH}`} title={`${g.label}, in all: sort`} onClick={(e) => handleSort(g.total, e)}>
                        Total <SortIndicator field={g.total} />
                      </th>
                      {showNew && (
                        <th className={`${i < groups.length - 1 ? "pl-1 pr-5" : "pl-1 pr-3"} text-right ${TH}`} title={`${g.label} since the assessment date: sort`} onClick={(e) => handleSort(g.fresh, e)}>
                          New <SortIndicator field={g.fresh} />
                        </th>
                      )}
                    </React.Fragment>
                  ))}
                </tr>
              )}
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
              <select value={rowsChoice} onChange={(e) => setPageSize(e.target.value === "fit" ? "fit" : Number(e.target.value))}
                className="rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-1 py-0.5 text-xs text-zinc-700 dark:text-zinc-200">
                <option value="fit">Fit</option>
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
