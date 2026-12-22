"use client";

import { Layer, Source } from "../map-gl";
import { slotId } from "../overlays/layer-slots";
import type { RangeMetricsState } from "@/hooks/mapping/useRangeMetrics";

/**
 * Extent of occurrence (the hull) and area of occupancy (the grid cells) drawn
 * on the map.
 */
export default function RangeMetricLayers({
  panelId,
  metrics,
}: {
  panelId: string;
  metrics: RangeMetricsState;
}) {
  const {
    eooGeoJson,
    aooGeoJson,
  } = metrics;
  return (
    <>
      {/* Extent of occurrence and area of occupancy, drawn so the
          numbers can be checked against the ground rather than taken on
          trust — a hull reaching across an ocean usually means an
          outlier that should have been struck out. */}
      {eooGeoJson && (
        <Source id={`eoo-${panelId}`} type="geojson" data={eooGeoJson}>
          <Layer
            id={`eoo-fill-${panelId}`}
            beforeId={slotId("tools", panelId)}
            type="fill"
            paint={{ "fill-color": "#0ea5e9", "fill-opacity": 0.12 }}
          />
          {/* A white casing under the hull, as the protected-area
              highlights use: a dark blue line on dark imagery was a
              line you had to know was there to find, and imagery is a
              click away whatever the map opens on. */}
          <Layer
            id={`eoo-casing-${panelId}`}
            beforeId={slotId("tools", panelId)}
            type="line"
            paint={{ "line-color": "#ffffff", "line-width": 4.5, "line-opacity": 0.85 }}
          />
          <Layer
            id={`eoo-line-${panelId}`}
            beforeId={slotId("tools", panelId)}
            type="line"
            paint={{ "line-color": "#0369a1", "line-width": 2.25, "line-dasharray": [3, 2] }}
          />
        </Source>
      )}
      {aooGeoJson && (
        <Source id={`aoo-${panelId}`} type="geojson" data={aooGeoJson}>
          {/* Brighter than the hull's navy and outlined in white:
              a 2 km cell is a few pixels across at range-wide zooms,
              and at 0.6px of dark navy over dark ground the grid that
              the AOO figure counts was invisible. */}
          <Layer
            id={`aoo-fill-${panelId}`}
            beforeId={slotId("tools", panelId)}
            type="fill"
            paint={{ "fill-color": "#0ea5e9", "fill-opacity": 0.45 }}
          />
          <Layer
            id={`aoo-line-${panelId}`}
            beforeId={slotId("tools", panelId)}
            type="line"
            paint={{ "line-color": "#ffffff", "line-width": 1.1, "line-opacity": 0.9 }}
          />
        </Source>
      )}
    </>
  );
}
