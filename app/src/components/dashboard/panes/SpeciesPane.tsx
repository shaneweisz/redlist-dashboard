"use client";

import { leftOutRecords } from "@/lib/place-summary";
import { useEffect, useRef } from "react";
import { LuChartScatter, LuListTree, LuMinus, LuPanelLeftClose, LuPlus, LuTable } from "react-icons/lu";
import { ActiveFilterChips } from "@/components/dashboard/ActiveFilterChips";
import { useHeaderShowsFilters } from "@/components/dashboard/header-state";
import { Spinner } from "@/components/dashboard/parts";
import { CHART_SEGMENTED_CLASS, chartControlClass, chartSegmentClass } from "@/components/redlist/chart-controls";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { ListOptionsMenu } from "@/components/dashboard/panes/ListOptions";
import { SpeciesTable } from "@/components/dashboard/SpeciesTable";
import { SpeciesTree } from "@/components/dashboard/SpeciesTree";
import { TriagePanel } from "@/components/dashboard/Triage";

/** Whether this view has a triage to switch to. */
function useHasTriage(): boolean {
  const { isNewAssessments, showPriority } = useDashboard();
  return isNewAssessments || showPriority;
}

const VIEWS = [
  { view: "table", label: "Table", Icon: LuTable },
  { view: "tree", label: "Tree", Icon: LuListTree },
  { view: "triage", label: "Scatter", Icon: LuChartScatter },
] as const;

/** The species pane's Table | Tree | Scatter switch, in its header row:
 *  three views of one list (the scatter is the triage's, where there is
 *  one). Each option has its icon before its word, so the switch reads as
 *  views at a glance. */
function SpeciesViewSwitch() {
  const { setSpeciesView, speciesView } = useDashboard();
  const hasTriage = useHasTriage();
  return (
    <div role="radiogroup" aria-label="Show the species as" className={CHART_SEGMENTED_CLASS}>
      {VIEWS.filter((v) => v.view !== "triage" || hasTriage).map(({ view, label, Icon }) => (
        <button key={view} type="button" role="radio" aria-checked={speciesView === view}
          onClick={() => setSpeciesView(view)} className={`${chartSegmentClass(speciesView === view)} inline-flex items-center gap-1`}>
          <Icon aria-hidden className="size-3 shrink-0" />{label}
        </button>
      ))}
    </div>
  );
}

/** Widens the list to half the window for its literature columns, and back.
 *  Only where they fit (canWidenList). */
function LiteratureColumnsButton() {
  const { listWide, setListWide } = useDashboard();
  const Icon = listWide ? LuMinus : LuPlus;
  return (
    <button type="button" data-literature-columns aria-pressed={listWide} onClick={() => setListWide(!listWide)}
      title={listWide ? "Hide the OpenAlex and BHL columns" : "Widen the list to show the OpenAlex and BHL columns"}
      className={`${chartControlClass(listWide, "bg-zinc-800 text-white border-zinc-800 dark:bg-zinc-200 dark:text-zinc-900 dark:border-zinc-200")} inline-flex items-center gap-1`}>
      <Icon aria-hidden className="size-3 shrink-0" />Literature
    </button>
  );
}

/** The filters in force, as removable pills on a line of
 *  their own that wraps (every one shows), with Clear all (which keeps the
 *  taxon) after them. The name filter has a pill here too: its field is the
 *  table's, and the scatter has none. Nothing when no filter is in force. */
export function PaneFilterChips() {
  const { assessmentScope, clearFiltersKeepingTaxon, filtersBeyondTaxon, handleSearch, isNewAssessments, searchFilter, singlePane } = useDashboard();
  // Beside a header that shows them (and its Clear all), not twice.
  const inHeader = useHeaderShowsFilters();
  // A region scope is a chip too, though not a filter Clear all removes.
  const narrowed = !!assessmentScope;
  // The Awaiting view has a pill too, except where the switch under the list says it (ChartsBar).
  const viewPill = isNewAssessments && !singlePane;
  if (inHeader || (!filtersBeyondTaxon && !searchFilter && !viewPill && !narrowed)) return null;
  return (
    <div role="group" aria-label="Active filters" data-filter-strip
      className="basis-full min-w-0 flex flex-wrap items-center gap-1 [&_button]:whitespace-nowrap [&_button]:px-2 [&_button]:py-0.5 [&_button]:text-[11px] [&_button_span]:text-[11px]">
      <ActiveFilterChips omitTaxon omitView={!viewPill} />
      {!!searchFilter && (
        <button type="button" onClick={() => handleSearch("")} title="Remove the name filter"
          className="font-medium rounded-full bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 flex items-center gap-1 hover:opacity-80">
          Name: {searchFilter} <span>×</span>
        </button>
      )}
      {(filtersBeyondTaxon || !!searchFilter) && (
        <button type="button" onClick={clearFiltersKeepingTaxon} title="Remove every filter; the taxon stays"
          className="font-medium rounded-full text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800">
          Clear all
        </button>
      )}
    </div>
  );
}

/** The same filters up the species pane's rail: pills to read, not to press
 *  (the rail around them is one button, which brings the list back). */
export function RailFilterPills() {
  const { searchFilter } = useDashboard();
  return (
    <div inert aria-hidden data-rail-filters
      className="min-h-0 flex flex-col items-center gap-1 overflow-hidden [&_button]:shrink-0 [&_button]:[writing-mode:vertical-rl] [&_button]:rotate-180 [&_button]:max-h-36 [&_button]:overflow-hidden [&_button]:whitespace-nowrap [&_button]:px-0.5 [&_button]:py-1.5 [&_button]:text-[11px] [&_button_span]:hidden">
      <ActiveFilterChips omitTaxon />
      {!!searchFilter && (
        <button type="button" className="font-medium rounded-full bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">Name: {searchFilter}</button>
      )}
    </div>
  );
}

/** The species pane's header: how many species the filters leave; at its
 *  right the literature columns' button, the Table | Tree | Scatter switch and, beside an open species, the button
 *  that folds the list to a rail; under them, those filters. (The name filter is in the
 *  table, beside its Name heading.) */
export function SpeciesPaneHeader() {
  const { canWidenList, error, selectedSpeciesKey, setListFolded, singlePane, speciesLoading, speciesView, answerPending, totalFiltered, placeState } = useDashboard();
  // GBIF's limit on a place's species was reached: the count is of those it listed (place.md, R7).
  const leftOut = placeState.answer?.minRecords ?? null;
  // A page or the crediting failed: the list is short of what GBIF has, and the next ask may not be.
  const incomplete = !!placeState.answer?.truncated && leftOut == null;
  return (
    <div className="shrink-0 flex flex-wrap items-center gap-x-2 gap-y-1.5 min-h-11 px-3 py-1.5 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800">
      <h2 data-species-count className="flex items-baseline gap-1.5 whitespace-nowrap text-zinc-900 dark:text-zinc-100">
        {(speciesLoading && totalFiltered === 0) || answerPending
          ? <><Spinner className="h-3.5 w-3.5 self-center" /><span className="text-sm font-semibold">Species</span></>
          // Not loaded is not none: the notice under this says what happened.
          : error && totalFiltered === 0
          ? <span className="text-sm font-semibold">Species</span>
          : <><span className="text-base font-bold tabular-nums">{totalFiltered.toLocaleString()}</span><span className="text-sm font-semibold">species</span></>}
      </h2>
      {placeState.loading && (
        <span data-place-reading className="text-xs text-zinc-500 dark:text-zinc-400">
          Reading GBIF&rsquo;s records of this place. This can take a few seconds.
        </span>
      )}
      {incomplete && !answerPending && (
        <span data-place-incomplete className="text-xs text-amber-600 dark:text-amber-400">
          Part of this place&rsquo;s answer did not load, so some species are not listed.{" "}
          <button type="button" onClick={placeState.retry} className="underline">Try again</button>
        </span>
      )}
      {leftOut != null && !answerPending && (
        <span data-place-cap className="text-xs text-zinc-500 dark:text-zinc-400" title="GBIF lists at most the 10,000 most recorded species of a place. A smaller place lists them all.">
          Some species with {leftOutRecords(leftOut)} here are not listed
        </span>
      )}
      {/* The pane's controls, at its right: which view, and the fold. */}
      <div className="ml-auto flex items-center gap-2">
        {canWidenList && <LiteratureColumnsButton />}
        <SpeciesViewSwitch />
        {singlePane && speciesView === "table" && <ListOptionsMenu />}
        {selectedSpeciesKey != null && (
          <button type="button" data-species-fold onClick={() => setListFolded(true)}
            title="Fold the species list to a rail" aria-label="Fold the species list to a rail"
            className="p-1 rounded-md border border-zinc-200 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800">
            <LuPanelLeftClose className="w-3.5 h-3.5" aria-hidden />
          </button>
        )}
      </div>
      <PaneFilterChips />
    </div>
  );
}

/** The species: the table, the tree, or the triage. The open species (shown in the
 *  pane at the right) is brought into view in the table once, wherever it
 *  was opened from: a step, a dot on the scatter, a link. */
export function SpeciesPaneBody() {
  const { error, isNewAssessments, neTruncation, paginatedSpecies, selectedSpeciesKey, speciesView, triagePointerInRef } = useDashboard();
  const hasTriage = useHasTriage();
  // Above the list: it failed to load
  // (not "0 species"), or is the first part of a group too large to load whole.
  const notices = (error || neTruncation) ? (
    <div className="shrink-0 px-3 pt-2 space-y-2">
      {error && (
        <div role="alert" data-species-error className="rounded-lg bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 px-3 py-2 text-xs">
          <p className="font-medium">Failed to load {isNewAssessments ? "" : "Red List "}data</p>
          <p className="mt-0.5">{error}</p>
          <button type="button" onClick={() => window.location.reload()} className="mt-1 font-medium underline">Try again</button>
        </div>
      )}
      {neTruncation && (
        <div data-ne-truncation className="rounded-lg border border-amber-300 bg-amber-50 dark:border-amber-700/50 dark:bg-amber-900/20 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
          This group is very large: showing the first <strong>{neTruncation.shown.toLocaleString()}</strong>
          {neTruncation.neTotal > neTruncation.shown ? <> of {neTruncation.neTotal.toLocaleString()}</> : null} not-evaluated species. Open a sub-group (a class or an order, say) to browse the rest.
        </div>
      )}
    </div>
  ) : null;
  const triage = speciesView === "triage" && hasTriage;
  const anchor = useRef<HTMLDivElement>(null);
  const shown = useRef<string | null>(null);
  useEffect(() => {
    if (selectedSpeciesKey == null) { shown.current = null; return; }
    if (shown.current === selectedSpeciesKey) return;
    const row = anchor.current?.querySelector(`[data-species-row="${CSS.escape(selectedSpeciesKey)}"]`);
    if (!row) return; // not on the page shown (yet)
    shown.current = selectedSpeciesKey;
    row.scrollIntoView({ block: "nearest" });
  }, [selectedSpeciesKey, paginatedSpecies, triage]);
  if (triage) {
    return (
      <div ref={anchor} className="h-full min-h-0 flex flex-col"
        onMouseEnter={() => { triagePointerInRef.current = true; }}
        onMouseLeave={() => { triagePointerInRef.current = false; }}>
        {notices}
        <div className="flex-1 min-h-0 flex flex-col p-3"><TriagePanel /></div>
      </div>
    );
  }
  return (
    <div ref={anchor} className="h-full min-h-0 flex flex-col bg-white dark:bg-zinc-900">
      {notices}
      <div className="flex-1 min-h-0">{speciesView === "tree" ? <SpeciesTree /> : <SpeciesTable />}</div>
    </div>
  );
}
