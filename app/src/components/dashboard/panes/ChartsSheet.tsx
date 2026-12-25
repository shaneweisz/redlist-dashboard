"use client";

import { useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import { LuSlidersHorizontal, LuX } from "react-icons/lu";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { FilterCharts } from "@/components/dashboard/FilterCharts";
import { TaxonHeader } from "@/components/dashboard/TaxonHeader";
import { useHasAwaiting, useHeaderState } from "@/components/dashboard/header-state";
import { shortCount } from "@/lib/dashboard/values";

const FOOT = "shrink-0 px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] bg-white dark:bg-zinc-900 border-t border-zinc-200 dark:border-zinc-800";
const MAIN_BUTTON = "flex items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900";

/** Assessed | Awaiting: which species the list is of. The list's own count is
 *  above it, so only the other view, the one to go to, has its number; and
 *  not while filtered, as it is the whole taxon's. */
function ViewTabs() {
  const { onViewModeChange, placeHere, selectedRow, viewMode } = useDashboard();
  // A person's species are assessed ones: their header has no such switch either.
  const { person, matches } = useHeaderState();
  const hasAwaiting = useHasAwaiting();
  if (!onViewModeChange || !hasAwaiting || person) return null;
  return (
    <div role="tablist" aria-label="View" data-view-tabs className="flex-1 min-w-0 flex gap-1 p-0.5 rounded-lg bg-zinc-100 dark:bg-zinc-800/70 text-xs">
      {([
        ["reassessments", "Assessed", "Species Assessed", selectedRow?.assessed],
        ["new-assessments", "Awaiting", "Awaiting 1st Assessment", selectedRow?.notEvaluated],
      ] as const).map(([mode, label, name, n]) => {
        const selected = viewMode === mode;
        // In a place the taxon's numbers are not the place's (R15): no number, and never "none".
        const empty = !placeHere && !selected && n === 0 && !selectedRow?.pending;
        const count = selected || n == null || selectedRow?.pending || matches?.narrowed || placeHere ? null : n;
        return (
          <button key={mode} type="button" role="tab" aria-selected={selected} disabled={empty}
            aria-label={count == null ? name : `${name}: ${count.toLocaleString()}`}
            onClick={() => { if (!selected) onViewModeChange(mode); }}
            className={`flex-auto px-1.5 py-1.5 rounded-md whitespace-nowrap ${selected
              ? "bg-white dark:bg-zinc-900 shadow-sm font-semibold text-zinc-900 dark:text-zinc-100"
              : empty ? "text-zinc-400 dark:text-zinc-500" : "text-zinc-600 dark:text-zinc-300"}`}>
            {label}{count != null && <span className="tabular-nums"> {shortCount(count)}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Pinned under the list, in reach of a thumb: the view, and the way to the charts. */
export function ChartsBar({ buttonRef }: { buttonRef: RefObject<HTMLButtonElement | null> }) {
  const { openChartsSheet, speciesLoading } = useDashboard();
  // The charts' code, once the list is in: fetched when the sheet is first
  // drawn, its cards are empty until it comes, which a phone can wait for.
  useEffect(() => {
    if (speciesLoading) return;
    const t = setTimeout(() => {
      void import("@/components/redlist/FilterBarChart").catch(() => {});
      void import("@/components/redlist/YearBarChart").catch(() => {});
    }, 500);
    return () => clearTimeout(t);
  }, [speciesLoading]);
  return (
    <div className={`${FOOT} flex gap-2`}>
      <ViewTabs />
      <button ref={buttonRef} type="button" data-open-charts aria-haspopup="dialog" onClick={openChartsSheet} className={`${MAIN_BUTTON} shrink-0 only:flex-1 px-3 py-2`}>
        <LuSlidersHorizontal className="w-4 h-4 shrink-0" aria-hidden />
        <span>Charts<span className="max-[359px]:hidden"> &amp; filters</span></span>
      </button>
    </div>
  );
}

/** How far down (px) the sheet's top is dragged to close it. */
const CLOSE_DRAG = 80;

/**
 * The charts over the list, in a window with room for one pane: pick in them
 * and the button at the bottom says how many species that leaves. Closed by
 * that button, its ×, a tap above it, a drag down, Escape, or Back.
 */
export function ChartsSheet({ openerRef, scrollTopRef }: {
  /** Has the focus again once the sheet closes. */
  openerRef: RefObject<HTMLButtonElement | null>;
  /** Where its charts were scrolled to, for when it opens again. */
  scrollTopRef: RefObject<number>;
}) {
  const { clearFiltersKeepingTaxon, closeChartsSheet, error, filtersBeyondTaxon, previewOnTriage, searchFilter, speciesLoading, answerPending, totalFiltered } = useDashboard();
  const sheet = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const opener = openerRef.current;
    sheet.current?.focus({ preventScroll: true });
    if (scroller.current) scroller.current.scrollTop = scrollTopRef.current;
    return () => opener?.focus({ preventScroll: true });
  }, [openerRef, scrollTopRef]);
  useEffect(() => {
    // Not an Escape for something in the sheet: a field being typed in, or an
    // open menu or note, which closes itself on it. Capture, to see that
    // still open.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || (e.target as Element).closest?.("input, select, textarea")) return;
      // Nor for the place's map, open over the sheet.
      if (document.querySelector("dialog[open]")) return;
      if (!sheet.current?.querySelector("[aria-expanded=true]")) closeChartsSheet();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [closeChartsSheet]);
  // No mouseleave comes from a chart that goes while hovered: its preview on
  // the list's scatter ends here.
  useEffect(() => () => previewOnTriage(null), [previewOnTriage]);

  // Where a drag of its top started, and how far down it is drawn. Letting go
  // measures from the pointer itself: a flick's last move may not be drawn yet.
  const dragFrom = useRef<number | null>(null);
  const [draggedBy, setDraggedBy] = useState(0);
  const draggedTo = (e: PointerEvent) => (dragFrom.current == null ? 0 : Math.max(0, e.clientY - dragFrom.current));
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest("button")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragFrom.current = e.clientY;
  };
  // No number while there is none to give: still loading, or the list failed to.
  const counting = ((speciesLoading || !!error) && totalFiltered === 0) || answerPending;
  return (
    <div className="fixed inset-0 z-40 flex flex-col justify-end text-zinc-900 dark:text-zinc-100">
      <div aria-hidden data-sheet-scrim onClick={closeChartsSheet} className="absolute inset-0 bg-zinc-950/40" />
      <div ref={sheet} role="dialog" aria-modal="true" aria-label="Charts and filters" tabIndex={-1} data-charts-sheet
        style={draggedBy ? { transform: `translateY(${draggedBy}px)` } : undefined}
        className="relative h-[calc(100%-3.5rem)] flex flex-col rounded-t-2xl overflow-hidden outline-none bg-zinc-50 dark:bg-zinc-950 shadow-2xl transition-[translate] duration-200 starting:translate-y-full motion-reduce:transition-none">
        <div data-sheet-handle
          onPointerDown={onPointerDown}
          onPointerMove={(e) => setDraggedBy(draggedTo(e))}
          onPointerUp={(e) => {
            const by = draggedTo(e);
            dragFrom.current = null;
            if (by > CLOSE_DRAG) closeChartsSheet(); else setDraggedBy(0);
          }}
          onPointerCancel={() => { dragFrom.current = null; setDraggedBy(0); }}
          className="shrink-0 touch-none bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800">
          <div aria-hidden className="mx-auto mt-2 w-9 h-1 rounded-full bg-zinc-300 dark:bg-zinc-600" />
          <div className="flex items-center gap-2 pl-4 pr-2 py-1">
            <h2 className="mr-auto text-sm font-semibold">Charts &amp; filters</h2>
            {(filtersBeyondTaxon || !!searchFilter) && (
              <button type="button" onClick={clearFiltersKeepingTaxon} title="Remove every filter; the taxon stays"
                className="px-2 py-1.5 rounded-md text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800">Clear all</button>
            )}
            <button type="button" aria-label="Close the charts" onClick={closeChartsSheet}
              className="p-2 rounded-md text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"><LuX className="w-4 h-4" aria-hidden /></button>
          </div>
        </div>
        <div ref={scroller} data-sheet-scroll onScroll={(e) => { scrollTopRef.current = e.currentTarget.scrollTop; }}
          className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain">
          {/* Whose charts these are: the sheet covers the breadcrumb. */}
          <div className="@container relative p-2 space-y-2">
            <TaxonHeader row views={false} />
            <FilterCharts rows />
          </div>
        </div>
        <div className={FOOT}>
          <button type="button" data-show-species onClick={closeChartsSheet} className={`${MAIN_BUTTON} w-full px-3 py-2`}>
            {counting ? "Show the species" : `Show ${totalFiltered.toLocaleString()} species`}
          </button>
        </div>
      </div>
    </div>
  );
}
