"use client";

/**
 * "Pick on a map": a new checklist's place, chosen on satellite imagery. A tap
 * drops a pin and a circle; a tap inside a protected area also offers the whole
 * area, by its own boundary — the way to a park whose name the search doesn't
 * know. Loaded in its own chunk, only when asked for: MapLibre is heavy.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MapLayerMouseEvent, MapRef } from "react-map-gl/maplibre";
import { Layer, MapGL, Source } from "@/components/mapping/map-gl";
import MapPlaceSearch from "@/components/mapping/MapPlaceSearch";
import { BASEMAP_STYLES } from "@/lib/mapping/basemaps";
import {
  PROTECTED_AREAS_ATTRIBUTION,
  PROTECTED_AREAS_COLOR,
  PROTECTED_AREAS_HUE_ROTATION,
  PROTECTED_AREAS_MAX_ZOOM,
  PROTECTED_AREAS_TILE_URL,
} from "@/lib/mapping/protected-areas";
import { circleRing } from "@/lib/checklist/checklist";
import { circleChecklistHref, parkChecklistHref, parksAt, placeChecklistHref, type ParkHere } from "@/lib/checklist/from-place";
import { locate, locateFailureMessage, platformOf } from "@/lib/mapping/locate";
import type { Place } from "@/lib/mapping/geocode";
import type { NearbyRadiusKm } from "@/lib/mapping/nearby-species";

/** The circle sizes offered: a walk, a morning, a day's drive. */
const SIZES = [2, 5, 10, 25] as const satisfies readonly NearbyRadiusKm[];
const PIN = "#10b981";

export default function ChecklistPicker({
  start,
  onGo,
}: {
  /** Where the map opens: the last checklist's place, or a wide view. */
  start: { lat: number; lng: number; zoom: number };
  /** Opens the checklist at this address. */
  onGo: (href: string) => void;
}) {
  const map = useRef<MapRef | null>(null);
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null);
  const [km, setKm] = useState<NearbyRadiusKm>(10);
  /** The parks at the pin: null while WDPA is being asked; "failed" if it couldn't say. */
  const [parks, setParks] = useState<ParkHere[] | null | "failed">([]);
  const [note, setNote] = useState<string | null>(null);

  // Each new pin asks WDPA afresh, and drops the answer to the last one.
  useEffect(() => {
    if (!pin) return;
    const controller = new AbortController();
    setParks(null);
    parksAt(pin.lat, pin.lng, controller.signal)
      .then((found) => setParks(found.slice(0, 3)))
      .catch(() => {
        if (!controller.signal.aborted) setParks("failed");
      });
    return () => controller.abort();
  }, [pin]);

  const drop = useCallback((lat: number, lng: number) => {
    setNote(null);
    setPin({ lat, lng });
  }, []);

  const onClick = useCallback((e: MapLayerMouseEvent) => drop(e.lngLat.lat, e.lngLat.lng), [drop]);

  const hereMe = async () => {
    setNote("Finding you…");
    const fix = await locate();
    if (!fix.ok) return setNote(locateFailureMessage(fix.reason, platformOf(navigator.userAgent, navigator.maxTouchPoints)));
    drop(fix.lat, fix.lng);
  };

  const parkList = Array.isArray(parks) ? parks : [];
  const ring = useMemo(() => (pin ? circleRing(pin.lat, pin.lng, km * 1000) : null), [pin, km]);
  const circle = useMemo(
    () => (pin ? ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: ring! } } as const) : null),
    [pin, ring],
  );
  // The whole circle in view, clear of the search above and the card below:
  // moved only when some of it is out of sight, so a tap nearby doesn't jump.
  useEffect(() => {
    const m = map.current;
    if (!m || !ring) return;
    const xs = ring[0].map((c) => c[0]);
    const ys = ring[0].map((c) => c[1]);
    const box: [[number, number], [number, number]] = [
      [Math.min(...xs), Math.min(...ys)],
      [Math.max(...xs), Math.max(...ys)],
    ];
    const padding = { top: 80, bottom: 200, left: 24, right: 24 };
    const fits = [box[0], box[1]].every(([lng, lat]) => {
      const pt = m.project([lng, lat]);
      const { width, height } = m.getContainer().getBoundingClientRect();
      return pt.x >= padding.left && pt.x <= width - padding.right && pt.y >= padding.top && pt.y <= height - padding.bottom;
    });
    if (!fits) m.fitBounds(box, { padding, duration: 700 });
  }, [ring]);

  const parkOutline = parkList[0]?.ready.geometry ?? null;

  return (
    <div className="relative h-[62vh] min-h-[420px] overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-700">
      <MapGL
        ref={map}
        initialViewState={{ latitude: start.lat, longitude: start.lng, zoom: start.zoom }}
        mapStyle={BASEMAP_STYLES.hybrid.style}
        onClick={onClick}
        style={{ position: "absolute", inset: 0 }}
        attributionControl={{ compact: true }}
      >
        {/* Protected areas in pink, as on Nearby Species: what a tap can choose as a whole. */}
        <Source
          id="pick-wdpa"
          type="raster"
          tiles={[PROTECTED_AREAS_TILE_URL]}
          tileSize={256}
          maxzoom={PROTECTED_AREAS_MAX_ZOOM}
          attribution={PROTECTED_AREAS_ATTRIBUTION}
        >
          <Layer
            id="pick-wdpa"
            type="raster"
            paint={{ "raster-opacity": 0.55, "raster-hue-rotate": PROTECTED_AREAS_HUE_ROTATION, "raster-saturation": 0.2 }}
          />
        </Source>
        {parkOutline && (
          <Source id="pick-park" type="geojson" data={parkOutline}>
            <Layer id="pick-park-casing" type="line" paint={{ "line-color": "#ffffff", "line-width": 4, "line-opacity": 0.8 }} />
            <Layer id="pick-park-line" type="line" paint={{ "line-color": PROTECTED_AREAS_COLOR, "line-width": 2 }} />
          </Source>
        )}
        {circle && pin && (
          <Source id="pick-circle" type="geojson" data={circle}>
            <Layer id="pick-circle-fill" type="fill" paint={{ "fill-color": PIN, "fill-opacity": 0.12 }} />
            <Layer id="pick-circle-casing" type="line" paint={{ "line-color": "#ffffff", "line-width": 4, "line-opacity": 0.8 }} />
            <Layer id="pick-circle-line" type="line" paint={{ "line-color": PIN, "line-width": 2 }} />
          </Source>
        )}
        {pin && (
          <Source
            id="pick-pin"
            type="geojson"
            data={{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [pin.lng, pin.lat] } }}
          >
            <Layer
              id="pick-pin"
              type="circle"
              paint={{ "circle-radius": 7, "circle-color": PIN, "circle-stroke-color": "#ffffff", "circle-stroke-width": 2.5 }}
            />
          </Source>
        )}
      </MapGL>

      {/* A town or a park first, then the pin where it's wanted. */}
      <div className="absolute inset-x-3 top-3 z-10">
        <MapPlaceSearch
          wide
          placeholder="Search a place, park or address"
          getCentre={() => {
            const m = map.current;
            if (!m) return undefined;
            const c = m.getCenter();
            return { lat: c.lat, lng: c.lng, zoom: m.getZoom() };
          }}
          onSelect={(place: Place) => drop(place.lat, place.lng)}
          onPreview={() => {}}
          onChecklist={async (place: Place) => onGo(await placeChecklistHref(place, { fallbackKm: km }))}
        />
      </div>

      <button
        onClick={hereMe}
        aria-label="Go to my location"
        className="absolute right-3 top-[64px] z-10 flex h-10 w-10 items-center justify-center rounded-full border border-zinc-300 bg-white text-zinc-700 shadow-md dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200"
      >
        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
          <circle cx="12" cy="12" r="4" />
          <path strokeLinecap="round" d="M12 2v3M12 19v3M2 12h3M19 12h3" />
        </svg>
      </button>

      {/* What the pin makes: the park it's in, or a circle around it. */}
      <div className="absolute inset-x-3 bottom-8 z-10 rounded-xl bg-white/95 p-3 shadow-lg backdrop-blur dark:bg-zinc-900/95">
        {note && <p className="mb-2 text-[13px] text-zinc-600 dark:text-zinc-300">{note}</p>}
        {!pin ? (
          <p className="text-[13px] text-zinc-600 dark:text-zinc-300">
            Tap the map where you&apos;ll be. Tap inside a protected area (pink) to use the whole area.
          </p>
        ) : (
          <div className="space-y-2">
            {parks === null && <p className="text-[13px] text-zinc-500 dark:text-zinc-400">Checking for a protected area here…</p>}
            {parkList.map((p) => (
              <button
                key={p.site.sitePid}
                onClick={() => onGo(parkChecklistHref(p, pin))}
                className="block w-full truncate rounded-full bg-emerald-600 px-4 py-2 text-left text-[14px] font-medium text-white hover:bg-emerald-700"
              >
                Whole area: {p.site.name}
              </button>
            ))}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[13px] text-zinc-600 dark:text-zinc-300">Circle</span>
              {SIZES.map((s) => (
                <button
                  key={s}
                  onClick={() => setKm(s)}
                  aria-pressed={km === s}
                  className={`rounded-full border px-2.5 py-1 text-[13px] ${
                    km === s
                      ? "border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                      : "border-zinc-300 text-zinc-700 dark:border-zinc-600 dark:text-zinc-300"
                  }`}
                >
                  {s} km
                </button>
              ))}
              <button
                onClick={() => onGo(circleChecklistHref(pin, km))}
                className={`ml-auto rounded-full px-4 py-1.5 text-[14px] font-medium ${
                  parkList.length
                    ? "border border-emerald-600 text-emerald-700 dark:text-emerald-400"
                    : "bg-emerald-600 text-white hover:bg-emerald-700"
                }`}
              >
                Make checklist
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
