"use client";

import Link from "next/link";
import { CHART_MENU_PANEL_CLASS, chartControlClass } from "@/components/redlist/chart-controls";
import BasisOfRecordMenu from "../filters/BasisOfRecordMenu";
import CoordinateCleaningMenu from "../filters/CoordinateCleaningMenu";
import DateRangeMenu from "../filters/DateRangeMenu";
import type { NativeRangeState } from "@/hooks/mapping/useNativeRange";
import type { OccurrenceDataState } from "@/hooks/mapping/useOccurrenceData";
import type { RecordFilterState } from "@/hooks/mapping/useRecordFilters";
import type { MapViewState } from "@/hooks/mapping/useMapView";
import type { AssessmentSplitState } from "@/hooks/mapping/useAssessmentSplit";
import type { RecordCountsState } from "@/hooks/mapping/useRecordCounts";
import type { Dispatch, RefObject, SetStateAction } from "react";

/**
 * The bar above the map: the record filters, the Overlays menu, split view,
 * and the way out of fullscreen.
 */
export default function ViewerToolbar({
  loadingBreakdown,
  taxonGroup,
  overlaysRef,
  setOverlaysOpen,
  overlaysOpen,
  overlayToggleValues,
  renderOverlayLayers,
  assessmentYear,
  assessmentDate,
  georefMessage,
  fullscreen,
  fullscreenLink,
  dashboardHref,
  recordFilters,
  split,
  counts,
  data,
  nativeRange,
  view,
}: {
  loadingBreakdown: boolean;
  taxonGroup: string | undefined;
  overlaysRef: RefObject<HTMLDivElement | null>;
  setOverlaysOpen: Dispatch<SetStateAction<boolean>>;
  overlaysOpen: boolean;
  overlayToggleValues: boolean[];
  renderOverlayLayers: () => React.JSX.Element;
  assessmentYear: number | null | undefined;
  assessmentDate: string | null | undefined;
  georefMessage: { kind: "ok" | "error"; text: string; } | null;
  fullscreen: boolean;
  fullscreenLink: boolean;
  dashboardHref: string;
  recordFilters: RecordFilterState;
  split: AssessmentSplitState;
  counts: RecordCountsState;
  data: OccurrenceDataState;
  nativeRange: NativeRangeState;
  view: MapViewState;
}) {
  const {
    pillDefs,
    sliderMinDate,
    sliderMaxDate,
    assessmentMarkers,
  } = split;
  const {
    isFullSample,
    nothingToMap,
  } = counts;
  const {
    loadingMoreCategory,
    loadMoreForCategory,
  } = data;
  const {
    hasNativeRangeData,
    hasBothNativeRangeSources,
    nativeRangeSource,
    setNativeRangeSource,
    loadingWcvpRange,
  } = nativeRange;
  const {
    splitView,
    splitDate,
    setSplitDate,
    setSplitView,
  } = view;
  return (
    
      <div className="@container p-2 bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800">
        {/* `relative` here is what the dropdowns anchor to below lg — see
            the `lg:relative` on each control's wrapper. */}
        <div className="relative flex flex-wrap items-center gap-2">
          {/* Basis of Record — dropdown checklist */}
          <BasisOfRecordMenu
            filters={recordFilters}
            loadingBreakdown={loadingBreakdown}
            pillDefs={pillDefs}
            isFullSample={isFullSample}
            loadingMoreCategory={loadingMoreCategory}
            loadMoreForCategory={loadMoreForCategory}
          />
          {/* Separator */}
          <div className="w-px h-5 bg-zinc-200 dark:bg-zinc-700 mx-0.5 hidden sm:block" />
          {/* Coordinate cleaning — dropdown: max GPS uncertainty + one checkbox per check */}
          <CoordinateCleaningMenu
            filters={recordFilters}
            hasNativeRangeData={hasNativeRangeData}
            hasBothNativeRangeSources={hasBothNativeRangeSources}
            nativeRangeSource={nativeRangeSource}
            setNativeRangeSource={setNativeRangeSource}
            loadingWcvpRange={loadingWcvpRange}
            taxonGroup={taxonGroup}
          />
          {/* Date range — client-side slider filtering the currently loaded sample
              to an eventDate window. The track spans whatever the filters above
              allow through (dateFilterableOccurrences), not the species' full GBIF
              history — the "Load N more" button next to the map's "Loaded X of Y"
              badge is what extends that span. GBIF's search API has no server-side
              date sort/filter of its own (see api/occurrences/route.ts), so this
              operates entirely on what's already been paged in. */}
          <DateRangeMenu
            filters={recordFilters}
            sliderMinDate={sliderMinDate}
            sliderMaxDate={sliderMaxDate}
            assessmentMarkers={assessmentMarkers}
          />
          {/* Overlays — context layers, back in the toolbar with the
              filters. On the map they were a panel covering the ground
              they describe, which on the dashboard's half-width map was a
              third of it. */}
          <div className="lg:relative" ref={overlaysRef}>
            <button
              onClick={() => setOverlaysOpen(!overlaysOpen)}
              aria-label="Overlays"
              className={`inline-flex items-center gap-1 ${chartControlClass(overlaysOpen, "bg-zinc-100 border-zinc-400 text-zinc-800 dark:bg-zinc-800 dark:border-zinc-500 dark:text-zinc-100")}`}
              title="Context layers: protected areas, tree cover loss, IUCN habitat types, terrestrial ecoregions, POWO/IUCN native countries, GBIF sampling effort"
            >
              <svg className="w-3.5 h-3.5 text-zinc-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 3l9 5-9 5-9-5 9-5z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 13l9 5 9-5" />
              </svg>
              <span className="hidden @lg:inline">Overlays</span>
              <span className="hidden @lg:inline text-[10px] text-zinc-400 tabular-nums">
                {overlayToggleValues.filter(Boolean).length} of {overlayToggleValues.length}
              </span>
              <svg className={`w-3 h-3 text-zinc-400 transition-transform ${overlaysOpen ? "rotate-180" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
              </svg>
            </button>
            {overlaysOpen && (
              <div className={`absolute left-0 right-0 lg:right-auto top-full mt-1 z-50 max-w-[calc(100vw-1.5rem)] ${CHART_MENU_PANEL_CLASS}`}>
                {renderOverlayLayers()}
              </div>
            )}
          </div>
          {/* Split view: two maps, the records before a date and after it
              (the assessment's, to start). A way of looking at the map,
              so it is here with the map's other controls, not in the
              legend's menu, where it was out of sight and out of reach. */}
          {assessmentYear && !nothingToMap && (
            <button
              type="button"
              data-split-view
              aria-pressed={splitView}
              aria-label="Split view"
              onClick={() => {
                if (!splitView && !splitDate && assessmentDate) setSplitDate(assessmentDate.split("T")[0]);
                setSplitView(!splitView);
              }}
              title="Two maps side by side: the records before a date and after it (the assessment's date, to start)"
              className={`inline-flex items-center gap-1 ${chartControlClass(splitView, "bg-zinc-100 border-zinc-400 text-zinc-800 dark:bg-zinc-800 dark:border-zinc-500 dark:text-zinc-100")}`}
            >
              <svg className="w-3.5 h-3.5 text-zinc-400" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
                <rect x="1" y="2" width="14" height="12" rx="1.5" />
                <line x1="8" y1="2" x2="8" y2="14" />
              </svg>
              <span className="hidden @lg:inline">Split view</span>
            </button>
          )}
          {/* Everything to the right of the filters: actions rather
              than filters, kept together so they don't scatter when
              some of them are hidden. */}
          <div className="ml-auto flex items-center gap-1.5 shrink-0">
                            <div className="flex items-center gap-1.5 shrink-0">
                {georefMessage && (
                  <span
                    className={`max-w-[11rem] truncate text-[10px] ${
                      georefMessage.kind === "ok"
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-red-600 dark:text-red-400"
                    }`}
                    title={georefMessage.text}
                  >
                    {georefMessage.text}
                  </span>
                )}

                {/* The editing tools — undo, redo, the point file and
                    the saved work — live in the record list's own footer
                    now, beside the table they act on. */}
            </div>
            {/* The map/list arrangement is chosen from the table's own
                footer, beside the column picker — it's a question about
                reading the table, and it belongs with the other one. */}
            {/* The way out of fullscreen, back to this species on the dashboard. */}
            {fullscreen && fullscreenLink && (
              <Link
                href={dashboardHref}
                title="Back to this species on the dashboard"
                className={`inline-flex items-center gap-1 shrink-0 ${chartControlClass(false, "")}`}
              >
                <svg className="w-3.5 h-3.5 text-zinc-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 4H6a2 2 0 00-2 2v3m0 6v3a2 2 0 002 2h3m6 0h3a2 2 0 002-2v-3m0-6V6a2 2 0 00-2-2h-3" />
                </svg>
                Exit fullscreen
              </Link>
            )}
          </div>
        </div>
      </div>
    
  );
}
