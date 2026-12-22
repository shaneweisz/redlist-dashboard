"use client";

import type { ColumnLayoutState } from "@/hooks/mapping/list/useColumnLayout";
import type { ColumnPickerState } from "@/hooks/mapping/list/useColumnPicker";
import type { FindInTableState } from "@/hooks/mapping/list/useFindInTable";
import type { ListRowsState } from "@/hooks/mapping/list/useListRows";
import ColumnPicker from "./ColumnPicker";
import type { OccurrenceListTableProps } from "./types";

import {
  CHART_INPUT_CLASS,
  chartControlClass,
} from "@/components/redlist/chart-controls";

/**
 * The table's footer: how many rows there are and how many the filters
 * removed, find-in-table, the caller's tools, and the column picker.
 */
export default function ListFooter({
  variant,
  footerCountExtra,
  footerExtra,
  list,
  find,
  picker,
  layout,
}: {
  variant: OccurrenceListTableProps["variant"];
  footerCountExtra: OccurrenceListTableProps["footerCountExtra"];
  footerExtra: OccurrenceListTableProps["footerExtra"];
  list: ListRowsState;
  find: FindInTableState;
  picker: ColumnPickerState;
  layout: ColumnLayoutState;
}) {
  const {
    rows,
    excludedCount,
    showExcluded,
    toggleShowExcluded,
  } = list;
  const {
    search,
    searchFor,
    stepMatch,
    matches,
    matchIndex,
  } = find;
  const {
    columnButtonRef,
    togglePicker,
    columnPickerOpen,
  } = picker;
  const {
    visibleColumns,
    orderedColumns,
  } = layout;
  return (
    <>
      {/* Footer: how many rows the filters left, and which columns are shown */}
      <div className="flex flex-wrap items-center gap-2 px-2 py-1.5 border-t border-zinc-100 dark:border-zinc-800 text-[11px] text-zinc-500 dark:text-zinc-400">
        <span className="tabular-nums">
          {rows.length === 0 ? "0 records" : `${rows.length.toLocaleString()} records`}
          {variant === "records" && excludedCount > 0 && (
            <span className="text-zinc-400">
              {" "}· {excludedCount.toLocaleString()} removed by your filters
              {showExcluded ? "" : " (hidden)"}
            </span>
          )}
          {footerCountExtra}
        </span>
        {/* The rows the filters took out are greyed in place by default — a
            record you can't see is a record you can't reconsider — and this
            takes them out of the table once you've stopped reconsidering.
            It used to live in the header of a column that no longer exists. */}
        {variant === "records" && excludedCount > 0 && (
          <button
            onClick={toggleShowExcluded}
            title={
              showExcluded
                ? "Hide the rows your filters removed"
                : "Show the rows your filters removed (greyed out, in place)"
            }
            className={
              showExcluded
                ? "text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"
                : "text-emerald-600 dark:text-emerald-400"
            }
          >
            {showExcluded ? (
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
                <circle cx="12" cy="12" r="2.75" />
              </svg>
            ) : (
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M2.5 12S6 5.5 12 5.5c1.7 0 3.2.5 4.5 1.2M21.5 12s-1.3 2.4-3.7 4.2M4 20L20 4" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M9.9 14.1a3 3 0 014.2-4.2" />
              </svg>
            )}
          </button>
        )}
        <div className="flex items-center gap-1">
          <input
            type="search"
            value={search}
            onChange={(e) => {
              searchFor(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                stepMatch(e.shiftKey ? -1 : 1);
              }
            }}
            placeholder="Find in table…"
            title="Search every shown column. Matches are highlighted; Enter steps to the next one."
            className={`w-36 ${CHART_INPUT_CLASS}`}
          />
          {search.trim() !== "" && (
            <>
              <span className="tabular-nums">
                {matches.length === 0 ? "none" : `${Math.min(matchIndex, matches.length - 1) + 1}/${matches.length}`}
              </span>
              <button
                onClick={() => stepMatch(-1)}
                disabled={matches.length === 0}
                title="Previous match"
                className="p-0.5 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 disabled:opacity-30"
              >
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 15l7-7 7 7" />
                </svg>
              </button>
              <button
                onClick={() => stepMatch(1)}
                disabled={matches.length === 0}
                title="Next match"
                className="p-0.5 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 disabled:opacity-30"
              >
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                </svg>
              </button>
            </>
          )}
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          {footerExtra}
          <button
            ref={columnButtonRef}
            onClick={togglePicker}
            title="Choose which GBIF fields to show, and in what order. Remembered in this browser."
            className={`inline-flex items-center gap-1 ${chartControlClass(columnPickerOpen, "bg-zinc-100 border-zinc-400 text-zinc-800 dark:bg-zinc-800 dark:border-zinc-500 dark:text-zinc-100")}`}
          >
            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h10M4 18h6" />
            </svg>
            Columns
            <span className="tabular-nums">{visibleColumns.length}/{orderedColumns.length}</span>
          </button>
          <ColumnPicker
            picker={picker}
            layout={layout}
          />
        </div>
      </div>
    </>
  );
}
