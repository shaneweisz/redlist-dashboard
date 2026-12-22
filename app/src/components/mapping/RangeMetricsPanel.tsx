"use client";

import type { Dispatch, SetStateAction } from "react";
import { CHART_INPUT_CLASS } from "@/components/redlist/chart-controls";
import { CATEGORY_COLORS } from "@/config/taxa";
import { POINT_FILE_COLOR } from "@/lib/mapping/iucn-point-file";
import {
  b1Threshold,
  b2Threshold,
  formatAreaKm2,
  type AooResult,
  type EooResult,
  type rangeMetricPoints as buildRangeMetricPoints,
} from "@/lib/mapping/range-metrics";

/**
 * EOO and AOO, and the switch that turns them on.
 *
 * In the same column as the record layers, directly under them, because
 * that's what they measure: turn the point file off and the figures follow.
 * They sat bottom-left before, diagonally opposite the toggles that decide
 * what goes into them.
 *
 * @param rangeMetrics the figures, or null while switched off or with no points.
 * @param rangeMetricPoints the points they are measured over, and whose they are.
 * @param setToolsOpen closes the map's tools menu, which the switch sits in.
 */
export default function RangeMetricsPanel({
  loadingOccurrences,
  showRangeMetrics,
  setShowRangeMetrics,
  setToolsOpen,
  rangeMetrics,
  rangeMetricPoints,
  aooCellKm,
  setAooCellKm,
  aooCellOpen,
  setAooCellOpen,
  isFullSample,
  showAllRecords,
  allRecordsTiles,
}: {
  loadingOccurrences: boolean;
  showRangeMetrics: boolean;
  setShowRangeMetrics: Dispatch<SetStateAction<boolean>>;
  setToolsOpen: Dispatch<SetStateAction<boolean>>;
  rangeMetrics: { eoo: EooResult; aoo: AooResult; ownCount: number } | null;
  rangeMetricPoints: ReturnType<typeof buildRangeMetricPoints>;
  aooCellKm: number;
  setAooCellKm: Dispatch<SetStateAction<number>>;
  aooCellOpen: boolean;
  setAooCellOpen: Dispatch<SetStateAction<boolean>>;
  isFullSample: boolean;
  showAllRecords: boolean;
  allRecordsTiles: string | null;
}) {
  return (
    <>
    {/* EOO and AOO, laid out the way GeoCAT lays them out — the tool
        an assessor will be checking these numbers against. Its switch
        comes with it: the toggle used to live in the Overlays dropdown,
        two clicks away from the figures it governs.

        The badge is the threshold the area reaches, not a category.
        Criterion B also requires at least two of (a) severe
        fragmentation or few locations, (b) continuing decline, (c)
        extreme fluctuations, and none of those come from points on a
        map — so where GeoCAT shows a green LC, this shows nothing. */}
    {!loadingOccurrences && (
      <div className="text-[11px] text-zinc-700 dark:text-zinc-200">
        <button
          onClick={() => {
            setShowRangeMetrics((v) => !v);
            // Switching them off is the end of using them, so the menu folds
            // back to its button rather than sitting open over the map.
            if (showRangeMetrics) setToolsOpen(false);
          }}
          className={`flex items-center gap-1.5 w-full px-1.5 py-1 rounded-md text-[11px] leading-[14px] transition-colors ${
            showRangeMetrics
              ? "bg-blue-600 text-white"
              : "text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-700"
          }`}
          title={
            "Extent of occurrence (minimum convex polygon) and area of occupancy, computed from the record layers currently switched on \u2014 GeoCAT's method, so the two can be compared directly."
          }
        >
          <svg className="w-3 h-3 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 7l7-4 4 2 7-3v15l-7 3-4-2-7 3V7z" />
            <path strokeLinecap="round" strokeLinejoin="round" d="M10 3v15M14 5v15" />
          </svg>
          {showRangeMetrics ? "Hide EOO/AOO" : "Compute EOO/AOO"}
        </button>
        {rangeMetrics && (
          <div className="mt-2 space-y-2">
            {([
              {
                label: "Extent of Occurrence",
                areaKm2: rangeMetrics.eoo.areaKm2,
                threshold: b1Threshold(rangeMetrics.eoo.areaKm2),
                criterion: "B1",
              },
              {
                label: "Area of Occupancy",
                areaKm2: rangeMetrics.aoo.areaKm2,
                threshold: b2Threshold(rangeMetrics.aoo.areaKm2),
                criterion: "B2",
              },
            ] as const).map((metric) => (
              <div key={metric.label} className="flex items-start gap-2">
                <div className="flex-1 min-w-0">
                  <div className="text-zinc-500 dark:text-zinc-400">{metric.label}</div>
                  <div
                    className="font-semibold tabular-nums"
                    title={`${metric.areaKm2.toLocaleString(undefined, { maximumFractionDigits: 3 })} km\u00b2`}
                  >
                    {formatAreaKm2(metric.areaKm2)}
                  </div>
                </div>
                {metric.threshold && (
                  <span
                    className="shrink-0 w-7 h-7 rounded-full grid place-items-center text-[10px] font-bold text-white"
                    style={{ background: CATEGORY_COLORS[metric.threshold] }}
                    title={`Meets criterion ${metric.criterion}'s area threshold for ${metric.threshold}. On its own that is not a listing.`}
                  >
                    {metric.threshold}
                  </span>
                )}
              </div>
            ))}
            <div className="text-[10px] text-zinc-400 leading-snug">
              AOO based on user defined cell width ({aooCellKm} km),{" "}
              <button
                onClick={() => setAooCellOpen((v) => !v)}
                className="underline text-amber-600 dark:text-amber-500 hover:text-amber-700"
              >
                change
              </button>
              {aooCellOpen && (
                <span className="flex items-center gap-1 pt-1">
                  <input
                    type="number"
                    min={0.1}
                    step={0.5}
                    value={aooCellKm}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      if (Number.isFinite(next) && next > 0) setAooCellKm(next);
                    }}
                    className={`w-14 tabular-nums ${CHART_INPUT_CLASS}`}
                  />
                  <span>km</span>
                  {aooCellKm !== 2 && (
                    <button
                      onClick={() => setAooCellKm(2)}
                      className="underline hover:text-zinc-600 dark:hover:text-zinc-300"
                      title="2 km is the Red List standard \u2014 the only width comparable with a published assessment"
                    >
                      reset to 2 km
                    </button>
                  )}
                </span>
              )}
            </div>
            <div className="text-[10px] text-zinc-400 leading-snug">
              {rangeMetrics.aoo.cellCount.toLocaleString()} cells ·{" "}
              {rangeMetrics.eoo.pointCount.toLocaleString()} records
              {rangeMetricPoints.fromPointFile > 0 && (
                <span style={{ color: POINT_FILE_COLOR }}>
                  {" "}· {rangeMetricPoints.fromPointFile.toLocaleString()} imported
                </span>
              )}
              {rangeMetrics.ownCount > 0 && (
                <span className="text-violet-600 dark:text-violet-400">
                  {" "}· {rangeMetrics.ownCount.toLocaleString()} yours
                </span>
              )}
              {!isFullSample && <span className="text-amber-600 dark:text-amber-400"> · partial sample{showAllRecords && allRecordsTiles ? ", without the cyan dots" : ""}</span>}
            </div>
          </div>
        )}
        {showRangeMetrics && !rangeMetrics && (
          <div className="mt-1.5 text-[10px] text-zinc-400">
            No records on the map to measure.
          </div>
        )}
      </div>
    )}
    </>
  );
}
