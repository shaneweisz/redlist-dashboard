"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useOnline } from "@/lib/checklist/offline";
import type { MapRef } from "react-map-gl/maplibre";
import { Layer, MapGL, MapPopup, Source } from "@/components/mapping/map-gl";
import { BASEMAP_STYLES } from "@/lib/mapping/basemaps";
import { circleRing, placeShape, widerCentre, type ChecklistPlace, type Fix } from "@/lib/checklist/checklist";

/** A sighting with somewhere to put it. */
export interface MappedSighting {
  n: number;
  name: string;
  where: Fix;
}

/** A picture of the imagery as it was framed, and the four corners it covers (top-left first, clockwise). */
interface Snapshot {
  url: string;
  coords: [[number, number], [number, number], [number, number], [number, number]];
}

/**
 * Pictures of the imagery, one per checklist saved for offline. Not under the
 * "checklist-" name: the service worker clears caches of that name it doesn't
 * know.
 */
const SNAPSHOTS = "map-snapshots-v1";
const snapshotKey = (id: string) => `/checklist-map-snapshot/${encodeURIComponent(id)}`;

async function readSnapshot(id: string): Promise<Snapshot | null> {
  try {
    const res = await (await caches.open(SNAPSHOTS)).match(snapshotKey(id));
    return res ? ((await res.json()) as Snapshot) : null;
  } catch {
    return null;
  }
}

async function writeSnapshot(id: string, snap: Snapshot): Promise<void> {
  try {
    await (await caches.open(SNAPSHOTS)).put(snapshotKey(id), new Response(JSON.stringify(snap)));
  } catch {
    // No room, or no Cache API: offline it's the outline on grey, as before.
  }
}

const AREA = "#10b981";
const YOU = "#2563eb";
/** What a printed map leaves out: you, and where each sighting was. */
const PERSONAL_LAYERS = ["cl-seen-dots", "cl-you-acc", "cl-you-dot"];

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
  keepAs,
  captureRef,
}: {
  place: ChecklistPlace;
  /** The wider circle's radius, when the list is of that. */
  widerKm: number | null;
  you: Fix | null;
  sightings: MappedSighting[];
  /**
   * The checklist's id, when it's saved for offline: the imagery is then kept
   * as one picture of the view, and drawn under the live imagery, so with no
   * signal it's still there (blurrier past the zoom it was kept at).
   */
  keepAs: string | null;
  /** Filled with a way to read the map as a picture, outline and all: for printing. */
  captureRef?: RefObject<(() => Promise<string | null>) | null>;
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

  const online = useOnline();

  // And framed again when that changes — the 10 km | 100 km toggle.
  const map = useRef<MapRef | null>(null);
  useEffect(() => {
    map.current?.fitBounds(bounds, { padding: 20, duration: 400 });
  }, [bounds]);

  // A tapped sighting, named.
  const [picked, setPicked] = useState<{ n: number; name: string; lng: number; lat: number } | null>(null);

  useEffect(() => {
    if (!captureRef) return;
    captureRef.current = () =>
      new Promise((resolve) => {
        const m = map.current?.getMap();
        if (!m) return resolve(null);
        // The area, not where you are or where each tick was made: a printed
        // checklist goes to other people, and is for ticking afresh.
        const personal = PERSONAL_LAYERS.filter((id) => m.getLayer(id));
        for (const id of personal) m.setLayoutProperty(id, "visibility", "none");
        // Read in the frame just drawn: the canvas isn't kept between frames.
        m.once("render", () => {
          try {
            resolve(m.getCanvas().toDataURL("image/jpeg", 0.85));
          } catch {
            // Imagery the browser won't let be read back: printed without the map.
            resolve(null);
          } finally {
            for (const id of personal) if (m.getLayer(id)) m.setLayoutProperty(id, "visibility", "visible");
          }
        });
        m.triggerRepaint();
      });
    return () => {
      captureRef.current = null;
    };
  }, [captureRef]);

  // The kept picture, if there is one.
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  useEffect(() => {
    if (keepAs) readSnapshot(keepAs).then(setSnapshot);
  }, [keepAs]);

  // A picture taken once a visit, when every imagery tile has come in: one that
  // failed would keep a grey hole, or the old picture showing through.
  const tileFailed = useRef(false);
  const taken = useRef(false);
  const takeSnapshot = () => {
    const m = map.current?.getMap();
    if (!m || !keepAs || taken.current || tileFailed.current || !m.loaded() || !m.areTilesLoaded()) return;
    taken.current = true;
    // The imagery alone: what's drawn on it is drawn live, so a kept blue dot would be where you were.
    const drawn = m
      .getStyle()
      .layers.map((l) => l.id)
      .filter((id) => id.startsWith("cl-") && id !== "cl-snapshot");
    for (const id of drawn) m.setLayoutProperty(id, "visibility", "none");
    // Read in the frame just drawn: the canvas isn't kept between frames.
    m.once("render", () => {
      for (const id of drawn) m.setLayoutProperty(id, "visibility", "visible");
      try {
        const { clientWidth: w, clientHeight: h } = m.getContainer();
        const corner = (x: number, y: number) => m.unproject([x, y]).toArray() as [number, number];
        const snap: Snapshot = {
          url: m.getCanvas().toDataURL("image/jpeg", 0.75),
          coords: [corner(0, 0), corner(w, 0), corner(w, h), corner(0, h)],
        };
        writeSnapshot(keepAs, snap);
      } catch {
        // A canvas the browser won't read back: nothing kept.
      }
    });
    m.triggerRepaint();
  };
  // Saved for offline while the map's already showing: taken now.
  useEffect(() => {
    taken.current = false;
    takeSnapshot();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keepAs]);

  return (
    <>
      <MapGL
        ref={map}
        initialViewState={{ bounds, fitBoundsOptions: { padding: 20 } }}
        onLoad={() => map.current?.fitBounds(bounds, { padding: 20, duration: 0 })}
        onIdle={takeSnapshot}
        interactiveLayerIds={["cl-seen-dots"]}
        onClick={(e) => {
          const f = e.features?.[0];
          setPicked(
            f && f.geometry.type === "Point"
              ? { n: f.properties.n, name: f.properties.name, lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }
              : null,
          );
        }}
        onError={(e) => {
          if ((e as { sourceId?: string }).sourceId?.startsWith("basemap")) tileFailed.current = true;
        }}
        // MapLibre's own credit opens over a third of a map this small; said in a line instead.
        attributionControl={false}
        mapStyle={BASEMAP_STYLES.hybrid.style}
        style={{ width: "100%", height: "100%" }}
        dragRotate={false}
        touchPitch={false}
      >
        {snapshot && (
          <Source id="cl-snapshot" type="image" url={snapshot.url} coordinates={snapshot.coords}>
            <Layer id="cl-snapshot" type="raster" beforeId="basemap-layer-0" />
          </Source>
        )}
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
        {picked && (
          <MapPopup longitude={picked.lng} latitude={picked.lat} offset={8} closeButton={false} closeOnClick={false}>
            <span className="text-[12px] text-zinc-800">
              <span className="font-semibold text-emerald-700">#{picked.n}</span> {picked.name}
            </span>
          </MapPopup>
        )}
      </MapGL>
      {!online && !snapshot && (
        // The imagery itself isn't kept offline (it's Esri's, and a 10 km area at every zoom is far more than a phone
        // wants to hold), only the one picture of it above, once a list is saved for offline.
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
