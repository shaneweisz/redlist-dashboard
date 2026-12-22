"use client";

import type { OccurrenceDataState } from "@/hooks/mapping/useOccurrenceData";
import type { LayerTogglesState } from "@/hooks/mapping/useLayerToggles";
import type { MapViewState } from "@/hooks/mapping/useMapView";
import type { DrawnRecordsState } from "@/hooks/mapping/useDrawnRecords";
import type { RecordCountsState } from "@/hooks/mapping/useRecordCounts";
import type { Dispatch, SetStateAction } from "react";

/**
 * The thin row above the map saying how much of the species is loaded, with
 * the way to load what is in view. Rolls up to a chevron once read.
 */
export default function LoadedCountsRow({
  countsOpen,
  loadInView,
  setCountsOpen,
  view,
  data,
  loaded,
  drawn,
  toggles,
  cellsClickable,
  isTouchDevice,
}: {
  countsOpen: boolean;
  loadInView: React.JSX.Element;
  setCountsOpen: Dispatch<SetStateAction<boolean>>;
  view: MapViewState;
  data: OccurrenceDataState;
  loaded: RecordCountsState;
  drawn: DrawnRecordsState;
  toggles: LayerTogglesState;
  /** Whether a faint dot can be clicked to load its records. */
  cellsClickable: boolean;
  isTouchDevice: boolean;
}) {
  const {
    splitView,
  } = view;
  const {
    loadingOccurrences,
    totalOccurrences,
  } = data;
  const {
    isFullSample,
    georeferencedTotal,
    georeferencedLoadedCount,
    allRecordsTiles,
  } = loaded;
  const {
    georeferencedFilteredCount,
  } = drawn;
  const {
    showAllRecords,
  } = toggles;
  return (
    <>
      {/* What is loaded, in a thin row above the map rather than a badge
          on top of it. It is a fact about the record set, not about any
          place on the map — and as an overlay it covered whatever tiles it
          landed on, in the same corner as the controls that do act on the
          map.

          The records the map can draw, and only those. The ones GBIF has no
          coordinates for are in the list either way, and a second count and
          a second link for a set this row's own number says nothing about
          made the line read as two facts about two things. */}
      {!loadingOccurrences && !splitView && totalOccurrences != null &&
        (countsOpen ? (
        <div className="shrink-0 flex items-center gap-x-3 px-2 py-1 border-b border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/60 text-[11px]">
          <div className="min-w-0 text-emerald-700 dark:text-emerald-400">
            {isFullSample ? (
              <>All <strong>{(georeferencedTotal ?? 0).toLocaleString()}</strong> GBIF records with coordinates loaded.</>
            ) : (
              <span title="GBIF's records with coordinates: human observations first, then the rest, newest first.">
                Loaded <strong>{georeferencedLoadedCount.toLocaleString()}</strong> of <strong>{(georeferencedTotal ?? 0).toLocaleString()}</strong> mapped GBIF records.
              </span>
            )}
            {/* With the flagged records hidden by default this is often the
                only line saying that what the map draws is smaller than what
                was loaded. */}
            {georeferencedFilteredCount < georeferencedLoadedCount && (
              <> Showing <strong>{georeferencedFilteredCount.toLocaleString()}</strong> after filters{showAllRecords && allRecordsTiles ? "; the faint dots follow only the record type and date filters" : ""}.</>
            )}
            {/* Said here because the legend starts rolled up where there are
                several names, and these outnumber the sample's dots. What
                a dot is, and that flagged records are left out, is in the
                legend row's tooltip. */}
            {showAllRecords && allRecordsTiles && (
              <> <span className="text-cyan-700 dark:text-cyan-400">Faint dots: not loaded yet.{cellsClickable && ` ${isTouchDevice ? "Tap" : "Click"} one to load it.`}</span></>
            )}
            {!isFullSample && <> {loadInView}</>}
          </div>
          {/* Rolled away once it has been read. How much of a species is
              loaded is a line you read at the start and then keep looking
              past, and on a short map it was a line of the map. The chevron
              it leaves behind brings it back. */}
          <button
            onClick={() => setCountsOpen(false)}
            title="Hide what's loaded"
            aria-label="Hide what's loaded"
            className="ml-auto shrink-0 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"
          >
            <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 15l-7-7-7 7" />
            </svg>
          </button>
        </div>
        ) : (
          <button
            onClick={() => setCountsOpen(true)}
            title="Show what's loaded"
            aria-label="Show what's loaded"
            className="shrink-0 flex w-full items-center px-2 py-0.5 border-b border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/60 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"
          >
            <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 9l7 7 7-7" />
            </svg>
          </button>
        ))}
    </>
  );
}
