"use client";

import { UNCERTAINTY_RING_COLOR } from "@/lib/mapping/occurrence-style";
import { type OccurrenceFeature } from "@/lib/mapping/occurrence-types";
import { HOLLOW_IMAGE_PREFIX, SHAPE_IMAGE_PREFIX, SHAPE_RADIUS } from "@/lib/mapping/occurrence-taxa-groups";
import { Layer, Source } from "../map-gl";
import { slotId } from "../overlays/layer-slots";
import AllRecordsLayer from "../AllRecordsLayer";
import type { NativeRangeState } from "@/hooks/mapping/useNativeRange";
import type { LayerTogglesState } from "@/hooks/mapping/useLayerToggles";
import type { RecordCountsState } from "@/hooks/mapping/useRecordCounts";
import type { ContextOccurrence } from "@/lib/mapping/occurrence-types";

/**
 * The records themselves as map layers: the native-range shading, GPS
 * uncertainty rings, the records not loaded yet as faint dots, the loaded sample, and
 * the uncounted related species.
 */
export default function RecordLayers({
  panelId,
  uncertaintyRingsFor,
  panelOccurrences,
  allRecordsTiles,
  loadedForTiles,
  onImagery,
  styledGeoJson,
  hoveredId,
  contextShown,
  contextGeoJson,
  nativeRange,
  toggles,
}: {
  panelId: string;
  uncertaintyRingsFor: (panelOccurrences: OccurrenceFeature[]) => GeoJSON.FeatureCollection;
  panelOccurrences: OccurrenceFeature[];
  allRecordsTiles: string | null;
  /** Where the records the faint dots count are loaded. */
  loadedForTiles: RecordCountsState["loadedForTiles"];
  onImagery: boolean;
  styledGeoJson: GeoJSON.FeatureCollection;
  /** The record under the pointer or pointed at in the list, drawn larger; -1 for none. */
  hoveredId: number;
  contextShown: ContextOccurrence[];
  contextGeoJson: GeoJSON.FeatureCollection;
  nativeRange: NativeRangeState;
  toggles: LayerTogglesState;
}) {
  const { showPowoRangeOverlay, powoRangeGeoJson, showIucnRangeOverlay, iucnRangeGeoJson } = nativeRange;
  const { showGbif, showUncertainty, showAllRecords, showContext } = toggles;
  // The hovered record's size, picked per feature by the layer: a feature's
  // hover value when it is the one under the pointer (or the row being
  // pointed at in the list), its resting value otherwise.
  const hoverAware = (resting: string, hovered: string) =>
    ["case", ["==", ["get", "gbifID"], hoveredId], ["get", hovered], ["get", resting]];

  // Circle layer paint properties (data-driven from feature properties)
  const circleLayerStyle = {
    id: `occ-circles-${panelId}`,
    type: "circle" as const,
    paint: {
      "circle-radius": hoverAware("_radius", "_hoverRadius") as unknown as number,
      "circle-color": ["get", "_fillColor"] as unknown as string,
      "circle-opacity": ["get", "_fillOpacity"] as unknown as number,
      "circle-stroke-color": ["get", "_strokeColor"] as unknown as string,
      "circle-stroke-width": hoverAware("_strokeWidth", "_hoverStrokeWidth") as unknown as number,
      "circle-stroke-opacity": ["get", "_strokeOpacity"] as unknown as number,
    },
    filter: ["==", ["get", "_shape"], "circle"] as unknown as boolean,
  };
  // Every other shape: the same fill and outline, from a distance-field image
  // (registerShapeImages) tinted per feature. Radius as the circle's, the
  // outline outside it as the circle's stroke is.
  const shapeLayerStyle = {
    id: `occ-shapes-${panelId}`,
    type: "symbol" as const,
    filter: ["!=", ["get", "_shape"], "circle"] as unknown as boolean,
    layout: {
      "icon-image": ["concat", SHAPE_IMAGE_PREFIX, ["get", "_shape"]] as unknown as string,
      "icon-size": ["/", hoverAware("_radius", "_hoverRadius"), SHAPE_RADIUS] as unknown as number,
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
    },
    paint: {
      "icon-color": ["get", "_fillColor"] as unknown as string,
      "icon-opacity": ["max", ["get", "_fillOpacity"], ["get", "_strokeOpacity"]] as unknown as number,
      "icon-halo-color": ["get", "_strokeColor"] as unknown as string,
      "icon-halo-width": hoverAware("_strokeWidth", "_hoverStrokeWidth") as unknown as number,
    },
  };

  return (
    <>
      {/* POWO / IUCN native-range overlays — shade the countries each
          source considers native, purely informational (independent of
          the "Native range only" occurrence filter). Distinct colors
          since both can be shown at once to compare them directly. */}
      {showPowoRangeOverlay && powoRangeGeoJson && (
        <Source id={`powo-range-${panelId}`} type="geojson" data={powoRangeGeoJson}>
          <Layer
            id={`powo-range-fill-${panelId}`}
            beforeId={slotId("ranges", panelId)}
            type="fill"
            paint={{ "fill-color": "#3b82f6", "fill-opacity": 0.25 }}
          />
          <Layer
            id={`powo-range-line-${panelId}`}
            beforeId={slotId("ranges", panelId)}
            type="line"
            paint={{ "line-color": "#2563eb", "line-width": 1 }}
          />
        </Source>
      )}
      {showIucnRangeOverlay && iucnRangeGeoJson && (
        <Source id={`iucn-range-${panelId}`} type="geojson" data={iucnRangeGeoJson}>
          <Layer
            id={`iucn-range-fill-${panelId}`}
            beforeId={slotId("ranges", panelId)}
            type="fill"
            paint={{ "fill-color": "#f59e0b", "fill-opacity": 0.25 }}
          />
          <Layer
            id={`iucn-range-line-${panelId}`}
            beforeId={slotId("ranges", panelId)}
            type="line"
            paint={{ "line-color": "#d97706", "line-width": 1 }}
          />
        </Source>
      )}
      {/* Each record's GPS uncertainty, to scale, under the dot it
          belongs to — the ground the record actually claims rather than
          the pixel it is drawn at. Outline only, no fill: the basemap
          inside the ring is the whole question being asked of it (is
          that 35km of ocean or of forest?), and a wash over it — times
          however many rings overlap there — is exactly the thing you
          need to keep reading. Two layers, because a single dark ring
          disappears into the satellite basemap: a white casing, and the
          dashed ring itself. Dashed, like every other radius on this map
          (the nearby search, the assessor's own georeferences), so it
          reads as a stated tolerance and not as a mapped boundary. */}
      {showGbif && showUncertainty && (
        <Source
          id={`uncertainty-rings-${panelId}`}
          type="geojson"
          data={uncertaintyRingsFor(panelOccurrences)}
        >
          <Layer
            id={`uncertainty-casing-${panelId}`}
            beforeId={slotId("uncertainty", panelId)}
            type="line"
            paint={{ "line-color": "#ffffff", "line-width": 3, "line-opacity": 0.5 }}
          />
          <Layer
            id={`uncertainty-line-${panelId}`}
            beforeId={slotId("uncertainty", panelId)}
            type="line"
            paint={{
              "line-color": UNCERTAINTY_RING_COLOR,
              "line-width": 1.25,
              "line-opacity": 0.8,
              "line-dasharray": [3, 2],
            }}
          />
        </Source>
      )}
      <AllRecordsLayer panelId={panelId} tiles={showAllRecords ? allRecordsTiles : null} onImagery={onImagery} loaded={loadedForTiles} />
      {/* Occurrence circles (GeoJSON source + circle layer) */}
      {showGbif && (
        <Source id={`occurrences-${panelId}`} type="geojson" data={styledGeoJson}>
          <Layer {...circleLayerStyle} beforeId={slotId("records", panelId)} />
          <Layer {...shapeLayerStyle} beforeId={slotId("records", panelId)} />
        </Source>
      )}
      {/* Related CoL species, uncounted: the rest of the species a
          part-of name is filed under, and species CoL split from this
          one. Hollow and grey, a shape each, under the species' own
          records. They open a record panel like any other, but the
          list and the point file never hold them. */}
      {showGbif && showContext && contextShown.length > 0 && (
        <Source id={`occ-context-${panelId}`} type="geojson" data={contextGeoJson}>
          <Layer
            id={`occ-context-shapes-${panelId}`}
            type="symbol"
            beforeId={`occ-circles-${panelId}`}
            layout={{
              "icon-image": ["concat", HOLLOW_IMAGE_PREFIX, ["get", "_shape"]] as unknown as string,
              "icon-size": 0.9,
              "icon-allow-overlap": true,
              "icon-ignore-placement": true,
            }}
            paint={{ "icon-color": "#52525b", "icon-opacity": 0.85 }}
          />
        </Source>
      )}
    </>
  );
}
