"use client";

import { LuMaximize2 } from "react-icons/lu";
import { DebouncedSearchInput } from "@/components/redlist/DebouncedSearchInput";
import { Spinner } from "@/components/dashboard/parts";
import { CHART_SEGMENTED_CLASS, chartSegmentClass } from "@/components/redlist/chart-controls";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { SpeciesTable } from "@/components/dashboard/SpeciesTable";
import { TriagePanel } from "@/components/dashboard/Triage";
import type { PaneShown } from "@/components/dashboard/panes/PanesShell";

/** Whether this view has a triage to switch to: not for a single searched species. */
function useHasTriage(): boolean {
  const { isNewAssessments, isSingleSpecies, showPriority, singleSpecies } = useDashboard();
  return isNewAssessments ? !(isSingleSpecies && singleSpecies) : showPriority;
}

/** The species pane's Table | Triage switch, in the bar: there while no
 *  species is open. With the charts expanded neither is showing, and
 *  choosing one gives the species pane the room. */
export function SpeciesViewSwitch() {
  const { chartsExpanded, selectedSpeciesKey, setChartsExpanded, setSpeciesView, speciesView } = useDashboard();
  const hasTriage = useHasTriage();
  if (selectedSpeciesKey != null || !hasTriage) return null;
  const showing = chartsExpanded ? null : speciesView;
  return (
    <div role="radiogroup" aria-label="Show the species as" className={CHART_SEGMENTED_CLASS}>
      {(["table", "triage"] as const).map((view) => (
        <button key={view} type="button" role="radio" aria-checked={showing === view}
          onClick={() => { setSpeciesView(view); if (chartsExpanded) setChartsExpanded(false); }} className={chartSegmentClass(showing === view)}>
          {view === "table" ? "Table" : "Triage"}
        </button>
      ))}
    </div>
  );
}

/** The species pane's header row: its name, how many species the filters
 *  leave, the name filter and, while the pane is a column, a way to give it
 *  the room. */
export function SpeciesPaneHeader() {
  const {
    chartsExpanded, expandSpecies, handleSearch, searchFilter, selectedSpeciesKey, singleSpeciesPreview,
    speciesLoading, totalFiltered,
  } = useDashboard();
  const narrow = chartsExpanded || selectedSpeciesKey != null;
  return (
    <div className="shrink-0 flex items-center gap-2 min-h-11 px-3 py-1.5 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800">
      <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Species</h2>
      <span data-species-count className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400 whitespace-nowrap flex items-center">
        {speciesLoading && totalFiltered === 0 && !singleSpeciesPreview ? <Spinner className="h-3.5 w-3.5" /> : totalFiltered.toLocaleString()}
      </span>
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
      {narrow && (
        <button type="button" onClick={expandSpecies} title="Expand the species list" aria-label="Expand the species list"
          className="shrink-0 p-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800">
          <LuMaximize2 className="w-3.5 h-3.5" aria-hidden />
        </button>
      )}
    </div>
  );
}

/** The species: the full table, or the triage with a condensed list beside
 *  it; narrow, the condensed list alone. */
export function SpeciesPaneBody({ shown }: { shown: PaneShown }) {
  const { speciesView, triagePointerInRef } = useDashboard();
  const hasTriage = useHasTriage();
  if (shown === "narrow") return <SpeciesTable condensed />;
  if (speciesView === "triage" && hasTriage) {
    return (
      <div className="h-full flex min-h-0">
        <div className="flex-1 min-w-0 min-h-0 flex flex-col p-4"
          onMouseEnter={() => { triagePointerInRef.current = true; }}
          onMouseLeave={() => { triagePointerInRef.current = false; }}>
          <TriagePanel />
        </div>
        <div className="w-[21rem] shrink-0 min-h-0 border-l border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
          <SpeciesTable condensed />
        </div>
      </div>
    );
  }
  return <div className="p-3"><SpeciesTable /></div>;
}
