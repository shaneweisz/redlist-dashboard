"use client";

import { useEffect, useState } from "react";
import type { MapSourceDataEvent } from "maplibre-gl";
import { useMap } from "react-map-gl/maplibre";
import { Layer, Source } from "./map-gl";
import { slotId } from "./overlays/layer-slots";
import { GBIF_TILE_LAYER, groupingZoom } from "@/lib/mapping/gbif-record-tiles";

/** Faint, so only the loaded records read as records; and apart from their red-to-green dates and undated grey. */
export const ALL_RECORDS_COLOR = { onMap: "#0e7490", onImagery: "#cffafe" };
const OPACITY = 0.7;
const FADE_MS = 400;

/** What every one of this layer's source ids starts with, for telling its failures from others'. */
export const allRecordsSourceId = (panelId: string) => `gbif-all-${panelId}-`;

/** Every mapped GBIF record as faint dots, one per cell of GBIF's grid (lib/mapping/gbif-record-tiles.ts), under the sample's dots. Null tiles fade them out. */
export default function AllRecordsLayer({ panelId, tiles, onImagery }: { panelId: string; tiles: string | null; onImagery: boolean }) {
  // The last tiles stay for the fade, then go: a hidden layer still asks for more.
  const [drawn, setDrawn] = useState(tiles);
  if (tiles && drawn !== tiles) setDrawn(tiles);
  useEffect(() => {
    if (tiles) return;
    const timer = window.setTimeout(() => setDrawn(null), FADE_MS + 100);
    return () => window.clearTimeout(timer);
  }, [tiles]);
  return drawn && <Groupings panelId={panelId} tiles={drawn} visible={tiles != null} onImagery={onImagery} />;
}

/**
 * The dots of the grouping that suits the zoom. When that changes, the ones on
 * screen stay until the next are in, and the two cross-fade.
 */
function Groupings({ panelId, tiles, visible, onImagery }: { panelId: string; tiles: string; visible: boolean; onImagery: boolean }) {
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
    const id = allRecordsSourceId(panelId) + wanted;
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
  }, [map, panelId, wanted, shown, before]);

  return [...new Set([before, shown, wanted])].map((zoom) => {
    const opacity = visible && zoom === shown ? OPACITY : 0;
    return (
      <Source key={zoom} id={allRecordsSourceId(panelId) + zoom} type="vector" tiles={[tiles]} minzoom={zoom} maxzoom={zoom} attribution="GBIF">
        <Layer
          id={`gbif-all-dots-${panelId}-${zoom}`}
          beforeId={slotId("all-records", panelId)}
          type="circle"
          source-layer={GBIF_TILE_LAYER}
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
