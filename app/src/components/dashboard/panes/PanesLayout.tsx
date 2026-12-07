"use client";

import { LuChartBar, LuList, LuPanelLeftClose, LuPanelLeftOpen } from "react-icons/lu";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { TaxonHeader } from "@/components/dashboard/TaxonHeader";
import { FilterCharts } from "@/components/dashboard/FilterCharts";
import { paneSizes } from "@/lib/dashboard/panes";
import { PanesShell, type PaneSlot } from "@/components/dashboard/panes/PanesShell";
import { PanesBar } from "@/components/dashboard/panes/PanesBar";
import { SpeciesPaneBody, SpeciesPaneHeader } from "@/components/dashboard/panes/SpeciesPane";
import { OneSpeciesBody, OneSpeciesHeader } from "@/components/dashboard/panes/OneSpeciesPane";

/** The charts as one narrow column: a readable card at the least, a little more on a wide screen. */
const CHARTS_COLUMN = "clamp(18.75rem, 19vw, 23rem)";

/**
 * The dashboard as panes, broad to specific: the charts that filter, the
 * species they leave as a list in a column, and one species while one is
 * open, at the list's right. Beside an open species the charts are one
 * narrow column, which folds to a rail (always the rail in a window without
 * the room); a species given the full width has the list as a rail too. What each pane holds is the classic page's own components in
 * their compact forms.
 */
export function PanesLayout() {
  const {
    chartsFoldable, chartsFolded, filtersBeyondTaxon, isNewAssessments, selectedSpeciesKey, setChartsFolded,
    setSelectedSpeciesKey, setSpeciesWide, speciesWide, totalFiltered,
  } = useDashboard();
  const RAIL = "flex-1 flex flex-col items-center gap-2 py-3 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100";
  const RAIL_NAME = "text-xs font-semibold tracking-wide [writing-mode:vertical-rl] rotate-180";
  const speciesOpen = selectedSpeciesKey != null;
  // Where the column can show, the rail brings it back beside the species;
  // where it cannot, the charts come back by closing the species.
  const railLabel = chartsFoldable ? "Show the charts" : "Close the species and show the charts";
  const slots: PaneSlot[] = [
    {
      id: "charts",
      label: "Charts",
      narrow: CHARTS_COLUMN,
      // The rail: the pane's name up its side, the whole of it a button. A
      // dot says filters are in force (they are named in the bar above).
      rail: (
        <button type="button" data-charts-rail
          // From a species at full width it brings the list back with it.
          onClick={() => { if (chartsFoldable) { setChartsFolded(false); setSpeciesWide(false); } else setSelectedSpeciesKey(null); }}
          title={railLabel} aria-label={railLabel}
          className={RAIL}>
          <LuPanelLeftOpen className="w-4 h-4 shrink-0" aria-hidden />
          <span className="relative">
            <LuChartBar className="w-4 h-4" aria-hidden />
            {filtersBeyondTaxon && <span aria-hidden className="absolute -top-1 -right-1 w-1.5 h-1.5 rounded-full bg-blue-500" />}
          </span>
          <span className={RAIL_NAME}>Charts{filtersBeyondTaxon ? " (filtered)" : ""}</span>
        </button>
      ),
      render: (size) => (
        <div className="@container relative p-2 space-y-2">
          {/* The column's way to the rail, in the header card's corner. */}
          {size === "narrow" && (
            <button type="button" data-charts-fold onClick={() => setChartsFolded(true)}
              title="Fold the charts to a rail" aria-label="Fold the charts to a rail"
              className="absolute z-10 top-3.5 right-3.5 p-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800">
              <LuPanelLeftClose className="w-3.5 h-3.5" aria-hidden />
            </button>
          )}
          <TaxonHeader compact row={size === "open"} />
          <FilterCharts compact rows={size === "open"} />
        </div>
      ),
    },
    {
      id: "species",
      label: "Species",
      // A column the list reads well in: two fifths of the window, within
      // room for a name beside its narrow columns and no more than leaves
      // that name column mostly empty; at its least beside an open species,
      // which needs the width more. Species awaiting assessment have two
      // more columns (the literature counts), and the room for them.
      width: speciesOpen ? (isNewAssessments ? "32rem" : "28rem")
        : isNewAssessments ? "clamp(32rem, 40vw, 36rem)" : "clamp(28rem, 40vw, 32rem)",
      // The rail of a species at full width: the list's name and how many
      // it holds, the whole of it a button that brings the list back.
      rail: (
        <button type="button" data-species-rail onClick={() => setSpeciesWide(false)}
          title="Show the species list" aria-label="Show the species list" className={RAIL}>
          <LuPanelLeftOpen className="w-4 h-4 shrink-0" aria-hidden />
          <LuList className="w-4 h-4" aria-hidden />
          <span className={RAIL_NAME}>Species · {totalFiltered.toLocaleString()}</span>
        </button>
      ),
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
  return <PanesShell bar={<PanesBar />} sizes={paneSizes(speciesOpen, chartsFolded, speciesWide)} slots={slots} />;
}
