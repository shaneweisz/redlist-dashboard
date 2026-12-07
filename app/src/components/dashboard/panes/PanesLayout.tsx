"use client";

import { useDashboard } from "@/components/dashboard/DashboardContext";
import { TaxonHeader } from "@/components/dashboard/TaxonHeader";
import { FilterCharts } from "@/components/dashboard/FilterCharts";
import { paneSizes } from "@/lib/dashboard/panes";
import { PanesShell, type PaneSlot } from "@/components/dashboard/panes/PanesShell";
import { PanesBar } from "@/components/dashboard/panes/PanesBar";
import { SpeciesPaneBody, SpeciesPaneControls } from "@/components/dashboard/panes/SpeciesPane";
import { OneSpeciesBody, OneSpeciesHeader } from "@/components/dashboard/panes/OneSpeciesPane";

/** A narrow pane's column: a readable list at the least, a little more on a wide screen. */
const NARROW = "clamp(18.75rem, 19vw, 23rem)";

/**
 * The dashboard as three panes, broad to specific: the charts that filter
 * (always a column at the left), the species they leave, and one species
 * while one is open. What each pane
 * holds is the classic page's own components, asked for their narrow form
 * where the pane is narrow.
 */
export function PanesLayout() {
  const { selectedSpeciesKey, setSelectedSpeciesKey, speciesLoading, totalFiltered } = useDashboard();
  const slots: PaneSlot[] = [
    {
      id: "charts",
      label: "Charts",
      meta: "Click a bar to filter",
      narrowWidth: NARROW,
      render: () => (
        <div className="p-2 space-y-2">
          <TaxonHeader compact />
          <FilterCharts compact />
        </div>
      ),
    },
    {
      id: "species",
      label: "Species",
      meta: speciesLoading && totalFiltered === 0 ? null : totalFiltered.toLocaleString(),
      narrowWidth: NARROW,
      // The list gets the room back by closing the species that has it.
      onExpand: () => setSelectedSpeciesKey(null),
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
  return <PanesShell bar={<PanesBar />} sizes={paneSizes(selectedSpeciesKey != null)} slots={slots} />;
}
