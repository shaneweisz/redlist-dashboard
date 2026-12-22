"use client";

import { useEffect, useState } from "react";
import { Layer, Source } from "./map-gl";
import { slotId } from "./overlays/layer-slots";
import { GBIF_TILE_LAYER } from "@/lib/mapping/gbif-record-tiles";

/** Bright cyan, apart from the sample's red-to-green dates and the range shadings. */
export const ALL_RECORDS_COLOR = "#22d3ee";

const FADE_MS = 400;

export const allRecordsSourceId = (panelId: string) => `gbif-all-${panelId}`;

/** Every mapped GBIF record as small cyan dots, one per cell of GBIF's grid (lib/mapping/gbif-record-tiles.ts), under the sample's dots. Null tiles fade them out. */
export default function AllRecordsLayer({ panelId, tiles }: { panelId: string; tiles: string | null }) {
  // The last tiles stay for the fade, then go: a hidden layer still asks for more.
  const [drawn, setDrawn] = useState(tiles);
  if (tiles && drawn !== tiles) setDrawn(tiles);
  useEffect(() => {
    if (tiles) return;
    const timer = window.setTimeout(() => setDrawn(null), FADE_MS + 100);
    return () => window.clearTimeout(timer);
  }, [tiles]);
  if (!drawn) return null;
  return (
    <Source id={allRecordsSourceId(panelId)} type="vector" tiles={[drawn]} maxzoom={14} attribution="GBIF">
      <Layer
        id={`gbif-all-dots-${panelId}`}
        beforeId={slotId("all-records", panelId)}
        type="circle"
        source-layer={GBIF_TILE_LAYER}
        paint={{
          "circle-color": ALL_RECORDS_COLOR,
          // From one record to 100,000, and never as big as the sample's dots:
          // where the species was found at all comes before how often, and
          // bigger ones covered whole continents for a common species.
          "circle-radius": ["interpolate", ["linear"], ["log10", ["get", "total"]], 0, 3, 5, 4.5],
          "circle-opacity": tiles ? 0.9 : 0,
          "circle-opacity-transition": { duration: FADE_MS },
          "circle-stroke-opacity": tiles ? 0.9 : 0,
          "circle-stroke-opacity-transition": { duration: FADE_MS },
          // Dark, so they don't sink into the sea, or fade on sand and snow.
          "circle-stroke-color": "#083344",
          "circle-stroke-width": 1,
        }}
      />
    </Source>
  );
}
