"use client";

import RangeMetricsPanel from "../RangeMetricsPanel";
import { MapToolsMenu } from "./lazy";
import type { OccurrenceDataState } from "@/hooks/mapping/useOccurrenceData";
import type { RangeMetricsState } from "@/hooks/mapping/useRangeMetrics";
import type { LayerTogglesState } from "@/hooks/mapping/useLayerToggles";
import type { Dispatch, SetStateAction } from "react";

/**
 * The map's tools behind one cog (measure, uncertainty rings, EOO/AOO), and
 * the EOO/AOO panel they open.
 */
export default function MapToolsControl({
  panelId,
  splitView,
  toolsOpen,
  setToolsOpen,
  measure,
  setMeasure,
  uncertaintyNoteText,
  isFullSample,
  allRecordsTiles,
  layers,
  data,
  metrics,
}: {
  panelId: string;
  splitView: boolean;
  toolsOpen: boolean;
  setToolsOpen: Dispatch<SetStateAction<boolean>>;
  measure: [number, number][] | null;
  setMeasure: Dispatch<SetStateAction<[number, number][] | null>>;
  uncertaintyNoteText: string;
  isFullSample: boolean;
  allRecordsTiles: string | null;
  layers: LayerTogglesState;
  data: OccurrenceDataState;
  metrics: RangeMetricsState;
}) {
  const {
    showUncertainty,
    setShowUncertainty,
    showAllRecords,
  } = layers;
  const {
    loadingOccurrences,
  } = data;
  const {
    showRangeMetrics,
    setShowRangeMetrics,
    rangeMetrics,
    rangeMetricPoints,
    aooCellKm,
    setAooCellKm,
    aooCellOpen,
    setAooCellOpen,
  } = metrics;
  return (
    <>
      {/* The map's tools, behind one cog above its bottom-right
          controls: the EOO/AOO switch and its figures, measuring, and
          the GPS uncertainty rings. The first two were panels of their
          own in opposite corners, which is a lot of standing furniture
          for things used occasionally. */}
      {panelId === "main" || !splitView ? (
        <MapToolsMenu
          open={toolsOpen}
          onToggle={() => setToolsOpen((v) => !v)}
          measuring={!!measure}
          onMeasureToggle={() => setMeasure(measure ? null : [])}
          uncertainty={showUncertainty}
          onUncertaintyToggle={() => setShowUncertainty((v) => !v)}
          uncertaintyNote={uncertaintyNoteText}
        >
          <RangeMetricsPanel
            loadingOccurrences={loadingOccurrences}
            showRangeMetrics={showRangeMetrics}
            setShowRangeMetrics={setShowRangeMetrics}
            setToolsOpen={setToolsOpen}
            rangeMetrics={rangeMetrics}
            rangeMetricPoints={rangeMetricPoints}
            aooCellKm={aooCellKm}
            setAooCellKm={setAooCellKm}
            aooCellOpen={aooCellOpen}
            setAooCellOpen={setAooCellOpen}
            isFullSample={isFullSample}
            showAllRecords={showAllRecords}
            allRecordsTiles={allRecordsTiles}
          />
        </MapToolsMenu>
      ) : null}
    </>
  );
}
