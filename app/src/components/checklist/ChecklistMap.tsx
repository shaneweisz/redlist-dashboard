"use client";

import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import type { MapRef } from "react-map-gl/maplibre";
import { Layer, MapGL, Source } from "@/components/mapping/map-gl";
import { BASEMAP_STYLES } from "@/lib/mapping/basemaps";
import { circleRing, placeShape, widerCentre, type ChecklistPlace, type Fix } from "@/lib/checklist/checklist";

/** A sighting with somewhere to put it. */
export interface MappedSighting {
  n: number;
  name: string;
  where: Fix;
}

const AREA = "#10b981";
const YOU = "#2563eb";

/**
 * The checklist's place from above: its outline over satellite imagery, the
 * 100 km circle when that's what the list is of, where you are, and where
 * each species was ticked. Loaded in its own chunk, after the list: MapLibre
 * is the heaviest thing on the page.
 */
export default function ChecklistMap({
  place,
  widerKm,
  you,
  sightings,
}: {
  place: ChecklistPlace;
  /** The wider circle's radius, when the list is of that. */
  widerKm: number | null;
  you: Fix | null;
  sightings: MappedSighting[];
}) {
  const shape = useMemo(() => placeShape(place), [place]);
  const widerShape = useMemo<GeoJSON.Polygon | null>(() => {
    if (!widerKm) return null;
    const c = widerCentre(place);
    return { type: "Polygon", coordinates: circleRing(c.lat, c.lng, widerKm * 1000) };
  }, [place, widerKm]);
  // Framed on what the list is of: the place, or the 100 km circle around it.
  const bounds = useMemo(() => {
    const points = (widerShape ? widerShape.coordinates : shape.coordinates.flat()).flat();
    const lngs = points.map((p) => p[0]);
    const lats = points.map((p) => p[1]);
    return [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)] as [number, number, number, number];
  }, [shape, widerShape]);
  const seen = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: "FeatureCollection",
      features: sightings.map((s) => ({
        type: "Feature",
        properties: { n: s.n, name: s.name },
        geometry: { type: "Point", coordinates: [s.where.lng, s.where.lat] },
      })),
    }),
    [sightings],
  );
  const youShape = useMemo<GeoJSON.FeatureCollection | null>(
    () =>
      you
        ? {
            type: "FeatureCollection",
            features: [
              { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: circleRing(you.lat, you.lng, you.acc, 48) } },
              { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [you.lng, you.lat] } },
            ],
          }
        : null,
    [you],
  );

  const online = useSyncExternalStore(
    onConnectionChange,
    () => navigator.onLine,
    () => true,
  );

  // And framed again when that changes — the 10 km | 100 km toggle.
  const map = useRef<MapRef | null>(null);
  useEffect(() => {
    map.current?.fitBounds(bounds, { padding: 20, duration: 400 });
  }, [bounds]);

  return (
    <>
      <MapGL
        ref={map}
        initialViewState={{ bounds, fitBoundsOptions: { padding: 20 } }}
        onLoad={() => map.current?.fitBounds(bounds, { padding: 20, duration: 0 })}
        // MapLibre's own credit opens over a third of a map this small; said in a line instead.
        attributionControl={false}
        mapStyle={BASEMAP_STYLES.hybrid.style}
        style={{ width: "100%", height: "100%" }}
        dragRotate={false}
        touchPitch={false}
      >
        {widerShape && (
          <Source id="cl-wider" type="geojson" data={widerShape}>
            <Layer
              id="cl-wider-line"
              type="line"
              paint={{ "line-color": "#ffffff", "line-width": 1.5, "line-dasharray": [3, 2], "line-opacity": 0.85 }}
            />
          </Source>
        )}
        <Source id="cl-area" type="geojson" data={shape}>
          <Layer id="cl-area-fill" type="fill" paint={{ "fill-color": AREA, "fill-opacity": 0.12 }} />
          <Layer id="cl-area-casing" type="line" paint={{ "line-color": "#ffffff", "line-width": 4, "line-opacity": 0.8 }} />
          <Layer id="cl-area-line" type="line" paint={{ "line-color": AREA, "line-width": 2 }} />
        </Source>
        <Source id="cl-seen" type="geojson" data={seen}>
          <Layer
            id="cl-seen-dots"
            type="circle"
            paint={{ "circle-radius": 5, "circle-color": AREA, "circle-stroke-color": "#ffffff", "circle-stroke-width": 1.5 }}
          />
        </Source>
        {youShape && (
          <Source id="cl-you" type="geojson" data={youShape}>
            <Layer id="cl-you-acc" type="fill" filter={["==", "$type", "Polygon"]} paint={{ "fill-color": YOU, "fill-opacity": 0.15 }} />
            <Layer
              id="cl-you-dot"
              type="circle"
              filter={["==", "$type", "Point"]}
              paint={{ "circle-radius": 6, "circle-color": YOU, "circle-stroke-color": "#ffffff", "circle-stroke-width": 2 }}
            />
          </Source>
        )}
      </MapGL>
      {!online && (
        // The imagery isn't kept offline (it's Esri's, and a 10 km area at every zoom is far more than a phone wants
        // to hold); the outline, you and your sightings are drawn without it.
        <span className="pointer-events-none absolute left-1/2 top-2 -translate-x-1/2 rounded-full bg-white/90 px-2.5 py-0.5 text-[11px] text-zinc-600 shadow-sm">
          No imagery without a signal
        </span>
      )}
      <span className="pointer-events-none absolute bottom-0.5 right-1 text-[9px] text-white/80 drop-shadow">
        Imagery © Esri · MapLibre
      </span>
    </>
  );
}

function onConnectionChange(changed: () => void) {
  window.addEventListener("online", changed);
  window.addEventListener("offline", changed);
  return () => {
    window.removeEventListener("online", changed);
    window.removeEventListener("offline", changed);
  };
}
