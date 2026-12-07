"use client";

import { LuPanelRightOpen } from "react-icons/lu";
import { MdScatterPlot } from "react-icons/md";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { TriagePanel } from "@/components/dashboard/Triage";
import type { PaneShown } from "@/components/dashboard/panes/PanesShell";

/** Whether this view has a triage: not for a single searched species. */
export function useHasTriage(): boolean {
  const { isNewAssessments, isSingleSpecies, showPriority, singleSpecies } = useDashboard();
  return isNewAssessments ? !(isSingleSpecies && singleSpecies) : showPriority;
}

/**
 * The triage pane, at the right: a rail that says what it is (and whether a
 * box drawn on it is still filtering), or the scatter in a panel, or the
 * scatter with the room. Its own header buttons (in TriagePanel) expand it
 * and put it back to a rail.
 */
export function TriagePaneBody({ shown }: { shown: PaneShown }) {
  const { isNewAssessments, priorityBox, priorityInBox, setTriagePane, triagePointerInRef, triageTitle } = useDashboard();
  if (shown === "rail") {
    return (
      <button type="button" onClick={() => setTriagePane("open")}
        aria-expanded={false}
        aria-label={`Show ${triageTitle}${priorityBox ? ` (${priorityInBox.toLocaleString()} species selected)` : ""}`}
        title={isNewAssessments
          ? "Show First Assessment Triage: years since described against GBIF records"
          : "Show Reassessment Triage: years since assessment against GBIF records"}
        className="w-full h-full flex flex-col items-center gap-3 py-3 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800 hover:text-zinc-800 dark:hover:text-zinc-100 cursor-pointer transition-colors">
        <LuPanelRightOpen aria-hidden size={16} />
        <MdScatterPlot aria-hidden size={18} />
        <span className="[writing-mode:vertical-rl] rotate-180 text-sm font-semibold text-zinc-700 dark:text-zinc-200 whitespace-nowrap">{triageTitle}</span>
        {priorityBox && (
          <span className="[writing-mode:vertical-rl] rotate-180 text-[11px] font-medium px-0.5 py-1.5 rounded-md bg-zinc-800 text-white dark:bg-zinc-200 dark:text-zinc-900 whitespace-nowrap">
            {priorityInBox.toLocaleString()} selected
          </span>
        )}
      </button>
    );
  }
  return (
    <div className={`h-full min-h-0 flex flex-col ${shown === "large" ? "p-4" : "p-3"}`}
      onMouseEnter={() => { triagePointerInRef.current = true; }}
      onMouseLeave={() => { triagePointerInRef.current = false; }}>
      <TriagePanel />
    </div>
  );
}
