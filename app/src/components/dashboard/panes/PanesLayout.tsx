"use client";

import { LuChartBar, LuPanelLeftOpen } from "react-icons/lu";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { TaxonHeader } from "@/components/dashboard/TaxonHeader";
import { FilterCharts } from "@/components/dashboard/FilterCharts";
import { paneSizes } from "@/lib/dashboard/panes";
import { PanesShell, type PaneSlot } from "@/components/dashboard/panes/PanesShell";
import { PanesBar } from "@/components/dashboard/panes/PanesBar";
import { SpeciesPaneBody, SpeciesPaneHeader } from "@/components/dashboard/panes/SpeciesPane";
import { OneSpeciesBody, OneSpeciesHeader } from "@/components/dashboard/panes/OneSpeciesPane";

/**
 * The dashboard as panes, broad to specific: the charts that filter, the
 * species they leave as a list in a column, and one species while one is
 * open, at the list's right. The charts fold to a rail while a species is
 * open. What each pane holds is the classic page's own components in their
 * compact forms.
 */
export function PanesLayout() {
  const { filtersBeyondTaxon, isNewAssessments, selectedSpeciesKey, setSelectedSpeciesKey } = useDashboard();
  const slots: PaneSlot[] = [
    {
      id: "charts",
      label: "Charts",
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
      render: () => (
        <div className="@container p-2 space-y-2">
          <TaxonHeader compact row />
          <FilterCharts compact />
        </div>
      ),
    },
    {
      id: "species",
      label: "Species",
      // A column the list reads well in: two fifths of the window, within
      // room for a name beside its narrow columns and no more than leaves
      // that name column mostly empty. Species awaiting assessment have two
      // more columns (the literature counts), and the room for them.
      width: isNewAssessments ? "clamp(32rem, 40vw, 36rem)" : "clamp(28rem, 40vw, 32rem)",
      header: <SpeciesPaneHeader />,
      render: () => <SpeciesPaneBody />,
    },
    {
      id: "one",
      label: "Species detail",
      header: <OneSpeciesHeader />,
      render: () => <OneSpeciesBody />,
    },
  ];
  return <PanesShell bar={<PanesBar />} sizes={paneSizes(selectedSpeciesKey != null)} slots={slots} />;
}
