"use client";

import { LuChartBar, LuChevronsLeft, LuChevronsRight, LuList, LuPanelLeftClose, LuPanelLeftOpen } from "react-icons/lu";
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
import { TooLargePrompt } from "@/components/dashboard/panes/TooLargePrompt";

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
 * the room), and the list folds to a rail of its own; a species given the
 * full width has both as rails. In a window too narrow for that there is one
 * pane at a time, the charts or the list by a switch at the window's
 * bottom edge.
 */
export function PanesLayout() {
  const {
    chartsFoldable, chartsFolded, chartsNarrow, isNewAssessments, listFolded, neTooLarge, selectedSpeciesKey, setChartsFolded,
    setChartsNarrow, setListFolded, setSelectedSpeciesKey, setSinglePane, singlePane, singleSpeciesPreview, speciesLoading, totalFiltered,
  } = useDashboard();
  const speciesOpen = selectedSpeciesKey != null;
  // Where the column can show, the rail brings it back beside the species;
  // where it cannot, the charts come back by closing the species.
  const railLabel = chartsFoldable ? "Show the charts" : "Close the species and show the charts";
  // The panes' sizes a step at a time, for the handles on their edges: the
  // same changes as the fold and widen buttons. With no species open the
  // charts are the width or a column; beside one, a column or a rail (where
  // the window has the room for the column). The list folds to a rail only
  // beside an open species.
  const sizes = paneSizes(speciesOpen, chartsFolded, listFolded, singlePane, chartsNarrow);
  const chartsFold = !speciesOpen ? (sizes.charts === "open" ? () => setChartsNarrow(true) : undefined)
    : sizes.charts === "narrow" ? () => setChartsFolded(true) : undefined;
  const chartsWiden = !speciesOpen ? (sizes.charts === "narrow" ? () => setChartsNarrow(false) : undefined)
    : sizes.charts === "rail" && chartsFoldable ? () => setChartsFolded(false) : undefined;
  const listFold = speciesOpen && sizes.species === "open" ? () => setListFolded(true) : undefined;
  const listWiden = speciesOpen && sizes.species === "rail" ? () => setListFolded(false) : undefined;
  const CORNER = "p-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800";
  const slots: PaneSlot[] = [
    {
      id: "charts",
      label: "Charts",
      fold: chartsFold,
      widen: chartsWiden,
      narrow: CHARTS_COLUMN,
      rail: (
        <Rail data-charts-rail label={railLabel}
          onClick={() => { if (chartsFoldable) setChartsFolded(false); else setSelectedSpeciesKey(null); }}>
          <ChartsRailTaxon />
        </Rail>
      ),
      render: (size) => (
        <div className="@container relative p-2 space-y-2">
          {/* With no species open the charts' own choice, in the header
              card's corner: one column, the list having the rest, or back
              to the width. */}
          {!speciesOpen && (
            <button type="button" data-charts-narrow={size === "narrow" ? "widen" : "narrow"}
              onClick={() => setChartsNarrow(size !== "narrow")}
              title={size === "narrow" ? "Widen the charts" : "Narrow the charts to one column"}
              aria-label={size === "narrow" ? "Widen the charts" : "Narrow the charts to one column"}
              className={`absolute z-10 top-3.5 right-3.5 ${CORNER}`}>
              {size === "narrow" ? <LuChevronsRight className="w-3.5 h-3.5" aria-hidden /> : <LuChevronsLeft className="w-3.5 h-3.5" aria-hidden />}
            </button>
          )}
          {/* Beside an open species the column's way to the rail, in the
              same corner. */}
          {size === "narrow" && speciesOpen && (
            <button type="button" data-charts-fold onClick={() => setChartsFolded(true)}
              title="Fold the charts to a rail" aria-label="Fold the charts to a rail" className={`absolute z-10 top-3.5 right-3.5 ${CORNER}`}>
              <LuPanelLeftClose className="w-3.5 h-3.5" aria-hidden />
            </button>
          )}
          <TaxonHeader row={size === "open"} />
          <FilterCharts rows={size === "open"} />
        </div>
      ),
    },
    {
      id: "species",
      label: "Species",
      fold: listFold,
      widen: listWiden,
      // A column the list reads well in: two fifths of the window, within
      // room for a name beside its narrow columns and no more than leaves
      // that name column mostly empty; at its least beside an open species,
      // which needs the width more. Species awaiting assessment have two
      // more columns (the literature counts), and the room for them. With
      // the charts narrowed and no species open, the rest.
      width: speciesOpen ? (isNewAssessments ? "32rem" : "28rem")
        : chartsNarrow ? undefined
        : isNewAssessments ? "clamp(32rem, 40vw, 36rem)" : "clamp(28rem, 40vw, 32rem)",
      // The list's rail: how many species it holds and the filters that
      // leave them.
      rail: (
        <Rail data-species-rail label="Show the species list" onClick={() => setListFolded(false)}>
          <LuList className="w-4 h-4 shrink-0" aria-hidden />
          <span className={`${RAIL_NAME} text-zinc-800 dark:text-zinc-200`}>{totalFiltered.toLocaleString()} species</span>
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
  // A group with too many not-evaluated species to list has no charts or
  // list to put in panes: its header (the way back to the assessed view)
  // and the prompt to pick a part of it.
  if (neTooLarge && !singleSpeciesPreview) {
    return (
      <div data-panes-layout className="fixed inset-0 z-30 flex flex-col bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
        <PanesBar />
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="@container mx-auto max-w-4xl p-2 space-y-2">
            <TaxonHeader row />
            <TooLargePrompt />
          </div>
        </div>
      </div>
    );
  }
  // One pane at a time: which of the two, by a switch pinned at the window's
  // bottom edge, in reach of a thumb. The list's tab says what it is, with
  // how many species the filters leave beside its name. The open species has
  // the window to itself, and its Close comes back here.
  const foot = singlePane && !speciesOpen ? (
    <div role="tablist" aria-label="Show" data-pane-switch
      className="shrink-0 flex gap-1 px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] bg-white dark:bg-zinc-900 border-t border-zinc-200 dark:border-zinc-800">
      {([["charts", "Charts", LuChartBar], ["species", "Species list", LuList]] as const).map(([id, label, Icon]) => {
        const selected = singlePane === id;
        return (
          <button key={id} type="button" role="tab" aria-selected={selected} onClick={() => setSinglePane(id)}
            className={`flex-1 min-w-0 flex items-center justify-center gap-1.5 px-3 py-2 rounded-md text-sm font-medium ${selected
              ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
              : "text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"}`}>
            <Icon className="w-4 h-4 shrink-0" aria-hidden />
            {label}
            {id === "species" && !(speciesLoading && totalFiltered === 0) && (
              <span data-pane-switch-count className={`px-1.5 py-px rounded-full text-xs tabular-nums ${selected
                ? "bg-white/20 dark:bg-zinc-900/15"
                : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300"}`}>
                {totalFiltered.toLocaleString()}
              </span>
            )}
          </button>
        );
      })}
    </div>
  ) : null;
  return <PanesShell bar={<PanesBar />} foot={foot} single={!!singlePane} sizes={sizes} slots={slots} />;
}
