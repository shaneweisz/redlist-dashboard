"use client";

import { useCallback, useEffect } from "react";
import { LuMaximize2, LuMinimize2 } from "react-icons/lu";
import { CATEGORY_COLORS } from "@/config/taxa";
import { pageOfIndex, speciesStep } from "@/lib/dashboard/species-step";
import { speciesRowFacts } from "@/lib/dashboard/values";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { SpeciesDetail } from "@/components/dashboard/SpeciesDetail";
import { Spinner } from "@/components/dashboard/parts";

const BUTTON = "px-2 py-1 text-xs font-medium rounded-md border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 disabled:hover:bg-transparent";

/** Previous and next through the current sorted list, turning the table's
 *  page with it so the open species stays in the list beside it. */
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

/** The one-species pane's header: who it is, a way to its neighbours in the
 *  list, the full width, and Close. ↑ and ↓ step too, unless the keys belong to a field or
 *  the map. */
export function OneSpeciesHeader() {
  const { closeDetail, paginatedSpecies, selectedSpeciesKey, setSelectedSpeciesKey, setSpeciesWide, sortedSpecies, speciesWide } = useDashboard();
  const { index, total, previous, next, goPrevious, goNext } = useSpeciesStepping();
  const s = paginatedSpecies.find((p) => p.species_key === selectedSpeciesKey) ?? sortedSpecies.find((p) => p.species_key === selectedSpeciesKey);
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
  // No species open (the last one was closed): the pane keeps its place,
  // and closing it, which gives the charts its room, is asked for here.
  if (selectedSpeciesKey == null) {
    return (
      <header className="shrink-0 flex items-center gap-2 min-h-11 px-3 py-1.5 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
        <h2 className="text-sm text-zinc-500 dark:text-zinc-400">No species open</h2>
        <button type="button" data-detail-close onClick={closeDetail} title="Close this panel: the charts take its room" className={`${BUTTON} ml-auto`}>Close panel <span aria-hidden>×</span></button>
      </header>
    );
  }
  return (
    <header className="shrink-0 flex items-center gap-2 min-h-11 px-3 py-1.5 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
      <div className="min-w-0 flex items-baseline gap-2">
        <h2 className="min-w-0 truncate text-sm font-semibold italic text-zinc-900 dark:text-zinc-100">{s?.scientific_name ?? "Species"}</h2>
        {s?.common_name && <span className="min-w-0 truncate text-xs text-zinc-500 dark:text-zinc-400">{s.common_name}</span>}
      </div>
      {s && s.category !== "NE" && (
        <span className="shrink-0 px-2 py-0.5 text-xs font-medium rounded"
          style={s.category === "EX" || s.category === "EW"
            ? { backgroundColor: CATEGORY_COLORS[s.category], color: "#fff" }
            : { backgroundColor: CATEGORY_COLORS[s.category] + "20", color: CATEGORY_COLORS[s.category] }}>
          {s.category}
        </span>
      )}
      <div className="ml-auto flex items-center gap-1.5 shrink-0">
        {index >= 0 && <span className="mr-1 text-xs tabular-nums text-zinc-500 dark:text-zinc-400">{(index + 1).toLocaleString()} of {total.toLocaleString()}</span>}
        <button type="button" onClick={goPrevious} disabled={!previous} title="Previous species in the list (↑)" className={BUTTON}>Previous</button>
        <button type="button" onClick={goNext} disabled={!next} title="Next species in the list (↓)" className={BUTTON}>Next</button>
        {/* The species at the window's full width, the charts and the list
            folded to rails: in place of a separate fullscreen page. */}
        <button type="button" data-species-wide onClick={() => setSpeciesWide(!speciesWide)} aria-pressed={speciesWide}
          title={speciesWide ? "Leave full width" : "Give this species the full width"}
          aria-label={speciesWide ? "Leave full width" : "Give this species the full width"}
          className={`${BUTTON} !px-1.5`}>
          {speciesWide ? <LuMinimize2 className="w-3.5 h-3.5" aria-hidden /> : <LuMaximize2 className="w-3.5 h-3.5" aria-hidden />}
        </button>
        <button type="button" onClick={() => setSelectedSpeciesKey(null)} title="Close this species" className={BUTTON}>Close <span aria-hidden>×</span></button>
      </div>
    </header>
  );
}

/** The open species' detail, filling the pane. */
export function OneSpeciesBody() {
  const { activeDetailTab, listFolded, paginatedSpecies, selectedSpeciesKey, sortedSpecies, speciesDetails, speciesLoading } = useDashboard();
  if (!selectedSpeciesKey) {
    return <div data-detail-empty className="h-full flex items-center justify-center px-6 text-center text-sm text-zinc-400 dark:text-zinc-500">Choose a species in the list to open it here.</div>;
  }
  const s = paginatedSpecies.find((p) => p.species_key === selectedSpeciesKey) ?? sortedSpecies.find((p) => p.species_key === selectedSpeciesKey);
  const found = !!s;
  // With the list folded away the GBIF tab is the map's fullscreen
  // arrangement (the map and the record list side by side, a divider
  // between them), which fills the pane's height instead of scrolling in it.
  const fill = listFolded && activeDetailTab === "gbif" && !!s && !!speciesRowFacts(s, speciesDetails[s.species_key]?.gbifUrl).gbifSpeciesKey;
  if (!found) {
    return (
      <div className="h-full flex items-center justify-center text-sm text-zinc-500 dark:text-zinc-400">
        {speciesLoading ? <Spinner /> : "This species is not in the current list. Clear a filter, or close it."}
      </div>
    );
  }
  return <div data-one-species className={`${fill ? "h-full" : "min-h-full"} flex flex-col bg-zinc-50 dark:bg-zinc-800/30`}>{/* A mount per species, as a table row's detail is: the map's
      own state (its split view and date, its filters) is one species'. */}<SpeciesDetail key={selectedSpeciesKey} speciesKey={selectedSpeciesKey} fill={fill} /></div>;
}
