"use client";

import { LuMaximize2, LuMinimize2 } from "react-icons/lu";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { TaxonHeader } from "@/components/dashboard/TaxonHeader";
import { FilterCharts } from "@/components/dashboard/FilterCharts";
import { paneSizes } from "@/lib/dashboard/panes";
import { PanesShell, type PaneSlot } from "@/components/dashboard/panes/PanesShell";
import { PanesBar } from "@/components/dashboard/panes/PanesBar";
import { SpeciesPaneBody } from "@/components/dashboard/panes/SpeciesPane";
import { TriagePaneBody, useHasTriage } from "@/components/dashboard/panes/TriagePane";
import { OneSpeciesBody, OneSpeciesHeader } from "@/components/dashboard/panes/OneSpeciesPane";

/** A narrow pane's column: a readable list at the least, a little more on a wide screen. */
const NARROW = "clamp(18.75rem, 19vw, 23rem)";
/** The species list as a column: room for a name, category, year and GBIF total. */
const LIST = "clamp(21rem, 25vw, 26rem)";
/** The triage as an open panel: the classic sidebar's width. */
const TRIAGE = "26rem";

/**
 * The dashboard as panes, broad to specific: the charts that filter, the
 * species they leave, and one species while one is open; then the triage, a
 * tool beside them. What each pane
 * holds is the classic page's own components, asked for their narrow form
 * where the pane is narrow.
 */
export function PanesLayout() {
  const { chartsExpanded, selectedSpeciesKey, setChartsExpanded, triagePane, triageTitle } = useDashboard();
  const hasTriage = useHasTriage();
  const slots: PaneSlot[] = [
    {
      id: "charts",
      label: "Charts",
      narrowWidth: NARROW,
      render: (shown) => (
        <div className={`relative ${shown === "narrow" ? "p-2 space-y-2" : "p-4 space-y-3"}`}>
          {/* No title row to hold it: the control sits in the header card's corner. */}
          <button type="button" onClick={() => setChartsExpanded(!chartsExpanded)}
            aria-pressed={chartsExpanded}
            title={chartsExpanded ? "Collapse the charts to a column" : "Expand the charts"}
            aria-label={chartsExpanded ? "Collapse the charts to a column" : "Expand the charts"}
            className={`absolute z-10 ${shown === "narrow" ? "top-3.5 right-3.5" : "top-6 right-6"} p-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800`}>
            {chartsExpanded ? <LuMinimize2 className="w-3.5 h-3.5" aria-hidden /> : <LuMaximize2 className="w-3.5 h-3.5" aria-hidden />}
          </button>
          <TaxonHeader compact={shown === "narrow"} />
          <FilterCharts compact={shown === "narrow"} />
        </div>
      ),
    },
    {
      id: "species",
      label: "Species",
      narrowWidth: LIST,
      render: (shown) => <SpeciesPaneBody shown={shown} />,
    },
    {
      id: "one",
      label: "Species detail",
      narrowWidth: LIST,
      header: <OneSpeciesHeader />,
      render: () => <OneSpeciesBody />,
    },
    {
      id: "triage",
      label: triageTitle,
      narrowWidth: TRIAGE,
      render: (shown) => <TriagePaneBody shown={shown} />,
    },
  ];
  return <PanesShell bar={<PanesBar />} sizes={paneSizes(selectedSpeciesKey != null, chartsExpanded, hasTriage ? triagePane : "absent")} slots={slots} />;
}
