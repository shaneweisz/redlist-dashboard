"use client";

import { useRef, useState } from "react";
import { CHART_MENU_PANEL_CLASS, chartControlClass } from "@/components/redlist/chart-controls";
import { useDismissOnOutsideClick } from "@/hooks/mapping/useDismissOnOutsideClick";
import { BASIS_OF_RECORD_LOAD_MORE_BATCH } from "@/hooks/mapping/useOccurrenceData";
import type { RecordFilterState } from "@/hooks/mapping/useRecordFilters";
import type { RecordTypeKey } from "@/lib/mapping/record-filter";

/**
 * The toolbar's Basis of Record menu: a checklist of GBIF's record types, each
 * with how many are loaded and shown, and a way to load more of one type.
 *
 * @param pillDefs the types and GBIF's total for each, once the breakdown has loaded.
 * @param isFullSample every record is loaded, so the totals say nothing more.
 */
export default function BasisOfRecordMenu({
  filters: { checkedTypes, setCheckedTypes, toggleType, basisLoadedShownCounts },
  loadingBreakdown,
  pillDefs,
  isFullSample,
  loadingMoreCategory,
  loadMoreForCategory,
}: {
  filters: RecordFilterState;
  loadingBreakdown: boolean;
  pillDefs: { key: RecordTypeKey; label: string; count: number }[];
  isFullSample: boolean;
  loadingMoreCategory: string | null;
  loadMoreForCategory: (key: RecordTypeKey) => void;
}) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersRef = useRef<HTMLDivElement>(null);
  useDismissOnOutsideClick(filtersRef, filtersOpen, () => setFiltersOpen(false));

  return (
    <div className="lg:relative" ref={filtersRef}>
      <button
        onClick={() => setFiltersOpen(!filtersOpen)}
        title="Basis of Record — which kinds of evidence to include"
        aria-label="Basis of Record"
        className={`inline-flex items-center gap-1 ${chartControlClass(filtersOpen, "bg-zinc-100 border-zinc-400 text-zinc-800 dark:bg-zinc-800 dark:border-zinc-500 dark:text-zinc-100")}`}
      >
        <svg className="w-3.5 h-3.5 text-zinc-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
        </svg>
        <span className="hidden @lg:inline @[43rem]:hidden">Basis</span>
        <span className="hidden @[43rem]:inline">Basis of Record</span>
        {!loadingBreakdown && (
          <span className="hidden @lg:inline text-[10px] text-zinc-400 tabular-nums">
            {pillDefs.filter(p => checkedTypes[p.key]).length} of {pillDefs.length}
          </span>
        )}
        <svg className={`w-3 h-3 text-zinc-400 transition-transform ${filtersOpen ? "rotate-180" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {filtersOpen && !loadingBreakdown && (
        <div className={`absolute left-0 right-0 lg:right-auto top-full mt-1 z-50 lg:w-[25rem] max-w-[calc(100vw-1.5rem)] ${CHART_MENU_PANEL_CLASS} py-1`}>
          <div className="flex items-center gap-2 px-3 pb-1 text-[10px] font-medium text-zinc-400 dark:text-zinc-500">
            <span className="flex-1 min-w-0 flex items-center gap-2">
              <button
                onClick={() => setCheckedTypes((prev) => {
                  const next = { ...prev };
                  for (const p of pillDefs) next[p.key] = true;
                  return next;
                })}
                className="hover:text-zinc-600 dark:hover:text-zinc-300 hover:underline"
              >
                Select all
              </button>
              <span className="text-zinc-300 dark:text-zinc-600">·</span>
              <button
                onClick={() => setCheckedTypes((prev) => {
                  const next = { ...prev };
                  for (const p of pillDefs) next[p.key] = false;
                  return next;
                })}
                className="hover:text-zinc-600 dark:hover:text-zinc-300 hover:underline"
              >
                Deselect all
              </button>
            </span>
            {!isFullSample && <span className="w-14 text-right shrink-0">Total</span>}
            <span className="w-16 text-right shrink-0">{isFullSample ? "Total" : "Loaded"}</span>
            <span className="w-12 text-right shrink-0">Cleaned</span>
          </div>
          {pillDefs.map((pill) => {
            const active = checkedTypes[pill.key];
            const loadedShown = basisLoadedShownCounts[pill.key] ?? { loaded: 0, shown: 0 };
            const canLoadMore = pill.count > loadedShown.loaded;
            const isLoadingMore = loadingMoreCategory === pill.key;
            const loadMoreCount = Math.min(BASIS_OF_RECORD_LOAD_MORE_BATCH, pill.count - loadedShown.loaded);
            return (
              <div key={pill.key}>
              <label
                className="flex items-center gap-2 px-3 py-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer text-xs"
                title={`${pill.count.toLocaleString()} total across all of GBIF. ${loadedShown.loaded.toLocaleString()} loaded in your current sample. ${loadedShown.shown.toLocaleString()} of those also pass your other active filters (cleaned).`}
              >
                <input
                  type="checkbox"
                  checked={active}
                  onChange={() => toggleType(pill.key)}
                  className="w-3 h-3 rounded accent-emerald-500 shrink-0"
                />
                <span className={`flex-1 min-w-0 truncate ${active ? "text-zinc-700 dark:text-zinc-200" : "text-zinc-400 dark:text-zinc-500"}`}>
                  {pill.label}
                </span>
                {!isFullSample && (
                  <span className="w-14 text-right tabular-nums shrink-0 text-zinc-400 dark:text-zinc-500">
                    {pill.count.toLocaleString()}
                  </span>
                )}
                <span className="w-16 text-right tabular-nums shrink-0 text-zinc-400 dark:text-zinc-500">
                  {(isFullSample ? pill.count : loadedShown.loaded).toLocaleString()}
                </span>
                <span className={`w-12 text-right tabular-nums shrink-0 ${active ? "text-emerald-500 dark:text-emerald-400" : "text-zinc-400 dark:text-zinc-500"}`}>
                  {loadedShown.shown.toLocaleString()}
                </span>
              </label>
              {canLoadMore && (
                <button
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    loadMoreForCategory(pill.key);
                  }}
                  disabled={loadingMoreCategory != null}
                  className="block pl-8 pr-3 -mt-1 pb-1.5 text-[10px] text-zinc-400 dark:text-zinc-500 hover:text-zinc-600 dark:hover:text-zinc-300 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  {isLoadingMore ? "(loading…)" : `(load ${loadMoreCount.toLocaleString()} more)`}
                </button>
              )}
              </div>
            );
          })}
          {(() => {
            const totalCount = pillDefs.reduce((sum, p) => sum + p.count, 0);
            const totalLoaded = pillDefs.reduce((sum, p) => sum + (basisLoadedShownCounts[p.key]?.loaded ?? 0), 0);
            const totalShown = pillDefs.reduce((sum, p) => sum + (basisLoadedShownCounts[p.key]?.shown ?? 0), 0);
            return (
              <div className="flex items-center gap-2 px-3 py-1.5 mt-1 border-t border-zinc-100 dark:border-zinc-800 text-xs font-medium">
                <span className="w-3 shrink-0" />
                <span className="flex-1 min-w-0 text-zinc-700 dark:text-zinc-200">Total</span>
                {!isFullSample && (
                  <span className="w-14 text-right tabular-nums shrink-0 text-zinc-500 dark:text-zinc-400">
                    {totalCount.toLocaleString()}
                  </span>
                )}
                <span className="w-12 text-right tabular-nums shrink-0 text-zinc-500 dark:text-zinc-400">
                  {(isFullSample ? totalCount : totalLoaded).toLocaleString()}
                </span>
                <span className="w-12 text-right tabular-nums shrink-0 text-emerald-600 dark:text-emerald-400">
                  {totalShown.toLocaleString()}
                </span>
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
}
