"use client";

import { Layer, MapLibreMarker, Source } from "./map-gl";
import { slotId } from "./overlays/layer-slots";
import { NEARBY_SEARCH_COLOR } from "@/lib/mapping/nearby-species";

/** The invisible line a radius ring is caught and dragged by. */
export const nearbyRingGrabLayerId = (panelId: string) => `nearby-radius-grab-${panelId}`;
/** The layer every picked species' records are drawn in. */
export const nearbyPointsLayerId = (panelId: string) => `nearby-points-circle-${panelId}`;

/**
 * Every search's radius, drawn to scale. Under the record layers rather than
 * over them: it is the question's boundary, not a thing to read.
 *
 * Each ring feature carries `active`: the one being read is drawn solid and
 * the rest faint — asking a second question shouldn't take the first one's
 * ground off the map, and two circles at equal weight leave you counting tabs
 * to tell which list you are looking at.
 */
export function NearbyRingLayers({ panelId, data }: { panelId: string; data: GeoJSON.FeatureCollection }) {
  return (
    <Source id={`nearby-radius-${panelId}`} type="geojson" data={data}>
      <Layer
        id={`nearby-radius-fill-${panelId}`}
        beforeId={slotId("nearby-radius", panelId)}
        type="fill"
        paint={{
          "fill-color": NEARBY_SEARCH_COLOR,
          "fill-opacity": ["case", ["get", "active"], 0.08, 0.03],
        }}
      />
      <Layer
        id={`nearby-radius-line-${panelId}`}
        beforeId={slotId("nearby-radius", panelId)}
        type="line"
        paint={{
          "line-color": NEARBY_SEARCH_COLOR,
          "line-width": ["case", ["get", "active"], 1.5, 1],
          "line-opacity": ["case", ["get", "active"], 1, 0.45],
          "line-dasharray": [3, 2],
        }}
      />
      {/* A wide, invisible line over the drawn one: the ring is dragged to
          change the radius, and a 1.5px target is not something anyone can
          catch. */}
      <Layer
        id={nearbyRingGrabLayerId(panelId)}
        beforeId={slotId("nearby-radius", panelId)}
        type="line"
        paint={{ "line-color": NEARBY_SEARCH_COLOR, "line-width": 14, "line-opacity": 0.01 }}
      />
    </Source>
  );
}

/**
 * The picked species' own records, in the colours the panel gave them — see
 * NEARBY_PICKED_COLORS. They sit above the map's own records and carry a white
 * ring, so a neighbour reads as a separate thing rather than merging into the
 * points underneath.
 */
export function NearbyPointsLayer({ panelId, data }: { panelId: string; data: GeoJSON.FeatureCollection }) {
  return (
    <Source id={`nearby-points-${panelId}`} type="geojson" data={data}>
      <Layer
        id={nearbyPointsLayerId(panelId)}
        beforeId={slotId("nearby-points", panelId)}
        type="circle"
        paint={{
          "circle-radius": 4.5,
          // One layer draws every picked species; the colour comes off the
          // feature so they don't need a layer each.
          "circle-color": ["get", "color"],
          "circle-stroke-width": 1.5,
          "circle-stroke-color": "#ffffff",
        }}
      />
    </Source>
  );
}

/**
 * Where the browser says you are. A map that flies somewhere and marks nothing
 * leaves you to guess which pixel it meant, which is the one thing a locate
 * button exists to settle.
 */
export function MyLocationMarker({ at }: { at: { lat: number; lng: number } }) {
  return (
    <MapLibreMarker longitude={at.lng} latitude={at.lat} anchor="center">
      <span className="relative flex h-3 w-3">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-blue-500 opacity-60" />
        <span className="relative inline-flex h-3 w-3 rounded-full border-2 border-white bg-blue-600 shadow" />
      </span>
    </MapLibreMarker>
  );
}
