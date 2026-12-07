"use client";

import { LuChartBar, LuList, LuPanelLeftClose, LuPanelLeftOpen } from "react-icons/lu";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { TaxonHeader } from "@/components/dashboard/TaxonHeader";
import { FilterCharts } from "@/components/dashboard/FilterCharts";
import { paneSizes } from "@/lib/dashboard/panes";
import { parseDynamicNodeId } from "@/lib/dynamic-taxon";
import { findNode } from "@/lib/taxonomy-utils";
import TaxaIcon from "@/components/TaxaIcon";
import { PanesShell, type PaneSlot } from "@/components/dashboard/panes/PanesShell";
import { PanesBar } from "@/components/dashboard/panes/PanesBar";
import { RailFilterPills, SpeciesPaneBody, SpeciesPaneHeader } from "@/components/dashboard/panes/SpeciesPane";
import { OneSpeciesBody, OneSpeciesHeader } from "@/components/dashboard/panes/OneSpeciesPane";

/** The charts as one narrow column: a readable card at the least, a little more on a wide screen. */
const CHARTS_COLUMN = "clamp(18.75rem, 19vw, 23rem)";

/** A pane folded to a rail: what it holds up its side, the whole of it one
 *  button that opens the pane again. */
function Rail({ label, onClick, children, ...data }: { label: string; onClick: () => void; children: React.ReactNode; "data-charts-rail"?: boolean; "data-species-rail"?: boolean }) {
  return (
    <div className="group relative flex-1 min-h-0 flex flex-col">
      <button type="button" {...data} onClick={onClick} title={label} aria-label={label}
        className="absolute inset-0 z-10 hover:bg-zinc-500/10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-zinc-400" />
      <div className="flex-1 min-h-0 flex flex-col items-center gap-2 py-3 overflow-hidden text-zinc-500 dark:text-zinc-400 group-hover:text-zinc-900 dark:group-hover:text-zinc-100">
        <LuPanelLeftOpen className="w-4 h-4 shrink-0" aria-hidden />
        {children}
      </div>
    </div>
  );
}
const RAIL_NAME = "shrink-0 max-h-56 overflow-hidden text-xs font-semibold tracking-wide whitespace-nowrap [writing-mode:vertical-rl] rotate-180";

/** The charts' rail: the taxon they describe, by its photo (or icon) and name. */
function ChartsRailTaxon() {
  const { resolveTaxonPhoto, selectedRow } = useDashboard();
  if (!selectedRow) return <><LuChartBar className="w-4 h-4 shrink-0" aria-hidden /><span className={RAIL_NAME}>Charts</span></>;
  const photo = resolveTaxonPhoto();
  const rootId = parseDynamicNodeId(selectedRow.id)?.rootId ?? selectedRow.id;
  return (
    <>
      {photo
        ? <img src={photo.url} alt="" className="w-7 h-7 shrink-0 rounded object-cover" />
        : <span className="w-7 h-7 shrink-0 rounded bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center"><TaxaIcon taxonId={selectedRow.id} size={16} style={{ color: findNode(rootId)?.color }} /></span>}
      <span className={`${RAIL_NAME} text-zinc-800 dark:text-zinc-200`}>{selectedRow.name}</span>
      <LuChartBar className="w-3.5 h-3.5 shrink-0" aria-hidden />
    </>
  );
}

/**
 * The dashboard as panes, broad to specific: the charts that filter, the
 * species they leave as a list in a column, and one species while one is
 * open, at the list's right. Beside an open species the charts are one
 * narrow column, which folds to a rail (always the rail in a window without
 * the room); a species given the full width has the list as a rail too.
 * What each pane holds is the classic page's own components in their compact
 * forms.
 */
export function PanesLayout() {
  const {
    chartsFoldable, chartsFolded, isNewAssessments, selectedSpeciesKey, setChartsFolded,
    setSelectedSpeciesKey, setSpeciesWide, speciesWide, totalFiltered,
  } = useDashboard();
  const speciesOpen = selectedSpeciesKey != null;
  // Where the column can show, the rail brings it back beside the species;
  // where it cannot, the charts come back by closing the species.
  const railLabel = chartsFoldable ? "Show the charts" : "Close the species and show the charts";
  const slots: PaneSlot[] = [
    {
      id: "charts",
      label: "Charts",
      narrow: CHARTS_COLUMN,
      rail: (
        // From a species at full width it brings the list back with it.
        <Rail data-charts-rail label={railLabel}
          onClick={() => { if (chartsFoldable) { setChartsFolded(false); setSpeciesWide(false); } else setSelectedSpeciesKey(null); }}>
          <ChartsRailTaxon />
        </Rail>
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
      // The rail of a species at full width: how many species the list
      // holds and the filters that leave them.
      rail: (
        <Rail data-species-rail label="Show the species list" onClick={() => setSpeciesWide(false)}>
          <LuList className="w-4 h-4 shrink-0" aria-hidden />
          <span className={RAIL_NAME}>Species · {totalFiltered.toLocaleString()}</span>
          <RailFilterPills />
        </Rail>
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
