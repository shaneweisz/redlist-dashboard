"use client";

import { useDashboard } from "@/components/dashboard/DashboardContext";
import { TaxonHeader } from "@/components/dashboard/TaxonHeader";
import { FilterCharts } from "@/components/dashboard/FilterCharts";
import { PanesShell, type PaneSlot } from "@/components/dashboard/panes/PanesShell";
import { PanesBar } from "@/components/dashboard/panes/PanesBar";
import { SpeciesPaneBody, SpeciesPaneControls } from "@/components/dashboard/panes/SpeciesPane";
import { OneSpeciesBody, OneSpeciesHeader } from "@/components/dashboard/panes/OneSpeciesPane";

/** A narrow pane's column: a readable list at the least, a little more on a wide screen. */
const NARROW = "clamp(18.75rem, 19vw, 23rem)";

/**
 * The dashboard as three panes, broad to specific: the charts that filter,
 * the species they leave, and one species while one is open. What each pane
 * holds is the classic page's own components, asked for their narrow form
 * where the pane is narrow.
 */
export function PanesLayout() {
  const { panes, sendPanes, selectedSpeciesKey, speciesLoading, totalFiltered } = useDashboard();
  const slots: PaneSlot[] = [
    {
      id: "charts",
      label: "Charts",
      meta: "Click a bar to filter",
      narrowWidth: NARROW,
      render: (shown) => (
        <div className={shown === "narrow" ? "p-2 space-y-2" : "p-4 space-y-3"}>
          <TaxonHeader compact={shown === "narrow"} />
          <FilterCharts compact={shown === "narrow"} />
        </div>
      ),
    },
    {
      id: "species",
      label: "Species",
      meta: speciesLoading && totalFiltered === 0 ? null : totalFiltered.toLocaleString(),
      narrowWidth: NARROW,
      controls: (shown) => <SpeciesPaneControls shown={shown} />,
      render: (shown) => <SpeciesPaneBody shown={shown} />,
    },
    {
      id: "one",
      label: "Species detail",
      narrowWidth: NARROW,
      header: <OneSpeciesHeader />,
      render: () => <OneSpeciesBody />,
    },
  ];
  // The one-species pane exists exactly while a species is open; the reducer
  // follows a moment later (its effect), so the open species decides here.
  const state = selectedSpeciesKey != null && panes.large !== "one" ? { large: "one" as const, peek: null }
    : selectedSpeciesKey == null && panes.large === "one" ? { large: "species" as const, peek: null }
    : panes;
  return <PanesShell bar={<PanesBar />} state={state} slots={slots} onEvent={sendPanes} />;
}
