"use client";

/**
 * react-map-gl's pieces as client-only components, for every map here to share.
 *
 * MapLibre needs a browser (WebGL, a worker), so each is loaded with
 * `ssr: false`; one set of wrappers rather than a copy per map means a layer
 * component written against them works on any of the maps.
 */

import dynamic from "next/dynamic";
import { loadMapGL } from "@/lib/mapping/load-map";
import { MAP_LAYER_SLOTS, slotId } from "./overlays/layer-slots";

export const MapGL = dynamic(loadMapGL, { ssr: false });
export const Source = dynamic(() => import("react-map-gl/maplibre").then((mod) => mod.Source), { ssr: false });
export const Layer = dynamic(() => import("react-map-gl/maplibre").then((mod) => mod.Layer), { ssr: false });
export const MapLibreMarker = dynamic(() => import("react-map-gl/maplibre").then((mod) => mod.Marker), { ssr: false });
export const ScaleControl = dynamic(() => import("react-map-gl/maplibre").then((mod) => mod.ScaleControl), { ssr: false });
export const MapPopup = dynamic(() => import("react-map-gl/maplibre").then((mod) => mod.Popup), { ssr: false });

/**
 * The layer bands, as invisible anchors: one per slot, in stacking order.
 *
 * react-map-gl adds a layer when it mounts, so without these the order of the
 * layers would be the order their checkboxes were ticked in. Every layer names
 * its band with `beforeId={slotId(...)}` instead, and so has something stable
 * to position itself against. `visibility: none` keeps the anchors out of the
 * render entirely — they only hold a place in the order.
 *
 * Mount it before any layer that names a slot: a `beforeId` that does not
 * exist yet is an error, not a no-op.
 */
export function MapLayerSlots({ panelId }: { panelId: string }) {
  return (
    <>
      {MAP_LAYER_SLOTS.map((slot) => (
        <Layer key={slot} id={slotId(slot, panelId)} type="background" layout={{ visibility: "none" }} />
      ))}
    </>
  );
}
