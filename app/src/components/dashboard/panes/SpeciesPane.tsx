"use client";

import { useEffect, useRef } from "react";
import { DebouncedSearchInput } from "@/components/redlist/DebouncedSearchInput";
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

/** The species pane's header row: its name, how many species the filters
 *  leave, the Table | Scatter switch and the name filter. */
export function SpeciesPaneHeader() {
  const {
    handleSearch, searchFilter, singleSpeciesPreview, speciesLoading, totalFiltered,
  } = useDashboard();
  return (
    <div className="shrink-0 flex items-center gap-2 min-h-11 px-3 py-1.5 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800">
      <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Species</h2>
      <span data-species-count className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400 whitespace-nowrap flex items-center">
        {speciesLoading && totalFiltered === 0 && !singleSpeciesPreview ? <Spinner className="h-3.5 w-3.5" /> : totalFiltered.toLocaleString()}
      </span>
      <SpeciesViewSwitch />
      <div className="relative min-w-0 flex-1 max-w-xs ml-auto">
        <DebouncedSearchInput
          onSearch={handleSearch}
          initialValue={searchFilter}
          placeholder="Filter by name..."
          className="w-full pl-7 pr-2 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 placeholder-zinc-500 dark:placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-400 dark:focus:ring-zinc-500 text-xs"
        />
        <svg className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-400 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>
      </div>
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
