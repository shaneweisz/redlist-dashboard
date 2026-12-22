"use client";

import { useEffect, useMemo, useState } from "react";
import type { ExpressionSpecification, Map as MaplibreMap, MapSourceDataEvent } from "maplibre-gl";
import { useMap } from "react-map-gl/maplibre";
import { Layer, Source } from "./map-gl";
import { slotId } from "./overlays/layer-slots";
import { geohashOf } from "@/lib/mapping/geohash";
import { GBIF_TILE_LAYER, GEOHASH_LENGTH, groupingZoom, type RecordCell } from "@/lib/mapping/gbif-record-tiles";

/** Faint, so only the loaded records read as records; and apart from their red-to-green dates and undated grey. */
export const ALL_RECORDS_COLOR = { onMap: "#0e7490", onImagery: "#cffafe" };
const OPACITY = 0.8;
const FADE_MS = 400;

/** What every one of this layer's source ids starts with, for telling its failures from others'. */
export const allRecordsSourceId = (panelId: string) => `gbif-all-${panelId}-`;

const layerIdPrefix = (panelId: string) => `gbif-all-dots-${panelId}-`;

/** The dot nearest a point on screen and within `reach` pixels of it, or null. */
export function recordCellAt(map: MaplibreMap, panelId: string, point: { x: number; y: number }, reach: number): RecordCell | null {
  const layers = map.getLayersOrder().filter((id) => id.startsWith(layerIdPrefix(panelId)) && (map.getPaintProperty(id, "circle-opacity") as number) > 0);
  if (layers.length === 0) return null;
  let nearest: RecordCell | null = null;
  let distance = Infinity;
  for (const f of map.queryRenderedFeatures([[point.x - reach, point.y - reach], [point.x + reach, point.y + reach]], { layers })) {
    if (f.geometry.type !== "Point") continue;
    const [lng, lat] = f.geometry.coordinates;
    const at = map.project([lng, lat]);
    const d = Math.hypot(at.x - point.x, at.y - point.y);
    if (d < distance) {
      distance = d;
      nearest = { geohash: String(f.properties.geohash), total: Number(f.properties.total), lng, lat };
    }
  }
  return nearest;
}

interface AllRecordsProps {
  panelId: string;
  onImagery: boolean;
  /** Where the loaded records are, of those these dots count: a group that is all in has no dot. */
  loaded: readonly (readonly [number, number])[];
}

/**
 * The mapped GBIF records that aren't loaded, as faint dots under the loaded
 * ones: one per group GBIF makes of them (lib/mapping/gbif-record-tiles.ts).
 * Null tiles fade them out.
 */
export default function AllRecordsLayer({ tiles, ...props }: AllRecordsProps & { tiles: string | null }) {
  // The last tiles stay for the fade, then go: a hidden layer still asks for more.
  const [{ drawn, version }, setDrawn] = useState({ drawn: tiles, version: 0 });
  if (tiles && drawn !== tiles) setDrawn({ drawn: tiles, version: version + 1 });
  useEffect(() => {
    if (tiles) return;
    const timer = window.setTimeout(() => setDrawn((prev) => ({ ...prev, drawn: null })), FADE_MS + 100);
    return () => window.clearTimeout(timer);
  }, [tiles]);
  // New sources for new tiles. Given to the old ones in the same moment as a new
  // filter, MapLibre reads the old tile again for the filter and loses the new.
  return drawn && <Groupings key={version} {...props} version={version} tiles={drawn} visible={tiles != null} />;
}

/**
 * The dots of the grouping that suits the zoom. When that changes, the ones on
 * screen stay until the next are in, and the two cross-fade.
 */
function Groupings({ panelId, version, tiles, visible, onImagery, loaded }: AllRecordsProps & { version: number; tiles: string; visible: boolean }) {
  const sourceId = `${allRecordsSourceId(panelId)}${version}-`;
  const { current: map } = useMap();
  const [wanted, setWanted] = useState(() => groupingZoom(map?.getZoom() ?? 0));
  // `before` stays mounted, unseen: it fades out, and is there to go back to.
  const [{ shown, before }, setShown] = useState({ shown: wanted, before: wanted });

  useEffect(() => {
    if (!map) return;
    const follow = () => setWanted(groupingZoom(map.getZoom()));
    follow();
    map.on("zoom", follow);
    return () => { map.off("zoom", follow); };
  }, [map]);

  useEffect(() => {
    if (!map || wanted === shown) return;
    const id = sourceId + wanted;
    const showIfLoaded = () => {
      if (map.getSource(id) && map.isSourceLoaded(id)) setShown({ shown: wanted, before: shown });
    };
    // "idle" is the source done with the view; before that a source with no
    // tiles asked for yet also calls itself loaded.
    const onData = (e: MapSourceDataEvent) => {
      if (e.sourceId === id && e.sourceDataType === "idle") showIfLoaded();
    };
    if (wanted === before) showIfLoaded();
    map.on("sourcedata", onData);
    map.on("idle", showIfLoaded);
    return () => {
      map.off("sourcedata", onData);
      map.off("idle", showIfLoaded);
    };
  }, [map, sourceId, wanted, shown, before]);

  const filters = useMemo(
    () => new Map([...new Set([before, shown, wanted])].map((zoom) => [zoom, notAllLoaded(loaded, GEOHASH_LENGTH[zoom])])),
    [before, shown, wanted, loaded]
  );

  return [...filters].map(([zoom, filter]) => {
    const opacity = visible && zoom === shown ? OPACITY : 0;
    return (
      <Source key={zoom} id={sourceId + zoom} type="vector" tiles={[tiles]} minzoom={zoom} maxzoom={zoom} attribution="GBIF">
        <Layer
          id={`${layerIdPrefix(panelId)}${version}-${zoom}`}
          beforeId={slotId("all-records", panelId)}
          type="circle"
          source-layer={GBIF_TILE_LAYER}
          filter={filter}
          paint={{
            "circle-color": onImagery ? ALL_RECORDS_COLOR.onImagery : ALL_RECORDS_COLOR.onMap,
            // From one record to 100,000, and never as big as the sample's dots:
            // where the species was found at all comes before how often, and
            // bigger ones covered whole continents for a common species.
            "circle-radius": ["interpolate", ["linear"], ["log10", ["get", "total"]], 0, 3, 5, 4.5],
            "circle-opacity": opacity,
            "circle-opacity-transition": { duration: FADE_MS },
          }}
        />
      </Source>
    );
  });
}

/** The groups with more records than are loaded in them. */
function notAllLoaded(loaded: AllRecordsProps["loaded"], length: number): ExpressionSpecification {
  const counts = new Map<string, number>();
  for (const [lng, lat] of loaded) {
    const hash = geohashOf(lng, lat, length);
    counts.set(hash, (counts.get(hash) ?? 0) + 1);
  }
  const loadedHere = counts.size === 0 ? 0 : ["match", ["get", "geohash"], ...[...counts].flat(), 0];
  return [">", ["get", "total"], loadedHere] as unknown as ExpressionSpecification;
}
