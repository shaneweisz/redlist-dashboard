"use client";

import ListZoomControl from "@/components/mapping/ListZoomControl";
import { type OccurrenceFeature } from "@/lib/mapping/occurrence-types";
import { PointFileTable, OccurrenceListTable } from "./lazy";
import type { NativeRangeState } from "@/hooks/mapping/useNativeRange";
import type { NearbySearchesState } from "@/hooks/mapping/useNearbySearches";
import type { OccurrenceDataState } from "@/hooks/mapping/useOccurrenceData";
import type { PointFileState } from "@/hooks/mapping/usePointFile";
import type { AssessorActionsState } from "@/hooks/mapping/useAssessorActions";
import type { RecordHoverState } from "@/hooks/mapping/useRecordHover";
import type { AssessorEditsState } from "@/hooks/mapping/useAssessorEdits";
import type { DrawnRecordsState } from "@/hooks/mapping/useDrawnRecords";
import type { HoveredRecordState } from "@/hooks/mapping/useHoveredRecord";
import type { ListTabsState } from "@/hooks/mapping/useListTabs";
import type { Dispatch, RefObject, SetStateAction } from "react";

/**
 * The record pane beside (or under) the map: its tabs, the GBIF record list,
 * the records set aside, the imported point file's table, and a nearby
 * search's results.
 */
export default function RecordPane({
  listPanelRef,
  fullscreen,
  listHeightPx,
  setListTab,
  listTab,
  listZoom,
  setListZoom,
  NEARBY_PANEL,
  openRowMenu,
  listFooterTools,
  listFooterCount,
  handleListEdgeDown,
  handleListEdgeMove,
  handleListEdgeUp,
  handleListEdgeKeyDown,
  draggingListEdge,
  tabs,
  nearby,
  pointFileState,
  data,
  nativeRange,
  edits,
  actions,
  hover,
  shown,
  drawn,
}: {
  listPanelRef: RefObject<HTMLDivElement | null>;
  fullscreen: boolean;
  listHeightPx: number;
  setListTab: Dispatch<SetStateAction<string>>;
  listTab: string;
  listZoom: number;
  setListZoom: Dispatch<SetStateAction<number>>;
  NEARBY_PANEL: React.JSX.Element | null;
  openRowMenu: (feature: OccurrenceFeature, at: { x: number; y: number; }) => void;
  listFooterTools: React.JSX.Element;
  listFooterCount: React.JSX.Element | undefined;
  handleListEdgeDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  handleListEdgeMove: (e: React.PointerEvent<HTMLDivElement>) => void;
  handleListEdgeUp: (e: React.PointerEvent<HTMLDivElement>) => void;
  handleListEdgeKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  draggingListEdge: boolean;
  tabs: ListTabsState;
  nearby: NearbySearchesState;
  pointFileState: PointFileState;
  data: OccurrenceDataState;
  nativeRange: NativeRangeState;
  edits: AssessorEditsState;
  actions: AssessorActionsState;
  hover: RecordHoverState;
  shown: HoveredRecordState;
  drawn: DrawnRecordsState;
}) {
  const {
    listTabs,
    excludedOccurrences,
    countedOccurrences,
    focusRecord,
  } = tabs;
  const {
    setNearbyActiveId,
    closeNearbySearch,
  } = nearby;
  const {
    pointFile,
    pointFileComparison,
  } = pointFileState;
  const {
    loadingOccurrences,
    loadingMissing,
  } = data;
  const {
    isOutsideNativeRangeForList,
    nativeRangeSourceLabel,
  } = nativeRange;
  const {
    georeferences,
    notes: assessorNotes,
    dates: assessorDates,
    exclusions,
  } = edits;
  const {
    saveGeoreferenceInline,
    clearGeoreference,
    saveAssessorNote,
    saveAssessorDate,
    clearAssessorDate,
    duplicatesByPrimary,
    markDuplicates,
    setPendingExclusion,
    includeAgain,
  } = actions;
  const {
    hoveredFeature,
  } = hover;
  const {
    handleHoverRow,
  } = shown;
  const {
    excludedIds,
  } = drawn;
  return (
    
      <div
        ref={listPanelRef}
        className={
          fullscreen
            ? "order-3 sm:order-none flex flex-col gap-2 min-w-0 flex-1 min-h-0"
            : "order-3 sm:order-none flex w-full sm:basis-full flex-col gap-2 min-w-0"
        }
        style={fullscreen ? undefined : { height: listHeightPx }}
      >
          <div className="flex items-center gap-1 shrink-0 text-[11px] border-b border-zinc-200 dark:border-zinc-700">
            {/* The tabs scroll rather than wrap: several searches open at
                once outran the strip, and a second row of tabs would eat
                the list's height every time one was opened. The zoom
                control stays outside the scroller, where it can always be
                reached. */}
            <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
            {listTabs.map((tab) => (
              <button
                key={tab.key}
                onClick={() => {
                  setListTab(tab.key);
                  // A nearby tab is also which question the map is
                  // answering: its ring goes solid and its pin fills in.
                  if (tab.key.startsWith("nearby:")) setNearbyActiveId(tab.key.slice("nearby:".length));
                }}
                title={tab.title}
                className={`flex shrink-0 items-center gap-1.5 px-2 py-1 -mb-px border-b-2 max-w-[16rem] ${
                  listTab === tab.key
                    ? "border-zinc-800 dark:border-zinc-200 text-zinc-700 dark:text-zinc-200"
                    : "border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                }`}
              >
                {tab.dot && (
                  <span className="w-2 h-2 rotate-45 shrink-0" style={{ background: tab.dot }} />
                )}
                <span className="truncate">{tab.label}</span>
                {tab.key.startsWith("nearby:") ? (
                  // A question you asked can be put away from the tab
                  // that holds it, the way a browser closes one. The
                  // panel's own × does the same for the one on screen.
                  <span
                    role="button"
                    tabIndex={-1}
                    aria-label={`Close ${tab.label}`}
                    title="Close this search"
                    onClick={(e) => {
                      e.stopPropagation();
                      closeNearbySearch(tab.key.slice("nearby:".length));
                    }}
                    className="-mr-0.5 shrink-0 rounded p-0.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-700 dark:hover:text-zinc-300"
                  >
                    <svg className="h-2.5 w-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                      <path strokeLinecap="round" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </span>
                ) : (
                  <span className="tabular-nums text-[10px] text-zinc-400">{tab.count.toLocaleString()}</span>
                )}
              </button>
            ))}
            </div>
            <ListZoomControl zoom={listZoom} onChange={setListZoom} />
          </div>
          {listTab.startsWith("nearby:") ? (
            // In fullscreen the list column is the only place with room
            // for a second table, so the search takes a tab on it rather
            // than a third column squeezed beside the map.
            <div
              className="min-h-0 flex-1 overflow-hidden p-1"
              style={listZoom === 1 ? undefined : { zoom: listZoom }}
            >
              {NEARBY_PANEL}
            </div>
          ) : pointFile && pointFileComparison && listTab === "file" ? (
            <PointFileTable
              comparison={pointFileComparison}
              fileName={pointFile.fileName}
              extraColumns={pointFile.extraColumns}
              zoom={listZoom}
              fillHeight
            />
          ) : (
          <OccurrenceListTable
            occurrences={listTab === "excluded" ? excludedOccurrences : countedOccurrences}
            variant={listTab === "excluded" ? "excluded" : "records"}
            // Shown once, whole: rows arriving into a sorted table move the ones being read.
            loading={loadingOccurrences || loadingMissing}
            isOutsideNativeRange={isOutsideNativeRangeForList}
            nativeRangeSourceLabel={nativeRangeSourceLabel}
            georeferences={georeferences}
            onSaveGeoreference={saveGeoreferenceInline}
            onClearGeoreference={clearGeoreference}
            localityNotes={assessorNotes}
            onSaveLocalityNote={saveAssessorNote}
            hoveredGbifId={hoveredFeature?.properties.gbifID ?? null}
            onHoverRow={handleHoverRow}
            focusGbifId={focusRecord}
            dates={assessorDates}
            onSaveDate={saveAssessorDate}
            onClearDate={clearAssessorDate}
            duplicates={listTab === "gbif" ? duplicatesByPrimary : undefined}
            onMarkDuplicate={listTab === "gbif" ? markDuplicates : undefined}
            onRowContextMenu={openRowMenu}
            footerExtra={listFooterTools}
            footerCountExtra={listFooterCount}
            excludedIds={excludedIds}
            exclusions={exclusions}
            onExclude={setPendingExclusion}
            onInclude={includeAgain}
            zoom={listZoom}
            fillHeight
          />
          )}
          {/* The grip that grows the panel, along its own bottom edge.
              Only on the dashboard: fullscreen has the divider, and the
              panel there is bounded by the page rather than by a number. */}
          {!fullscreen && (
            <div
              role="separator"
              aria-orientation="horizontal"
              aria-label="Resize the record list"
              aria-valuenow={Math.round(listHeightPx)}
              aria-valuemin={160}
              aria-valuemax={1200}
              tabIndex={0}
              onPointerDown={handleListEdgeDown}
              onPointerMove={handleListEdgeMove}
              onPointerUp={handleListEdgeUp}
              onPointerCancel={handleListEdgeUp}
              onKeyDown={handleListEdgeKeyDown}
              title="Drag to make the list taller"
              className={`group -mt-1 flex h-3 w-full shrink-0 cursor-ns-resize touch-none items-center justify-center rounded ${
                draggingListEdge ? "bg-blue-100 dark:bg-blue-900/40" : "hover:bg-zinc-100 dark:hover:bg-zinc-800"
              } focus:outline-none focus-visible:ring-1 focus-visible:ring-blue-500`}
            >
              <div
                className={`h-0.5 w-10 rounded-full transition-colors ${
                  draggingListEdge
                    ? "bg-blue-500"
                    : "bg-zinc-300 dark:bg-zinc-600 group-hover:bg-zinc-400 dark:group-hover:bg-zinc-500"
                }`}
              />
            </div>
          )}
        </div>
    
  );
}
