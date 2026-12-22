"use client";

import { NEARBY_SEARCH_COLOR } from "@/lib/mapping/nearby-species";
import { MapLibreMarker } from "../map-gl";
import { MyLocationMarker, NearbyPointsLayer } from "../NearbyLayers";
import type { NearbySearchesState } from "@/hooks/mapping/useNearbySearches";
import type { Dispatch, SetStateAction } from "react";

/**
 * Nearby searches on the map: each search's centre and ring, the picked
 * neighbours' records, and where the reader is.
 */
export default function NearbyLayers({
  panelId,
  myLocation,
  setListTab,
  nearby,
}: {
  panelId: string;
  myLocation: { lat: number; lng: number; } | null;
  setListTab: Dispatch<SetStateAction<string>>;
  nearby: NearbySearchesState;
}) {
  const {
    nearbyPointsGeoJson,
    nearbySearches,
    nearbyActiveId,
    setNearbyActiveId,
    closeNearbySearch,
  } = nearby;
  return (
    <>
      {/* The picked neighbour's own records. Above the radius they sit
          inside and below everything the assessor is deciding about —
          they are context for this map, not one of its own layers. */}
      {nearbyPointsGeoJson.features.length > 0 && (
        <NearbyPointsLayer panelId={panelId} data={nearbyPointsGeoJson} />
      )}
      {myLocation && <MyLocationMarker at={myLocation} />}
      {/* The centre each radius is measured from. The ring alone says
          roughly where, and "roughly where" is what a reader is trying
          to pin down when they ask what is near a point. The pin for
          the tab being read is full size and full colour; the others
          are small and faded, and clicking one goes to its tab — which
          is the shortest way back to a question asked earlier. */}
      {nearbySearches.map((search) => {
        const active = search.id === nearbyActiveId;
        return (
          <MapLibreMarker
            key={`nearby-pin-${search.id}`}
            longitude={search.lng}
            latitude={search.lat}
            anchor="bottom"
            // So the close button can be placed against the pin.
            className="relative"
          >
            <svg
              onClick={() => {
                setNearbyActiveId(search.id);
                setListTab(`nearby:${search.id}`);
              }}
              aria-label={
                active
                  ? `Within ${search.radiusKm} km of ${search.lat.toFixed(4)}, ${search.lng.toFixed(4)}`
                  : `Go to the search at ${search.lat.toFixed(4)}, ${search.lng.toFixed(4)}`
              }
              className={`cursor-pointer drop-shadow ${active ? "h-5 w-5" : "h-3.5 w-3.5 opacity-60 hover:opacity-100"}`}
              viewBox="0 0 24 24"
              fill={NEARBY_SEARCH_COLOR}
              stroke="#ffffff"
              strokeWidth={active ? 1.5 : 2.5}
            >
              <title>
                {active
                  ? `Within ${search.radiusKm} km of ${search.lat.toFixed(4)}, ${search.lng.toFixed(4)}`
                  : `Go to the search at ${search.lat.toFixed(4)}, ${search.lng.toFixed(4)}`}
              </title>
              <path d="M12 22s7-6.2 7-12a7 7 0 10-14 0c0 5.8 7 12 7 12z" />
              <circle cx="12" cy="10" r="2.4" fill="#ffffff" stroke="none" />
            </svg>
            {/* Closed from the map as well as from the tab: the pin is
                where the question is, and having to find its tab to
                put it away made a stray right-click a small chore. */}
            {active && (
              <button
                onClick={() => closeNearbySearch(search.id)}
                title="Close this search"
                aria-label="Close this search"
                className="absolute -right-3.5 -top-1 rounded-full border border-zinc-300 bg-white p-0.5 text-zinc-500 shadow hover:text-zinc-800 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-100"
              >
                <svg className="h-2.5 w-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                  <path strokeLinecap="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            )}
          </MapLibreMarker>
        );
      })}
    </>
  );
}
