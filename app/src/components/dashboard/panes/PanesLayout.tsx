"use client";

import { LuChartBar, LuMaximize2, LuMinimize2, LuPanelLeftClose, LuPanelLeftOpen } from "react-icons/lu";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { TaxonHeader } from "@/components/dashboard/TaxonHeader";
import { FilterCharts } from "@/components/dashboard/FilterCharts";
import { paneSizes } from "@/lib/dashboard/panes";
import { PanesShell, type PaneSlot } from "@/components/dashboard/panes/PanesShell";
import { PanesBar } from "@/components/dashboard/panes/PanesBar";
import { SpeciesPaneBody, SpeciesPaneHeader } from "@/components/dashboard/panes/SpeciesPane";
import { OneSpeciesBody, OneSpeciesHeader } from "@/components/dashboard/panes/OneSpeciesPane";

/** A narrow pane's column: a readable list at the least, a little more on a wide screen. */
const NARROW = "clamp(18.75rem, 19vw, 23rem)";
/** The species list as a column: room for a name, category, year and GBIF total. */
const LIST = "clamp(21rem, 25vw, 26rem)";

/**
 * The dashboard as three panes, broad to specific: the charts that filter
 * (always a column at the left), the species they leave, and one species
 * while one is open. What each pane
 * holds is the classic page's own components, asked for their narrow form
 * where the pane is narrow.
 */
export function PanesLayout() {
  const { chartsExpanded, chartsRail, filtersBeyondTaxon, selectedSpeciesKey, setChartsExpanded, setChartsRail } = useDashboard();
  const CORNER = "p-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800";
  const slots: PaneSlot[] = [
    {
      id: "charts",
      label: "Charts",
      narrowWidth: NARROW,
      // The rail: the pane's name up its side, the whole of it a button that
      // brings the column back. A dot says filters are in force (they are
      // named in the bar above).
      rail: (
        <button type="button" data-charts-rail onClick={() => setChartsRail(false)} aria-expanded={false}
          title="Show the charts" aria-label="Show the charts"
          className="flex-1 flex flex-col items-center gap-2 py-3 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100">
          <LuPanelLeftOpen className="w-4 h-4 shrink-0" aria-hidden />
          <span className="relative">
            <LuChartBar className="w-4 h-4" aria-hidden />
            {filtersBeyondTaxon && <span aria-hidden className="absolute -top-1 -right-1 w-1.5 h-1.5 rounded-full bg-blue-500" />}
          </span>
          <span className="text-xs font-semibold tracking-wide [writing-mode:vertical-rl] rotate-180">Charts{filtersBeyondTaxon ? " (filtered)" : ""}</span>
        </button>
      ),
      render: (shown) => (
        <div className={`relative ${shown === "narrow" ? "p-2 space-y-2" : "p-4 space-y-3"}`}>
          {/* No title row to hold them: the controls sit in the header card's corner. */}
          <div className={`absolute z-10 flex gap-1 ${shown === "narrow" ? "top-3.5 right-3.5" : "top-6 right-6"}`}>
            {!chartsExpanded && (
              <button type="button" onClick={() => setChartsRail(true)} title="Hide the charts" aria-label="Hide the charts" className={CORNER}>
                <LuPanelLeftClose className="w-3.5 h-3.5" aria-hidden />
              </button>
            )}
            <button type="button" onClick={() => setChartsExpanded(!chartsExpanded)}
              aria-pressed={chartsExpanded}
              title={chartsExpanded ? "Collapse the charts to a column" : "Expand the charts"}
              aria-label={chartsExpanded ? "Collapse the charts to a column" : "Expand the charts"}
              className={CORNER}>
              {chartsExpanded ? <LuMinimize2 className="w-3.5 h-3.5" aria-hidden /> : <LuMaximize2 className="w-3.5 h-3.5" aria-hidden />}
            </button>
          </div>
          <TaxonHeader compact={shown === "narrow"} />
          <FilterCharts compact={shown === "narrow"} />
        </div>
      ),
    },
    {
      id: "species",
      label: "Species",
      narrowWidth: LIST,
      header: <SpeciesPaneHeader />,
      render: (shown) => <SpeciesPaneBody shown={shown} />,
    },
    {
      id: "one",
      label: "Species detail",
      narrowWidth: LIST,
      header: <OneSpeciesHeader />,
      render: () => <OneSpeciesBody />,
    },
  ];
  return <PanesShell bar={<PanesBar />} sizes={paneSizes(selectedSpeciesKey != null, chartsExpanded, chartsRail)} slots={slots} />;
}
