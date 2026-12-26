"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { LuChevronLeft, LuChevronRight } from "react-icons/lu";
import { type SortField } from "@/hooks/useFilterParams";
import { defaultSortField } from "@/lib/species-sort";

import { DebouncedSearchInput } from "@/components/redlist/DebouncedSearchInput";
import { Spinner } from "@/components/dashboard/parts";
import { GbifCountsChoice, RowsChoice } from "@/components/dashboard/panes/ListOptions";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { SpeciesRow } from "@/components/dashboard/SpeciesRow";
import { describedListOf } from "@/config/described-lists";
import { type Species } from "@/lib/dashboard/values";
import { KEY_BUTTON, KEY_BUTTON_RING } from "@/lib/key-button";
import { COLUMN_GROUPS, useSpeciesColumns, type SpeciesColumn } from "@/components/dashboard/species-columns";

/** The species list, filling the species pane: a list's columns (the
 *  columns species-columns.tsx lists) under sortable headings, the name filter beside its
 *  column's heading, and a footer with the pager. The open species is marked
 *  in the list and shown in a pane of its own. */
export function SpeciesTable() {
  const {
    answerPending, snippetsPending, assessmentText,
    chartsLoading,
    pageStart, currentPage, sortedSpecies,
    handleSearch, handleSort, placeState, isNewAssessments, paginatedSpecies, setFitRows, singlePane,
    searchFilter, setCurrentPage,
    sortDirection, sortDirection2,
    error, sortField, sortField2, speciesLoading, totalFiltered, totalPages, byLump,
  } = useDashboard();
  // Listed by lump: how many of the list's rows each lump has, for its heading.
  const lumpSizes = useMemo(() => {
    const n = new Map<string, number>();
    if (byLump) for (const s of sortedSpecies) n.set(s.described_lumps![0], (n.get(s.described_lumps![0]) ?? 0) + 1);
    return n;
  }, [byLump, sortedSpecies]);
  const effectivePrimary: SortField = sortField ?? defaultSortField(isNewAssessments, !!assessmentText.answer, !!placeState.answer);
  // Lumped rows listed by lump (useSpeciesList): no column orders them.
  const isPrimarySort = (field: SortField) => field === effectivePrimary && !byLump;
  // Handle sort toggle
  // The ↓/↑ arrow in a sortable column header, plus a ①/② rank badge once a
  // secondary sort is active — with only one sort running the badge is noise, so
  // it appears only when there is actually an order to disambiguate.
  const SortIndicator = ({ field }: { field: SortField }) => {
    const isPrimary = isPrimarySort(field);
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
  // The columns after the name: one list, which each row reads too
  // (species-columns.tsx). On a phone the table is as
  // wide as its columns and scrolls sideways, the name column staying put, a
  // fade at the right edge while there is more to see.
  const { columns: cols, wide, grouped, tallHead, scroll, nameWidth } = useSpeciesColumns();
  const tableWidth = scroll ? `calc(${nameWidth} + ${cols.reduce((n, c) => n + parseFloat(c.width), 0)}rem)` : undefined;
  // What stands in for the rows is centred in the part of the table in view,
  // not in the table, whose middle can be off the screen's edge.
  const inView = scroll ? "sticky left-0 w-[100cqw]" : "";
  const [moreRight, setMoreRight] = useState(false);
  // Rows: Fit counts the whole rows the list's pane shows under its heading,
  // again whenever the pane or its heading (the wide list's has two rows)
  // changes height.
  const scrollRef = useRef<HTMLDivElement>(null);
  // Measured once rows are drawn: a text search holds them back until its
  // sentences are in, and makes every row taller by the two lines it keeps
  // for them.
  const pageHasRows = paginatedSpecies.length > 0;
  const hasRows = pageHasRows && !answerPending && !snippetsPending;
  const textRows = !!assessmentText.answer;
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => {
      const head = el.querySelector("thead")?.getBoundingClientRect().height ?? 0;
      const drawn = el.querySelector("tbody tr[data-species-row]");
      // Rows to show but none drawn yet (a text search holds them back until
      // its sentences are in): keep the last count rather than measure a
      // guess, which would change the count, and with it the page.
      if (!drawn && pageHasRows) return;
      const row = drawn?.getBoundingClientRect().height || 53;
      setFitRows(Math.max(5, Math.floor((el.clientHeight - head) / row)));
    };
    const edge = () => setMoreRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
    measure();
    edge();
    el.addEventListener("scroll", edge, { passive: true });
    const ro = new ResizeObserver(() => { measure(); edge(); });
    ro.observe(el);
    const head = el.querySelector("thead");
    if (head) ro.observe(head);
    return () => { ro.disconnect(); el.removeEventListener("scroll", edge); };
  }, [setFitRows, wide, hasRows, textRows, pageHasRows, scroll]);
  const columns = 1 + cols.length;
  // In a grouped heading (two rows) a column outside the groups spans both rows.
  const span = grouped ? 2 : undefined;
  const heading = (c: SpeciesColumn, rowSpan?: number) => (
    <th key={c.key} rowSpan={rowSpan} title={c.title}
      aria-sort={c.sort && isPrimarySort(c.sort) ? (sortDirection === "desc" ? "descending" : "ascending") : undefined}
      onClick={c.sort ? (e) => handleSort(c.sort!, e) : undefined}
      className={`${c.pad} py-1.5 text-${c.align} ${c.sort ? TH : "whitespace-nowrap"} ${c.wrap ? "!whitespace-normal leading-tight" : ""}`}>
      {c.sort
        ? <span {...KEY_BUTTON} className={KEY_BUTTON_RING}>{c.heading} <SortIndicator field={c.sort} /></span>
        : c.heading}
    </th>
  );
  const PAGE_BUTTON = "inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 disabled:hover:bg-white dark:disabled:hover:bg-zinc-900";
  const TH = "py-1.5 cursor-pointer hover:text-zinc-900 dark:hover:text-zinc-100 whitespace-nowrap";
  return (
    <div className="h-full flex flex-col min-h-0">
      <div className="relative flex-1 min-h-0 flex flex-col">
      {scroll && moreRight && (
        <div aria-hidden className="pointer-events-none absolute right-0 top-0 bottom-0 z-30 w-6 bg-gradient-to-l from-white/90 dark:from-zinc-900/90 to-transparent" />
      )}
      <div ref={scrollRef} data-species-scroll className={`flex-1 min-h-0 overflow-y-auto ${scroll ? "@container overflow-x-auto" : ""} transition-opacity duration-150 ${speciesLoading ? "opacity-50" : ""}`}>
        {/* The table stays up while a list loads: its heading holds the
            name filter, which must keep its focus. */}
          <table className={`${scroll ? "" : "w-full"} table-fixed text-sm`} style={scroll ? { width: tableWidth, minWidth: "100%" } : undefined}>
            <colgroup>
              <col style={nameWidth ? { width: nameWidth } : undefined} />
              {cols.map((c) => <col key={c.key} style={{ width: c.width }} />)}
            </colgroup>
            <thead className="sticky top-0 z-20 bg-zinc-50 dark:bg-zinc-800 text-xs font-semibold text-zinc-500 dark:text-zinc-400 select-none">
              <tr className={grouped ? "" : `border-b border-zinc-200 dark:border-zinc-700 ${tallHead ? "h-[3.375rem]" : ""}`}>
                {/* The name filter, beside the heading of the column it searches. */}
                <th rowSpan={span} className={`px-2 py-1 text-left ${scroll ? "sticky left-0 z-10 bg-zinc-50 dark:bg-zinc-800" : ""}`}>
                  <div className="flex items-center gap-2">
                    <span>Name</span>
                    {/* While a text search is on, its best matches lead unless
                        another column is chosen; this goes back to them. */}
                    {assessmentText.answer && !isNewAssessments && (
                      <button type="button" onClick={(e) => handleSort("relevance", e)}
                        title="Sort by how well each assessment matches the text search"
                        className="shrink-0 whitespace-nowrap font-semibold hover:text-zinc-900 dark:hover:text-zinc-100">
                        Best match <SortIndicator field="relevance" />
                      </button>
                    )}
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
                {cols.map((c, i) => {
                  if (!c.group) return heading(c, span);
                  // A group's name once, over its columns, a rule under it.
                  if (cols[i - 1]?.group === c.group) return null;
                  const members = cols.filter((x) => x.group === c.group);
                  return (
                    <th key={c.group} colSpan={members.length} title={COLUMN_GROUPS[c.group]}
                      className={`pt-1.5 pb-0 pl-1 ${members[members.length - 1].pad.replace("pl-1 ", "")} text-right whitespace-nowrap`}>
                      <span className="block pb-0.5 border-b border-zinc-300 dark:border-zinc-600">{c.group}</span>
                    </th>
                  );
                })}
              </tr>
              {grouped && (
                <tr className="border-b border-zinc-200 dark:border-zinc-700 font-normal">
                  {cols.filter((c) => c.group).map((c) => heading(c))}
                </tr>
              )}
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {!answerPending && !snippetsPending && paginatedSpecies.map((s, i) => (
                <React.Fragment key={s.species_key}>
                  {byLump && (i === 0 || paginatedSpecies[i - 1].described_lumps![0] !== s.described_lumps![0]) && (
                    <LumpHeading s={s} size={lumpSizes.get(s.described_lumps![0]) ?? 1} columns={columns} />
                  )}
                  <SpeciesRow s={s} />
                </React.Fragment>
              ))}
              {(chartsLoading || snippetsPending) && (
                <tr><td colSpan={columns} className="p-0"><div className={`flex justify-center py-12 ${inView}`}><Spinner className="h-6 w-6" /></div></td></tr>
              )}
              {totalFiltered === 0 && !error && !speciesLoading && !answerPending && (
                <tr><td colSpan={columns} className="p-0"><div className={`px-4 py-8 text-center text-zinc-500 ${inView}`}>No species found</div></td></tr>
              )}
            </tbody>
          </table>
      </div>
      </div>
      {totalFiltered > 0 && !answerPending && (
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
              {totalPages > 1 && <span className="font-semibold text-zinc-800 dark:text-zinc-100">Page {currentPage.toLocaleString()} of {totalPages.toLocaleString()}</span>}
              {/* The range goes on the narrowest phones, where it would push Next off the edge. */}
              <span className={totalPages > 1 ? "hidden min-[380px]:inline" : undefined}>
                {totalPages > 1 && " · "}
                {(pageStart + 1).toLocaleString()}-{(pageStart + paginatedSpecies.length).toLocaleString()} of {totalFiltered.toLocaleString()}
              </span>
            </span>
            {totalPages > 1 && (
              <button type="button" onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))} disabled={currentPage >= totalPages} className={PAGE_BUTTON}>
                Next <LuChevronRight aria-hidden className="w-3.5 h-3.5" />
              </button>
            )}
          </nav>
          {/* With one pane at a time these are a menu in the list's header (ListOptionsMenu). */}
          {!singlePane && (
            <div className="flex items-center justify-between gap-3 px-2 py-1.5 border-t border-zinc-100 dark:border-zinc-800/70">
              <RowsChoice />
              <GbifCountsChoice />
            </div>
          )}
        </div>
      )}
    </div>
  );

}

/** Over a lump's rows, when the list is listed by lump: the species its list
 *  holds them as, and how many of the rows are in it. Its height is half a row
 *  (LUMP_HEADING_ROWS), which pages of lumps allow for. */
function LumpHeading({ s, size, columns }: { s: Species; size: number; columns: number }) {
  const list = describedListOf(s.taxon_group)?.abbr ?? "Its list";
  return (
    <tr className="bg-zinc-50 dark:bg-zinc-800/40">
      <td colSpan={columns} className="h-[22px] px-2 py-0 text-[11px] leading-4 text-zinc-600 dark:text-zinc-400 whitespace-nowrap truncate">
        {list}: <i>{s.described_lump_names?.[0] ?? s.scientific_name}</i> · {size.toLocaleString()} {size === 1 ? "assessment" : "assessments"}
      </td>
    </tr>
  );
}
