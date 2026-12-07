"use client";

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

/** The species pane's Table | Triage switch, in the bar: there while the
 *  pane has the room for either (no species open). */
export function SpeciesViewSwitch() {
  const { chartsExpanded, selectedSpeciesKey, setSpeciesView, speciesView } = useDashboard();
  const hasTriage = useHasTriage();
  if (selectedSpeciesKey != null || chartsExpanded || !hasTriage) return null;
  return (
    <div role="radiogroup" aria-label="Show the species as" className={CHART_SEGMENTED_CLASS}>
      {(["table", "triage"] as const).map((view) => (
        <button key={view} type="button" role="radio" aria-checked={speciesView === view}
          onClick={() => setSpeciesView(view)} className={chartSegmentClass(speciesView === view)}>
          {view === "table" ? "Table" : "Triage"}
        </button>
      ))}
    </div>
  );
}

/** The species: the full table, or the triage with a condensed list beside
 *  it; narrow, the condensed list alone. */
export function SpeciesPaneBody({ shown }: { shown: PaneShown }) {
  const { expandSpecies, speciesView, triagePointerInRef } = useDashboard();
  const hasTriage = useHasTriage();
  if (shown === "narrow") return <SpeciesTable condensed onExpand={expandSpecies} />;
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
