"use client";

import { useMemo, useState } from "react";
import type { Georeference } from "@/lib/mapping/georeferences";
import type { PointFileImport } from "@/lib/mapping/iucn-point-file";
import type { OccurrenceFeature } from "@/lib/mapping/occurrence-types";
import { buildRangeMetricPoints, computeAoo, computeEoo } from "@/lib/mapping/range-metrics";

/**
 * EOO and AOO: whether they are switched on, the AOO cell width, the points
 * they are measured over, the figures, and the hull and grid for the map.
 *
 * @param includedOccurrences the records the filters allow, less those struck out by hand.
 * @param showGbif whether each record layer is drawn; the figures follow the layers.
 */
export function useRangeMetrics({
  includedOccurrences,
  georeferences,
  showGbif,
  drawMyGeoreferences,
  drawPointFile,
  pointFile,
}: {
  includedOccurrences: OccurrenceFeature[];
  georeferences: Record<number, Georeference>;
  showGbif: boolean;
  drawMyGeoreferences: boolean;
  drawPointFile: boolean;
  pointFile: PointFileImport | null;
}) {
  const [showRangeMetrics, setShowRangeMetrics] = useState(false);
  /**
   * The AOO grid's cell width, in kilometres.
   *
   * 2 km is the Red List standard (Guidelines §4.10) and the only width whose
   * result is comparable with a published assessment — but AOO is scale
   * dependent, so it's a parameter of the measurement rather than a constant,
   * and GeoCAT lets an assessor set it. Changing it is deliberately a step
   * away from the default rather than a field sitting open.
   */
  const [aooCellKm, setAooCellKm] = useState(2);
  const [aooCellOpen, setAooCellOpen] = useState(false);

  /**
   * The points EOO and AOO are measured over: whichever record layers are
   * switched on.
   *
   * Following the layers rather than always using GBIF's is what makes the
   * figures checkable. Compared against GeoCAT on the same thirteen-point file
   * this read 839,266 km² and 32 km² where GeoCAT gave 839,580.502 and 48 —
   * not because the maths differed (fed the same points it agrees exactly) but
   * because the uploaded file was never among the points. Turning GBIF's
   * records off and leaving the point file on now reproduces GeoCAT.
   */
  const rangeMetricPoints = useMemo(
    () =>
      buildRangeMetricPoints({ includedOccurrences, georeferences, showGbif, drawMyGeoreferences, drawPointFile, pointFile }),
    [includedOccurrences, georeferences, showGbif, drawMyGeoreferences, drawPointFile, pointFile]
  );

  /**
   * EOO and AOO over the records the assessor has actually kept.
   *
   * That's the difference from running the same numbers in GeoCAT: the
   * coordinate-cleaning checks, the hand-struck records and their reasons, the
   * native-range restriction, the date window and any georeferences the
   * assessor placed have all already been applied — which is what the
   * Guidelines ask for when using aggregated data (§12.1.12.1) and what nobody
   * wants to redo in a second tool.
   */
  const rangeMetrics = useMemo(() => {
    if (!showRangeMetrics || rangeMetricPoints.points.length === 0) return null;
    return {
      eoo: computeEoo(rangeMetricPoints.points),
      aoo: computeAoo(rangeMetricPoints.points, aooCellKm * 1000),
      ownCount: rangeMetricPoints.ownCount,
    };
  }, [showRangeMetrics, rangeMetricPoints, aooCellKm]);

  // The hull and the grid as the map's sources take them, built when the
  // figures change rather than on every render: written inline they were new
  // objects each time, and the AOO grid alone can be thousands of cells to
  // hand MapLibre again for a hover.
  const eooGeoJson = useMemo<GeoJSON.Feature | null>(
    () =>
      rangeMetrics?.eoo.hull ? { type: "Feature", properties: {}, geometry: rangeMetrics.eoo.hull } : null,
    [rangeMetrics]
  );
  const aooGeoJson = useMemo<GeoJSON.FeatureCollection | null>(
    () =>
      rangeMetrics && rangeMetrics.aoo.cells.length > 0
        ? {
            type: "FeatureCollection",
            features: rangeMetrics.aoo.cells.map((cell) => ({
              type: "Feature" as const,
              properties: {},
              geometry: cell,
            })),
          }
        : null,
    [rangeMetrics]
  );

  return {
    showRangeMetrics,
    setShowRangeMetrics,
    aooCellKm,
    setAooCellKm,
    aooCellOpen,
    setAooCellOpen,
    rangeMetricPoints,
    rangeMetrics,
    eooGeoJson,
    aooGeoJson,
  };
}

export type RangeMetricsState = ReturnType<typeof useRangeMetrics>;
