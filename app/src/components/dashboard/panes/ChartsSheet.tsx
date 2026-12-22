"use client";

import { useState } from "react";
import { LuChevronDown, LuSlidersHorizontal, LuX } from "react-icons/lu";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { TaxonHeader } from "@/components/dashboard/TaxonHeader";
import { FilterCharts } from "@/components/dashboard/FilterCharts";

const mv = () => (window as unknown as { MV?: string }).MV;
export function ChartsButton() {
  const { onViewModeChange, selectedRow, setSinglePane, viewMode } = useDashboard();
  const bottom = mv() === "bottom";
  return (
    <div className="shrink-0 flex gap-2 px-2 py-1.5 bg-white dark:bg-zinc-900 border-t border-zinc-200">
      {bottom && (
        <div role="tablist" className="flex-1 flex gap-1 p-0.5 rounded-lg bg-zinc-100 text-xs">
          {([["reassessments", "Assessed", selectedRow?.assessed], ["new-assessments", "Awaiting", selectedRow?.notEvaluated]] as const).map(([m, l, n]) => (
            <button key={m} type="button" data-view={m} onClick={() => onViewModeChange?.(m)} className={`flex-1 rounded-md px-2 whitespace-nowrap ${viewMode === m ? "bg-white shadow-sm font-semibold text-zinc-900" : "text-zinc-500"}`}>
              {l}{viewMode !== m && <span className="tabular-nums"> {n?.toLocaleString()}</span>}
            </button>))}
        </div>)}
      <button type="button" data-open-charts onClick={() => setSinglePane("charts")}
        className={`${bottom ? "px-3" : "flex-1"} flex items-center justify-center gap-2 py-2 rounded-md text-sm font-medium whitespace-nowrap bg-zinc-900 text-white`}>
        <LuSlidersHorizontal className="w-4 h-4" aria-hidden />Charts &amp; filters
      </button>
    </div>
  );
}
export function CountSwitch({ total }: { total: number }) {
  const { onViewModeChange, selectedRow, viewMode } = useDashboard();
  const [open, setOpen] = useState(false);
  const rows = [["reassessments", "Assessed", selectedRow?.assessed], ["new-assessments", "Awaiting 1st assessment", selectedRow?.notEvaluated]] as const;
  return (
    <span className="relative">
      <button type="button" data-count-switch onClick={() => setOpen(!open)} className="flex items-center gap-1.5 px-2 py-1 -ml-1 rounded-md border border-zinc-200 whitespace-nowrap">
        <span className="text-base leading-none font-bold tabular-nums">{total.toLocaleString()}</span>
        <span className="text-sm leading-none font-semibold">{viewMode === "new-assessments" ? "awaiting" : "assessed"}</span>
        <LuChevronDown className="w-3.5 h-3.5 text-zinc-400" />
      </button>
      {open && <span className="absolute z-50 top-full mt-1 -left-1 w-64 rounded-lg border border-zinc-200 bg-white shadow-lg p-1 text-sm">
        {rows.map(([m, l, n]) => <button key={m} type="button" data-view={m} onClick={() => { onViewModeChange?.(m); setOpen(false); }}
          className={`w-full flex justify-between px-2.5 py-2.5 rounded-md ${viewMode === m ? "bg-zinc-100 font-semibold" : ""}`}><span>{l}</span><span className="tabular-nums">{n?.toLocaleString()}</span></button>)}
      </span>}
    </span>
  );
}
export const countSwitchOn = () => typeof window !== "undefined" && mv() === "title";

export function ChartsSheet() {
  const { clearFiltersKeepingTaxon, filtersBeyondTaxon, setSinglePane, totalFiltered } = useDashboard();
  const close = () => setSinglePane("species");
  return (
    <div className="fixed inset-0 z-[60] flex flex-col justify-end">
      <button type="button" aria-label="Close the charts" onClick={close} className="absolute inset-0 bg-zinc-950/40" />
      <div role="dialog" aria-label="Charts and filters" className="relative h-[84%] flex flex-col rounded-t-2xl overflow-hidden bg-zinc-50 dark:bg-zinc-950 shadow-2xl">
        <div className="shrink-0 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800">
          <div aria-hidden className="mx-auto mt-2 w-9 h-1 rounded-full bg-zinc-300 dark:bg-zinc-600" />
          <div className="flex items-center gap-3 px-4 py-2">
            <h2 className="text-sm font-semibold">Charts &amp; filters</h2>
            {filtersBeyondTaxon && <button type="button" onClick={clearFiltersKeepingTaxon} className="ml-auto text-xs text-zinc-500 underline">Clear all</button>}
            <button type="button" aria-label="Close" onClick={close} className={`${filtersBeyondTaxon ? "" : "ml-auto"} p-1 text-zinc-500`}><LuX className="w-4 h-4" /></button>
          </div>
        </div>
        <div data-sheet-scroll className="@container flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-2 space-y-2">
          <FilterCharts rows />
          {/* The described breakdown and the full header, for whoever wants them. */}
          <TaxonHeader row />
        </div>
        <div className="shrink-0 px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] bg-white dark:bg-zinc-900 border-t border-zinc-200 dark:border-zinc-800">
          <button type="button" data-show-species onClick={close} className="w-full py-2 rounded-md text-sm font-medium bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900">
            Show {totalFiltered.toLocaleString()} species
          </button>
        </div>
      </div>
    </div>
  );
}
