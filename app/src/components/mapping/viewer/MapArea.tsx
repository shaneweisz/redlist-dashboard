"use client";

import { hasPosition } from "@/lib/mapping/occurrence-style";
import { chartControlClass } from "@/components/redlist/chart-controls";
import { type OccurrenceFeature } from "@/lib/mapping/occurrence-types";
import type { OccurrenceDataState } from "@/hooks/mapping/useOccurrenceData";
import type { RangeMapLayersState } from "@/hooks/mapping/useRangeMapLayers";
import type { MapViewState } from "@/hooks/mapping/useMapView";
import type { DrawnRecordsState } from "@/hooks/mapping/useDrawnRecords";
import type { AssessmentSplitState } from "@/hooks/mapping/useAssessmentSplit";
import type { RecordCountsState } from "@/hooks/mapping/useRecordCounts";
import type { MapArea } from "@/lib/mapping/map-area";

/**
 * Where the map goes: one map, or in split view the date slider over two maps,
 * one for the records before the date and one for those after.
 */
export default function MapArea({
  fullscreen,
  mapHidden,
  splitPct,
  assessmentDate,
  loadInView,
  renderMapPanel,
  view,
  split,
  counts,
  data,
  drawn,
  rangeMap,
}: {
  fullscreen: boolean;
  mapHidden: boolean;
  splitPct: number;
  assessmentDate: string | null | undefined;
  loadInView: React.JSX.Element;
  renderMapPanel: (panelOccurrences: OccurrenceFeature[], panelBbox: [number, number, number, number] | null, label: string | null, panelId?: string) => React.JSX.Element;
  view: MapViewState;
  split: AssessmentSplitState;
  counts: RecordCountsState;
  data: OccurrenceDataState;
  drawn: DrawnRecordsState;
  rangeMap: RangeMapLayersState;
}) {
  const {
    splitView,
    splitDate,
    setSplitDate,
    setSplitView,
  } = view;
  const {
    sliderMaxDate,
    sliderMinDate,
    preAssessmentOccs,
    postAssessmentOccs,
    rangeCoverageStats,
  } = split;
  const {
    isFullSample,
    georeferencedTotal,
    georeferencedLoadedCount,
  } = counts;
  const {
    bbox,
  } = data;
  const {
    mappedOccurrences,
  } = drawn;
  const {
    showRange,
  } = rangeMap;
  return (
    
      <div
        className={`order-1 sm:order-none ${fullscreen && mapHidden ? "flex-none" : "flex-1"} min-w-0 flex flex-col gap-2${fullscreen ? " min-h-0" : ""}`}
        // Fullscreen shares its width (or height) with the record
        // panel: two thirds by default, and whatever the divider has been
        // dragged to after that. On the dashboard the panel sits below
        // the map, so the map keeps the whole row — a share of it left
        // dead space to the right of the canvas.
        style={fullscreen && !mapHidden ? { flex: `0 0 ${splitPct}%` } : undefined}
      >
          {splitView && splitDate ? (
            <div className={`@container flex flex-col gap-2${fullscreen ? " flex-1 min-h-0" : ""}`}>
              {/* Split view control bar */}
              <div className="flex flex-wrap items-center gap-2 px-2 py-1.5 bg-zinc-100 dark:bg-zinc-800 rounded-lg text-xs text-zinc-600 dark:text-zinc-300">
                <span className="font-medium">Split view</span>
                <span className="text-zinc-400">|</span>
                <span className="text-zinc-500 dark:text-zinc-400 whitespace-nowrap">Date: <span className="font-medium text-zinc-700 dark:text-zinc-200">{splitDate}</span></span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, Math.round((new Date(sliderMaxDate).getTime() - new Date(sliderMinDate).getTime()) / 86400000))}
                  value={Math.max(0, Math.round((new Date(splitDate).getTime() - new Date(sliderMinDate).getTime()) / 86400000))}
                  onChange={(e) => {
                    const days = parseInt(e.target.value, 10);
                    const d = new Date(sliderMinDate);
                    d.setDate(d.getDate() + days);
                    setSplitDate(d.toISOString().slice(0, 10));
                  }}
                  className="flex-1 min-w-[100px] h-2.5 sm:h-1.5 accent-blue-500"
                />
                {assessmentDate && splitDate !== assessmentDate.split("T")[0] && (
                  <button
                    onClick={() => setSplitDate(assessmentDate.split("T")[0])}
                    className={`whitespace-nowrap max-sm:px-2 max-sm:py-1 ${chartControlClass(false, "")}`}
                  >
                    Reset to assessment date
                  </button>
                )}
                {/* What is loaded, which the single map says above itself:
                    the two maps divide a sample, and one of them empty
                    may only mean its records are not loaded yet. */}
                <span className="whitespace-nowrap text-[11px] text-zinc-500 dark:text-zinc-400">
                  {isFullSample ? (
                    <>All {(georeferencedTotal ?? 0).toLocaleString()} records with coordinates</>
                  ) : (
                    <>Loaded {georeferencedLoadedCount.toLocaleString()} of {(georeferencedTotal ?? 0).toLocaleString()} with coordinates ·{" "}
                      {loadInView}</>
                  )}
                </span>
                <button
                  onClick={() => setSplitView(false)}
                  className="ml-auto p-1.5 sm:p-0.5 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 transition-colors"
                  title="Close split view"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
              {/* Side by side where each map has the width for it (the
                  container's, not the window's: in a pane the window
                  says nothing), one over the other where not. The
                  counts are of what each map draws. */}
              <div className={`flex flex-col @xl:flex-row gap-2${fullscreen ? " flex-1 min-h-0" : ""}`}>
                {renderMapPanel(preAssessmentOccs, bbox, `Before ${splitDate} (${preAssessmentOccs.filter(hasPosition).length.toLocaleString()})`, "before")}
                {renderMapPanel(postAssessmentOccs, bbox, `After ${splitDate} (${postAssessmentOccs.filter(hasPosition).length.toLocaleString()})`, "after")}
              </div>
            </div>
          ) : (
            renderMapPanel(mappedOccurrences, bbox, null)
          )}
          {/* In-range/out-of-range breakdown vs. the currently-visible IUCN
              range polygons — one table covering Total plus (when a split
              date is available — defaults to the assessment date, but
              tracks wherever the split view slider is dragged to) Before/
              After rows, regardless of whether split view is open.
              Auto-updates with every occurrence filter and every range
              category toggle. Rendered in-flow below the map(s) (not
              floated over them) — it collides with the bottom legend/
              toolbar row when floated, since that row can grow wide
              enough to reach the corner. */}
          {showRange && rangeCoverageStats && rangeCoverageStats.total.total > 0 && (
            <div className="w-full px-3 py-2 rounded-lg shadow-md bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-600 dark:text-zinc-300">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className="text-left font-medium text-zinc-700 dark:text-zinc-200 pr-3 pb-1 w-2/5">GBIF vs. range map</th>
                    <th className="text-right font-medium text-zinc-400 dark:text-zinc-500 px-2 pb-1 w-[15%]"># Total</th>
                    <th className="text-right font-medium text-zinc-400 dark:text-zinc-500 px-2 pb-1 w-[15%]"># In range</th>
                    <th className="text-right font-medium text-zinc-400 dark:text-zinc-500 px-2 pb-1 w-[15%]"># Out range</th>
                    <th className="text-right font-medium text-zinc-400 dark:text-zinc-500 pl-2 pb-1 w-[15%]">% In range</th>
                  </tr>
                </thead>
                <tbody>
                  {(
                    [
                      ["Total", rangeCoverageStats.total, true],
                      ...(rangeCoverageStats.before ? [[`Before ${splitDate}`, rangeCoverageStats.before, false] as const] : []),
                      ...(rangeCoverageStats.after ? [[`After ${splitDate}`, rangeCoverageStats.after, false] as const] : []),
                    ] as [string, { inRange: number; outRange: number; total: number }, boolean][]
                  ).map(([rowLabel, stats, isTotal]) => (
                    <tr
                      key={rowLabel}
                      className={
                        isTotal
                          ? "border-t border-b-2 border-zinc-200 dark:border-zinc-600 bg-zinc-50 dark:bg-zinc-900/40 font-semibold text-zinc-800 dark:text-zinc-100"
                          : "border-t border-zinc-100 dark:border-zinc-700"
                      }
                    >
                      <td className="text-left pr-3 py-1">{rowLabel}</td>
                      <td className="text-right px-2 py-1">{stats.total.toLocaleString()}</td>
                      <td className="text-right px-2 py-1">{stats.inRange.toLocaleString()}</td>
                      <td className="text-right px-2 py-1">{stats.outRange.toLocaleString()}</td>
                      <td className="text-right pl-2 py-1">
                        {stats.total > 0 ? `${Math.round((stats.inRange / stats.total) * 100)}%` : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </div>
    
  );
}
