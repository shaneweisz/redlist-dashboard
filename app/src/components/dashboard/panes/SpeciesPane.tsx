"use client";

import { useEffect, useRef } from "react";
import { ActiveFilterChips } from "@/components/dashboard/ActiveFilterChips";
import { Spinner } from "@/components/dashboard/parts";
import { CHART_SEGMENTED_CLASS, chartSegmentClass } from "@/components/redlist/chart-controls";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { SpeciesTable } from "@/components/dashboard/SpeciesTable";
import { TriagePanel } from "@/components/dashboard/Triage";

/** Whether this view has a triage to switch to: not for a single searched species. */
function useHasTriage(): boolean {
  const { isNewAssessments, isSingleSpecies, showPriority, singleSpecies } = useDashboard();
  return isNewAssessments ? !(isSingleSpecies && singleSpecies) : showPriority;
}

/** The species pane's Table | Scatter switch, in its header row. The
 *  scatter is the triage's: two views of one list. */
function SpeciesViewSwitch() {
  const { setSpeciesView, speciesView } = useDashboard();
  const hasTriage = useHasTriage();
  if (!hasTriage) return null;
  return (
    <div role="radiogroup" aria-label="Show the species as" className={CHART_SEGMENTED_CLASS}>
      {(["table", "triage"] as const).map((view) => (
        <button key={view} type="button" role="radio" aria-checked={speciesView === view}
          onClick={() => setSpeciesView(view)} className={chartSegmentClass(speciesView === view)}>
          {view === "table" ? "Table" : "Scatter"}
        </button>
      ))}
    </div>
  );
}

/** The filters in force, as the classic page's removable pills in one line
 *  that scrolls sideways, with Clear all (which keeps the taxon) after them.
 *  The name filter has a pill here too: its field is the table's, and the
 *  scatter has none. */
export function PaneFilterChips() {
  const { clearFiltersKeepingTaxon, filtersBeyondTaxon, handleSearch, searchFilter } = useDashboard();
  return (
    <div role="group" aria-label="Active filters" data-filter-strip className="min-w-0 flex-1 flex items-center gap-1.5">
      <div className="min-w-0 flex-1 flex flex-nowrap items-center gap-1 overflow-x-auto [scrollbar-width:thin] [&_button]:shrink-0 [&_button]:whitespace-nowrap [&_button]:px-2 [&_button]:py-0.5 [&_button]:text-[11px] [&_button_span]:text-[11px]">
        <ActiveFilterChips grouped={false} omitTaxon />
        {!!searchFilter && (
          <button type="button" onClick={() => handleSearch("")} title="Remove the name filter"
            className="font-medium rounded-full bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 flex items-center gap-1 hover:opacity-80">
            Name: {searchFilter} <span>×</span>
          </button>
        )}
      </div>
      {(filtersBeyondTaxon || !!searchFilter) && (
        <button type="button" onClick={clearFiltersKeepingTaxon} title="Remove every filter; the taxon stays"
          className="shrink-0 px-1.5 py-0.5 text-[11px] font-medium rounded-full whitespace-nowrap text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800">
          Clear all
        </button>
      )}
    </div>
  );
}

/** The same filters up the species pane's rail: pills to read, not to press
 *  (the rail around them is one button, which brings the list back). */
export function RailFilterPills() {
  const { searchFilter } = useDashboard();
  return (
    <div inert aria-hidden data-rail-filters
      className="min-h-0 flex flex-col items-center gap-1 overflow-hidden [&_button]:shrink-0 [&_button]:[writing-mode:vertical-rl] [&_button]:rotate-180 [&_button]:max-h-36 [&_button]:overflow-hidden [&_button]:whitespace-nowrap [&_button]:px-0.5 [&_button]:py-1.5 [&_button]:text-[11px] [&_button_span]:hidden">
      <ActiveFilterChips grouped={false} omitTaxon />
      {!!searchFilter && (
        <button type="button" className="font-medium rounded-full bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">Name: {searchFilter}</button>
      )}
    </div>
  );
}

/** The species pane's header row: its name, how many species the filters
 *  leave, the Table | Scatter switch and those filters. (The name filter is
 *  in the table, beside its Name heading.) */
export function SpeciesPaneHeader() {
  const { singleSpeciesPreview, speciesLoading, totalFiltered } = useDashboard();
  return (
    <div className="shrink-0 flex items-center gap-2 min-h-11 px-3 py-1.5 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800">
      <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Species</h2>
      <span data-species-count className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400 whitespace-nowrap flex items-center">
        {speciesLoading && totalFiltered === 0 && !singleSpeciesPreview ? <Spinner className="h-3.5 w-3.5" /> : totalFiltered.toLocaleString()}
      </span>
      <SpeciesViewSwitch />
      <PaneFilterChips />
    </div>
  );
}

/** The species: the table, or the triage. The open species (shown in the
 *  pane at the right) is brought into view in the table once, wherever it
 *  was opened from: a step, a dot on the scatter, a link. */
export function SpeciesPaneBody() {
  const { paginatedSpecies, selectedSpeciesKey, speciesView, triagePointerInRef } = useDashboard();
  const hasTriage = useHasTriage();
  const triage = speciesView === "triage" && hasTriage;
  const anchor = useRef<HTMLDivElement>(null);
  const shown = useRef<string | null>(null);
  useEffect(() => {
    if (selectedSpeciesKey == null) { shown.current = null; return; }
    if (shown.current === selectedSpeciesKey) return;
    const row = anchor.current?.querySelector(`[data-species-row="${CSS.escape(selectedSpeciesKey)}"]`);
    if (!row) return; // not on the page shown (yet)
    shown.current = selectedSpeciesKey;
    row.scrollIntoView({ block: "nearest" });
  }, [selectedSpeciesKey, paginatedSpecies, triage]);
  if (triage) {
    return (
      <div ref={anchor} className="h-full min-h-0 flex flex-col p-3"
        onMouseEnter={() => { triagePointerInRef.current = true; }}
        onMouseLeave={() => { triagePointerInRef.current = false; }}>
        <TriagePanel />
      </div>
    );
  }
  return <div ref={anchor} className="h-full bg-white dark:bg-zinc-900"><SpeciesTable condensed /></div>;
}
