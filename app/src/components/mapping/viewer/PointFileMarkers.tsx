"use client";

import { POINT_FILE_COLOR } from "@/lib/mapping/iucn-point-file";
import { MapLibreMarker } from "../map-gl";
import { NearbyRingLayers } from "../NearbyLayers";
import type { NearbySearchesState } from "@/hooks/mapping/useNearbySearches";
import type { PointFileState } from "@/hooks/mapping/usePointFile";
import type { LayerTogglesState } from "@/hooks/mapping/useLayerToggles";

/**
 * The imported IUCN point file's points, as diamond markers.
 */
export default function PointFileMarkers({
  openPointFileRow,
  panelId,
  layers,
  pointFileState,
  nearby,
}: {
  openPointFileRow: (row: number, lng: number, lat: number, panelId: string) => void;
  panelId: string;
  layers: LayerTogglesState;
  pointFileState: PointFileState;
  nearby: NearbySearchesState;
}) {
  const {
    drawPointFile,
  } = layers;
  const {
    pointFileGeoJson,
  } = pointFileState;
  const {
    nearbySearches,
    nearbyRingsGeoJson,
  } = nearby;
  return (
    <>
      {/* The IUCN point file, when one is loaded — the assessment's
          delivered answer, in a colour of its own. Drawn above GBIF's
          points and below the assessor's, which is the order they were
          produced in. A hollow ring rather than a filled dot so a point
          sitting exactly on top of the record it came from still shows
          the record underneath it. */}
      {drawPointFile &&
        pointFileGeoJson.features.map((feature) => {
          const [lng, lat] = (feature.geometry as GeoJSON.Point).coordinates as [number, number];
          const row = Number(feature.properties?.row);
          return (
            <MapLibreMarker key={`pointfile-${row}`} longitude={lng} latitude={lat} anchor="center">
              <span
                onClick={() => openPointFileRow(row, lng, lat, panelId)}
                title={`Point ${row - 1} of the imported file`}
                style={{ background: POINT_FILE_COLOR }}
                className="block w-[9px] h-[9px] rotate-45 border-[1.5px] border-white shadow-sm cursor-pointer"
              />
            </MapLibreMarker>
          );
        })}
                      {/* The radius the nearby panel is describing, drawn to scale.
            Under the record layers rather than over them: it is the
            question's boundary, not a thing to read. */}
        {nearbySearches.length > 0 && (
          <NearbyRingLayers panelId={panelId} data={nearbyRingsGeoJson} />
        )}
    </>
  );
}
