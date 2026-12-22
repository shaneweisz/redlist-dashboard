"use client";

import { formatDistance, pathLengthMetres } from "@/lib/mapping/geo-distance";
import { Layer, MapLibreMarker, Source } from "../map-gl";
import { slotId } from "../overlays/layer-slots";

/**
 * The measured path: its line, its vertices and the distance written along it.
 */
export default function MeasureLayers({
  measure,
  panelId,
}: {
  measure: [number, number][] | null;
  panelId: string;
}) {
  return (
    <>
      {/* The measured path. Drawn above everything so the line stays
          readable over the rasters it's being measured against. */}
      {/* The distance on the line it measures. It used to be in a
          chip at the far corner of the map, which meant reading the
          answer somewhere other than where the question was drawn. */}
      {measure && measure.length > 1 && (
        <MapLibreMarker
          longitude={(measure[0][0] + measure[1][0]) / 2}
          latitude={(measure[0][1] + measure[1][1]) / 2}
          anchor="bottom"
        >
          <div className="px-1.5 py-0.5 -translate-y-1 rounded bg-zinc-900/85 text-white text-[11px] font-medium tabular-nums whitespace-nowrap shadow">
            {formatDistance(pathLengthMetres(measure))}
          </div>
        </MapLibreMarker>
      )}
      {measure && measure.length > 0 && (
        <Source
          id={`measure-${panelId}`}
          type="geojson"
          data={{
            type: "FeatureCollection",
            features: [
              ...(measure.length > 1
                ? [{
                    type: "Feature" as const,
                    properties: {},
                    geometry: { type: "LineString" as const, coordinates: measure },
                  }]
                : []),
              ...measure.map((point, index) => ({
                type: "Feature" as const,
                // The origin is drawn larger, so which end is pinned is
                // visible rather than something you have to remember.
                properties: { anchor: index === 0 },
                geometry: { type: "Point" as const, coordinates: point },
              })),
            ],
          }}
        >
          <Layer
            id={`measure-casing-${panelId}`}
            beforeId={slotId("tools", panelId)}
            type="line"
            filter={["==", ["geometry-type"], "LineString"]}
            paint={{ "line-color": "#ffffff", "line-width": 5, "line-opacity": 0.9 }}
          />
          <Layer
            id={`measure-line-${panelId}`}
            beforeId={slotId("tools", panelId)}
            type="line"
            filter={["==", ["geometry-type"], "LineString"]}
            paint={{ "line-color": "#111827", "line-width": 2, "line-dasharray": [2, 1.5] }}
          />
          <Layer
            id={`measure-points-${panelId}`}
            beforeId={slotId("tools", panelId)}
            type="circle"
            filter={["==", ["geometry-type"], "Point"]}
            paint={{
              "circle-radius": ["case", ["get", "anchor"], 6, 4],
              "circle-color": "#111827",
              "circle-stroke-color": "#ffffff",
              "circle-stroke-width": 2,
            }}
          />
        </Source>
      )}
    </>
  );
}
