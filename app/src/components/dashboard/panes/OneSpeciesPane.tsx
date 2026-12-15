"use client";

import { useCallback, useEffect } from "react";
import { LuChevronDown, LuChevronUp, LuMaximize2, LuMinimize2 } from "react-icons/lu";
import { CATEGORY_COLORS } from "@/config/taxa";
import { pageOfIndex, speciesStep, tabForStep } from "@/lib/dashboard/species-step";
import { speciesRowFacts } from "@/lib/dashboard/values";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { SpeciesDetail } from "@/components/dashboard/SpeciesDetail";
import { Spinner } from "@/components/dashboard/parts";
import PhotoCredit from "@/components/PhotoCredit";
import TaxaIcon from "@/components/TaxaIcon";

const BUTTON = "px-2 py-1 text-xs font-medium rounded-md border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 disabled:hover:bg-transparent";

/** Previous and next through the current sorted list, turning the table's
 *  page with it so the open species stays in the list beside it, and staying
 *  on the open tab where the next species has it (tabForStep). */
function useSpeciesStepping() {
  const { PAGE_SIZE, activeDetailTab, selectedSpeciesKey, setCurrentPage, setSelectedSpeciesKey, sortedSpecies } = useDashboard();
  const step = speciesStep(sortedSpecies, selectedSpeciesKey);
  const open = useCallback((key: string | null) => {
    if (!key) return;
    const index = sortedSpecies.findIndex((s) => s.species_key === key);
    setCurrentPage(pageOfIndex(index, PAGE_SIZE));
    setSelectedSpeciesKey(key, { tab: tabForStep(activeDetailTab, sortedSpecies[index]) });
  }, [sortedSpecies, PAGE_SIZE, activeDetailTab, setCurrentPage, setSelectedSpeciesKey]);
  return { ...step, total: sortedSpecies.length, goPrevious: () => open(step.previous), goNext: () => open(step.next) };
}

/** The one-species pane's header: who it is (its list photo, which opens
 *  large on a click, its names and category), a way to its neighbours in the
 *  list, the full width, and Close. ↑ and ↓ step too, unless the keys belong to a field or
 *  the map. */
export function OneSpeciesHeader() {
  const { paginatedSpecies, selectedSpeciesKey, setSelectedSpeciesKey, setSpeciesWide, singlePane, sortedSpecies, speciesDetails, speciesWide } = useDashboard();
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
  return (
    // One line at any width, the same height as the list's header beside
    // it: the common name gives way first (gone in a narrow pane), then the
    // scientific name; in a narrow pane the position and the step buttons'
    // words go too. The full names are the names' tooltip.
    <header className="@container shrink-0 flex items-center gap-2 min-h-11 px-3 py-1.5 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
      {s && (() => {
        const image = speciesDetails[s.species_key]?.inatDefaultImage;
        if (image === undefined) return <span className="w-7 h-7 shrink-0 rounded bg-zinc-100 dark:bg-zinc-800" />;
        if (!image?.squareUrl) return (
          <span className="w-7 h-7 shrink-0 rounded bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-400">
            <TaxaIcon taxonId={s.taxon_id || "all"} size={14} />
          </span>
        );
        return (
          <PhotoCredit credit={image.attribution} className="shrink-0" expandSrc={image.mediumUrl || image.squareUrl}
            caption={<><i>{s.scientific_name}</i>{s.common_name ? ` · ${s.common_name}` : ""}</>}>
            <img src={image.squareUrl} alt="" data-species-header-photo className="block w-7 h-7 object-cover rounded hover:ring-2 hover:ring-red-400" />
          </PhotoCredit>
        );
      })()}
      {/* No narrower than the name's own minimum, so it never runs under the badge. */}
      <div className="min-w-[6rem] flex items-baseline gap-2" title={s ? [s.scientific_name, s.common_name].filter(Boolean).join(" · ") : undefined}>
        <h2 className="min-w-[6rem] shrink truncate text-sm font-semibold italic text-zinc-900 dark:text-zinc-100">{s?.scientific_name ?? "Species"}</h2>
        {s?.common_name && <span className="hidden @[34rem]:inline min-w-0 shrink-[100] truncate text-xs text-zinc-500 dark:text-zinc-400">{s.common_name}</span>}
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
        {index >= 0 && <span className="hidden @[36rem]:inline mr-1 whitespace-nowrap text-xs tabular-nums text-zinc-500 dark:text-zinc-400">{(index + 1).toLocaleString()} of {total.toLocaleString()}</span>}
        <button type="button" onClick={goPrevious} disabled={!previous} title="Previous species in the list (↑)" aria-label="Previous species" className={BUTTON}>
          <span className="hidden @[30rem]:inline">Previous</span><LuChevronUp className="@[30rem]:hidden w-3.5 h-3.5" aria-hidden />
        </button>
        <button type="button" onClick={goNext} disabled={!next} title="Next species in the list (↓)" aria-label="Next species" className={BUTTON}>
          <span className="hidden @[30rem]:inline">Next</span><LuChevronDown className="@[30rem]:hidden w-3.5 h-3.5" aria-hidden />
        </button>
        {/* The species at the window's full width, the charts and the list
            folded to rails: in place of a separate fullscreen page. */}
        {!singlePane && (
        <button type="button" data-species-wide onClick={() => setSpeciesWide(!speciesWide)} aria-pressed={speciesWide}
          title={speciesWide ? "Leave full width" : "Give this species the full width"}
          aria-label={speciesWide ? "Leave full width" : "Give this species the full width"}
          className={`${BUTTON} !px-1.5`}>
          {speciesWide ? <LuMinimize2 className="w-3.5 h-3.5" aria-hidden /> : <LuMaximize2 className="w-3.5 h-3.5" aria-hidden />}
        </button>
        )}
        <button type="button" onClick={() => setSelectedSpeciesKey(null)} title="Close this species" aria-label="Close this species" className={`${BUTTON} whitespace-nowrap`}><span className="hidden @[22rem]:inline">Close </span><span aria-hidden>×</span></button>
      </div>
    </header>
  );
}

/** The open species' detail, filling the pane. */
export function OneSpeciesBody() {
  const { activeDetailTab, listFolded, paginatedSpecies, selectedSpeciesKey, sortedSpecies, speciesDetails, speciesLoading } = useDashboard();
  if (!selectedSpeciesKey) return null;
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
