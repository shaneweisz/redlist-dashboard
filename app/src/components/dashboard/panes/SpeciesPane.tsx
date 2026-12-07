"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { pageOfIndex, speciesStep } from "@/lib/dashboard/species-step";
import { DebouncedSearchInput } from "@/components/redlist/DebouncedSearchInput";
import { Spinner } from "@/components/dashboard/parts";
import { CHART_SEGMENTED_CLASS, chartSegmentClass } from "@/components/redlist/chart-controls";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { SpeciesTable } from "@/components/dashboard/SpeciesTable";
import { TriagePanel } from "@/components/dashboard/Triage";

/** Whether this view has a triage to switch to: not for a single searched species. */
function useHasTriage(): boolean {
  const { isNewAssessments, isSingleSpecies, showPriority, singleSpecies } = useDashboard();
  return isNewAssessments ? !(isSingleSpecies && singleSpecies) : showPriority;
}

/** The species pane's Table | Scatter switch, in its header row: there while
 *  no species is open. The scatter is the triage's, two views of one list. */
function SpeciesViewSwitch() {
  const { selectedSpeciesKey, setSpeciesView, speciesView } = useDashboard();
  const hasTriage = useHasTriage();
  if (selectedSpeciesKey != null || !hasTriage) return null;
  return (
    <div role="radiogroup" aria-label="Show the species as" className={CHART_SEGMENTED_CLASS}>
      {(["table", "triage"] as const).map((view) => (
        <button key={view} type="button" role="radio" aria-checked={speciesView === view}
          onClick={() => setSpeciesView(view)} className={chartSegmentClass(speciesView === view)}>
          {view === "table" ? "Table" : "Scatter"}
        </button>
      ))}
    </div>
  );
}

const BUTTON = "px-2 py-1 text-xs font-medium rounded-md border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 disabled:hover:bg-transparent";

/** Previous and next through the current sorted list, turning the table's
 *  page with it so closing the species returns to the page it is on. */
function useSpeciesStepping() {
  const { PAGE_SIZE, selectedSpeciesKey, setCurrentPage, setSelectedSpeciesKey, sortedSpecies } = useDashboard();
  const step = speciesStep(sortedSpecies, selectedSpeciesKey);
  const open = useCallback((key: string | null) => {
    if (!key) return;
    const index = sortedSpecies.findIndex((s) => s.species_key === key);
    setCurrentPage(pageOfIndex(index, PAGE_SIZE));
    setSelectedSpeciesKey(key);
  }, [sortedSpecies, PAGE_SIZE, setCurrentPage, setSelectedSpeciesKey]);
  return { ...step, total: sortedSpecies.length, goPrevious: () => open(step.previous), goNext: () => open(step.next) };
}

/** While a species is open: where it is in the list, a way to its
 *  neighbours, and Close. ↑ and ↓ step too, unless the keys belong to a
 *  field or the map. */
function SpeciesStepper() {
  const { setSelectedSpeciesKey } = useDashboard();
  const { index, total, previous, next, goPrevious, goNext } = useSpeciesStepping();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const target = e.target instanceof HTMLElement ? e.target : null;
      if (target?.closest("input, textarea, select, [contenteditable], [role=listbox], [role=menu], .maplibregl-map")) return;
      const key = e.key === "ArrowUp" ? previous : next;
      if (!key) return;
      e.preventDefault();
      if (e.key === "ArrowUp") goPrevious(); else goNext();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  return (
    <div data-species-stepper className="flex items-center gap-1.5 shrink-0">
      {index >= 0 && <span className="mr-1 text-xs tabular-nums text-zinc-500 dark:text-zinc-400 whitespace-nowrap">{(index + 1).toLocaleString()} of {total.toLocaleString()}</span>}
      <button type="button" onClick={goPrevious} disabled={!previous} title="Previous species in the list (↑)" className={BUTTON}>Previous</button>
      <button type="button" onClick={goNext} disabled={!next} title="Next species in the list (↓)" className={BUTTON}>Next</button>
      <button type="button" onClick={() => setSelectedSpeciesKey(null)} title="Close this species and show the list" className={BUTTON}>Close <span aria-hidden>×</span></button>
    </div>
  );
}

/** The species pane's header row: its name, how many species the filters
 *  leave and the name filter; while a species is open, the way through and
 *  out of it. */
export function SpeciesPaneHeader() {
  const {
    handleSearch, searchFilter, selectedSpeciesKey, singleSpeciesPreview, speciesLoading, totalFiltered,
  } = useDashboard();
  return (
    <div className="shrink-0 flex items-center gap-2 min-h-11 px-3 py-1.5 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800">
      <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Species</h2>
      <span data-species-count className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400 whitespace-nowrap flex items-center">
        {speciesLoading && totalFiltered === 0 && !singleSpeciesPreview ? <Spinner className="h-3.5 w-3.5" /> : totalFiltered.toLocaleString()}
      </span>
      <SpeciesViewSwitch />
      <div className="relative min-w-0 flex-1 max-w-xs ml-auto">
        <DebouncedSearchInput
          onSearch={handleSearch}
          initialValue={searchFilter}
          placeholder="Filter by name..."
          className="w-full pl-7 pr-2 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 placeholder-zinc-500 dark:placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-400 dark:focus:ring-zinc-500 text-xs"
        />
        <svg className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-400 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>
      </div>
      {selectedSpeciesKey != null && <SpeciesStepper />}
    </div>
  );
}

/** The species: the table, or the triage. An open species takes the pane
 *  from either (its row, its detail below), and closing it gives the view
 *  back where it was scrolled to. */
export function SpeciesPaneBody() {
  const { selectedSpeciesKey, speciesView, triagePointerInRef } = useDashboard();
  const hasTriage = useHasTriage();
  const speciesOpen = selectedSpeciesKey != null;
  const anchor = useRef<HTMLDivElement>(null);
  const listScroll = useRef(0);
  // The table scrolls in itself, under its headings. Its position is kept as
  // it is scrolled, since by the time a species has opened the rows under
  // the scroller have already changed.
  useEffect(() => {
    const scroller = anchor.current?.querySelector<HTMLElement>("[data-species-scroll]");
    if (!scroller || speciesOpen) return;
    const onScroll = () => { listScroll.current = scroller.scrollTop; };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => scroller.removeEventListener("scroll", onScroll);
  }, [speciesOpen, speciesView]);
  useLayoutEffect(() => {
    const scroller = anchor.current?.querySelector<HTMLElement>("[data-species-scroll]");
    if (scroller) scroller.scrollTop = speciesOpen ? 0 : listScroll.current;
  }, [speciesOpen, selectedSpeciesKey]);
  if (!speciesOpen && speciesView === "triage" && hasTriage) {
    return (
      <div ref={anchor} className="h-full min-h-0 flex flex-col p-3"
        onMouseEnter={() => { triagePointerInRef.current = true; }}
        onMouseLeave={() => { triagePointerInRef.current = false; }}>
        <TriagePanel />
      </div>
    );
  }
  return <div ref={anchor} className="h-full bg-white dark:bg-zinc-900"><SpeciesTable condensed /></div>;
}
