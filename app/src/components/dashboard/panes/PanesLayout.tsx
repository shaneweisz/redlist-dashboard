"use client";

import { LuChartBar, LuMaximize2, LuMinimize2, LuPanelLeftOpen } from "react-icons/lu";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { TaxonHeader } from "@/components/dashboard/TaxonHeader";
import { FilterCharts } from "@/components/dashboard/FilterCharts";
import { paneSizes } from "@/lib/dashboard/panes";
import { PanesShell, type PaneSlot } from "@/components/dashboard/panes/PanesShell";
import { PanesBar } from "@/components/dashboard/panes/PanesBar";
import { SpeciesPaneBody, SpeciesPaneHeader } from "@/components/dashboard/panes/SpeciesPane";

/**
 * The dashboard as two panes: the charts that filter, at the left with three
 * fifths of the width (or compressed to a column), and the species they leave. An open species is shown in the species
 * pane, as its table row with its detail below, and the charts fold to a
 * rail until it is closed. What each pane holds is the classic page's own
 * components in their compact forms.
 */
export function PanesLayout() {
  const { chartsColumn, filtersBeyondTaxon, isNewAssessments, selectedSpeciesKey, setChartsColumn, setSelectedSpeciesKey } = useDashboard();
  const slots: PaneSlot[] = [
    {
      id: "charts",
      label: "Charts",
      share: { weight: 3 },
      narrow: "clamp(18.75rem, 19vw, 23rem)",
      // The rail: the pane's name up its side, the whole of it a button that
      // closes the species and so brings the charts back. A dot says filters
      // are in force (they are named in the bar above).
      rail: (
        <button type="button" data-charts-rail onClick={() => setSelectedSpeciesKey(null)}
          title="Close the species and show the charts" aria-label="Close the species and show the charts"
          className="flex-1 flex flex-col items-center gap-2 py-3 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100">
          <LuPanelLeftOpen className="w-4 h-4 shrink-0" aria-hidden />
          <span className="relative">
            <LuChartBar className="w-4 h-4" aria-hidden />
            {filtersBeyondTaxon && <span aria-hidden className="absolute -top-1 -right-1 w-1.5 h-1.5 rounded-full bg-blue-500" />}
          </span>
          <span className="text-xs font-semibold tracking-wide [writing-mode:vertical-rl] rotate-180">Charts{filtersBeyondTaxon ? " (filtered)" : ""}</span>
        </button>
      ),
      render: (size) => (
        <div className="@container relative p-2 space-y-2">
          {/* No title row to hold it: the control sits in the header card's corner. */}
          <button type="button" onClick={() => setChartsColumn(!chartsColumn)} aria-pressed={chartsColumn}
            title={chartsColumn ? "Widen the charts" : "Compress the charts to one column"}
            aria-label={chartsColumn ? "Widen the charts" : "Compress the charts to one column"}
            className="absolute z-10 top-3.5 right-3.5 p-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800">
            {/* Expand and collapse arrows: the panel icons are the rails'. */}
            {chartsColumn ? <LuMaximize2 className="w-3.5 h-3.5" aria-hidden /> : <LuMinimize2 className="w-3.5 h-3.5" aria-hidden />}
          </button>
          <TaxonHeader compact row />
          <FilterCharts compact rows={size !== "narrow"} />
        </div>
      ),
    },
    {
      id: "species",
      label: "Species",
      // Two fifths, within what the table reads well at: wide enough for a
      // name beside its narrow columns, and no wider than leaves that name
      // column mostly empty. Species awaiting assessment have two more
      // columns (the literature counts), and the room for them.
      share: { weight: 2, min: isNewAssessments ? "32rem" : "28rem", max: isNewAssessments ? "36rem" : "32rem" },
      header: <SpeciesPaneHeader />,
      render: () => <SpeciesPaneBody />,
    },
  ];
  return <PanesShell bar={<PanesBar />} sizes={paneSizes(selectedSpeciesKey != null, chartsColumn)} slots={slots} />;
}
