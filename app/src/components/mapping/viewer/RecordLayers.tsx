"use client";

import { UNCERTAINTY_RING_COLOR } from "@/lib/mapping/occurrence-style";
import { type OccurrenceFeature } from "@/lib/mapping/occurrence-types";
import { HOLLOW_IMAGE_PREFIX } from "@/lib/mapping/occurrence-taxa-groups";
import { Layer, Source } from "../map-gl";
import { slotId } from "../overlays/layer-slots";
import AllRecordsLayer from "../AllRecordsLayer";
import type { NativeRangeState } from "@/hooks/mapping/useNativeRange";
import type { LayerTogglesState } from "@/hooks/mapping/useLayerToggles";
import type { ContextOccurrence } from "@/lib/mapping/occurrence-types";

/**
 * The records themselves as map layers: the native-range shading, GPS
 * uncertainty rings, every GBIF record as small dots, the loaded sample, and
 * the uncounted related species.
 */
export default function RecordLayers({
  panelId,
  uncertaintyRingsFor,
  panelOccurrences,
  allRecordsTiles,
  styledGeoJson,
  circleLayerStyle,
  shapeLayerStyle,
  contextShown,
  contextGeoJson,
  nativeRange,
  layers,
}: {
  panelId: string;
  uncertaintyRingsFor: (panelOccurrences: OccurrenceFeature[]) => GeoJSON.FeatureCollection;
  panelOccurrences: OccurrenceFeature[];
  allRecordsTiles: string | null;
  styledGeoJson: GeoJSON.FeatureCollection;
  circleLayerStyle: { id: string; type: "circle"; paint: { "circle-radius": number; "circle-color": string; "circle-opacity": number; "circle-stroke-color": string; "circle-stroke-width": number; "circle-stroke-opacity": number; }; filter: boolean; };
  shapeLayerStyle: { id: string; type: "symbol"; filter: boolean; layout: { "icon-image": string; "icon-size": number; "icon-allow-overlap": boolean; "icon-ignore-placement": boolean; }; paint: { "icon-color": string; "icon-opacity": number; "icon-halo-color": string; "icon-halo-width": number; }; };
  contextShown: ContextOccurrence[];
  contextGeoJson: GeoJSON.FeatureCollection;
  nativeRange: NativeRangeState;
  layers: LayerTogglesState;
}) {
  const {
    showPowoRangeOverlay,
    powoRangeGeoJson,
    showIucnRangeOverlay,
    iucnRangeGeoJson,
  } = nativeRange;
  const {
    showGbif,
    showUncertainty,
    showAllRecords,
    showContext,
  } = layers;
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
      <AllRecordsLayer panelId={panelId} tiles={showAllRecords ? allRecordsTiles : null} />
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
