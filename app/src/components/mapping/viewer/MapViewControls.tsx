"use client";

import { BasemapPicker, LocateButton, LocateNotice } from "../MapCornerControls";
import type { OccurrenceDataState } from "@/hooks/mapping/useOccurrenceData";
import type { PlacesState } from "@/hooks/mapping/usePlaces";
import type { MapViewState } from "@/hooks/mapping/useMapView";

/**
 * The map's top-right corner: the basemap choice, back to all the species'
 * records, and the reader's own location.
 */
export default function MapViewControls({
  mounted,
  fitMapToBbox,
  view,
  data,
  places,
}: {
  mounted: boolean;
  fitMapToBbox: (target: [number, number, number, number]) => boolean;
  view: MapViewState;
  data: OccurrenceDataState;
  places: PlacesState;
}) {
  const {
    splitView,
    basemap,
    setBasemap,
    basemapOpen,
    setBasemapOpen,
  } = view;
  const {
    bbox,
    loadingOccurrences,
  } = data;
  const {
    locator,
    findMe,
  } = places;
  return (
    <>
      {/* Top-right stack: the basemap choice, then the control that goes
          to where the reader is. Both act on the map, so they sit on it —
          unlike the record counts, which describe the data and have their
          own row above it. */}
      <div
        data-map-corner="top-right"
        className="absolute top-2 right-2 z-[1000] flex flex-col items-end gap-1.5 max-w-[85%]"
      >
        {/* The basemap, on the map it paints. */}
        {!loadingOccurrences && mounted && (
          <BasemapPicker basemap={basemap} onChange={setBasemap} open={basemapOpen} onOpenChange={setBasemapOpen} />
        )}
        {/* Back to the whole species, the way a map app's own button puts
            you back. Fitting to the records is where the page started and
            what every other view here is a departure from; getting back to
            it was a reload. */}
        {mounted && !splitView && bbox && (
          <button
            onClick={() => fitMapToBbox(bbox)}
            title="Back to all this species' records"
            aria-label="Back to all this species' records"
            className="p-1.5 rounded-lg bg-white dark:bg-zinc-800 shadow-md border border-zinc-200 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
          >
            {/* The four corners of a frame drawing in on a point: "fit
                this", which is what the button does. */}
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 9V5a1 1 0 011-1h4M15 4h4a1 1 0 011 1v4M20 15v4a1 1 0 01-1 1h-4M9 20H5a1 1 0 01-1-1v-4" />
              <circle cx="12" cy="12" r="2.5" />
            </svg>
          </button>
        )}
        {/* Under the basemap button, in the stack of things that act on the
            map rather than describe it. */}
        {mounted && !splitView && <LocateButton locating={locator.state} onClick={findMe} />}
        {mounted && !splitView && locator.message && (
          <div className="w-72 max-w-full">
            <LocateNotice message={locator.message} onRetry={findMe} onDismiss={locator.dismiss} />
          </div>
        )}
      </div>
    </>
  );
}
