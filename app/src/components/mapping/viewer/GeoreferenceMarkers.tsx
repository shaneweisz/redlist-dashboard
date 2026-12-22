"use client";

import { type OccurrenceFeature } from "@/lib/mapping/occurrence-types";
import { Layer, MapLibreMarker, Source } from "../map-gl";
import { slotId } from "../overlays/layer-slots";
import { type Georeference } from "@/lib/mapping/georeferences";
import GeoreferenceMarkerDot from "./GeoreferenceMarkerDot";
import type { AssessorActionsState } from "@/hooks/mapping/useAssessorActions";
import type { LayerTogglesState } from "@/hooks/mapping/useLayerToggles";
import type { RecordHoverState } from "@/hooks/mapping/useRecordHover";

/**
 * The assessor's own georeferences: a draggable marker each, and their
 * uncertainty circles.
 */
export default function GeoreferenceMarkers({
  visibleGeoreferences,
  panelId,
  georeferenceCirclesGeoJson,
  handleMarkerHover,
  handleHoverRow,
  layers,
  actions,
  hover,
}: {
  visibleGeoreferences: Georeference[];
  panelId: string;
  georeferenceCirclesGeoJson: GeoJSON.FeatureCollection;
  handleMarkerHover: (gbifID: number) => void;
  handleHoverRow: (feature: OccurrenceFeature | null) => void;
  layers: LayerTogglesState;
  actions: AssessorActionsState;
  hover: RecordHoverState;
}) {
  const {
    drawMyGeoreferences,
  } = layers;
  const {
    handleGeoreferenceDragged,
  } = actions;
  const {
    hoveredFeature,
    pinTooltip,
  } = hover;
  return (
    <>
      {/* The assessor's own georeferences — drawn above the GBIF points
          in a colour used nowhere else, with the uncertainty radius to
          scale. They are never merged into the GBIF layer or into any
          GBIF count: one person's reading of a locality description
          shouldn't become indistinguishable from a published record. */}
      {drawMyGeoreferences && visibleGeoreferences.length > 0 && (
        <>
          <Source id={`georef-circles-${panelId}`} type="geojson" data={georeferenceCirclesGeoJson}>
            <Layer
              id={`georef-circle-fill-${panelId}`}
              beforeId={slotId("georeferences", panelId)}
              type="fill"
              paint={{ "fill-color": "#7c3aed", "fill-opacity": 0.12 }}
            />
            <Layer
              id={`georef-circle-line-${panelId}`}
              beforeId={slotId("georeferences", panelId)}
              type="line"
              paint={{ "line-color": "#7c3aed", "line-width": 1, "line-dasharray": [2, 2] }}
            />
          </Source>
          {visibleGeoreferences.map((g) => (
            <MapLibreMarker
              key={g.gbifID}
              longitude={g.decimalLongitude}
              latitude={g.decimalLatitude}
              anchor="center"
              draggable
              onDragEnd={(e) => handleGeoreferenceDragged(g.gbifID, e.lngLat.lat, e.lngLat.lng)}
            >
              {/* Clicking opens the record on GBIF, as clicking any
                  other point on this map does — your own point is
                  still a GBIF record, and behaving differently from
                  its neighbours is its own small trap. Correcting the
                  position is dragging it, or the tooltip's own edit. */}
              <GeoreferenceMarkerDot
                hovered={hoveredFeature?.properties.gbifID === g.gbifID}
                onClick={() => {
                  handleMarkerHover(g.gbifID);
                  pinTooltip();
                }}
                onEnter={() => handleMarkerHover(g.gbifID)}
                onLeave={() => handleHoverRow(null)}
              />
            </MapLibreMarker>
          ))}
        </>
      )}
    </>
  );
}
