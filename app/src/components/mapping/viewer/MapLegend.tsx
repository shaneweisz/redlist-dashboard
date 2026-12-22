"use client";

import LegendRow from "./LegendRow";
import { dateToColor } from "@/lib/mapping/occurrence-style";
import { BASIS_OF_RECORD } from "@/lib/mapping/record-filter";
import { POINT_FILE_COLOR } from "@/lib/mapping/iucn-point-file";
import { ALL_RECORDS_COLOR } from "../AllRecordsLayer";
import { type PinnedPlace } from "@/lib/mapping/geocode";
import LegendNearbySpecies from "./LegendNearbySpecies";
import LegendTaxonGroups from "./LegendTaxonGroups";
import type { NearbySearchesState } from "@/hooks/mapping/useNearbySearches";
import type { NearbyOnMapState } from "@/hooks/mapping/useNearbyOnMap";
import type { OccurrenceDataState } from "@/hooks/mapping/useOccurrenceData";
import type { PointFileState } from "@/hooks/mapping/usePointFile";
import type { LayerTogglesState } from "@/hooks/mapping/useLayerToggles";
import type { LegendState } from "@/hooks/mapping/useLegend";
import type { DrawnRecordsState } from "@/hooks/mapping/useDrawnRecords";
import type { RecordCountsState } from "@/hooks/mapping/useRecordCounts";
import type { RecordStyleState } from "@/hooks/mapping/useRecordStyle";
import type { RecordFilterState } from "@/hooks/mapping/useRecordFilters";
import type { RecordTypeBreakdown } from "@/hooks/mapping/useRecordBreakdown";

/**
 * The legend in the map's bottom-left corner, which is also where each layer
 * is switched on and off: GBIF's records and their colour ramp, the names
 * counted and the related species not counted, the assessor's own layers, and
 * the species drawn by a nearby search.
 *
 * These are the species' own data (GBIF's points, the assessor's own
 * coordinates, an uploaded point file) and switching between them is the
 * actual work, done while looking at the map. They used to sit in Overlays
 * alongside protected areas and habitat classes, which made them one more
 * piece of context when they are the subject.
 */
export default function MapLegend({
  inSplitPanel,
  fullscreen,
  scientificName,
  assessmentYear,
  assessmentDate,
  breakdown,
  pinnedPlaces,
  onExplainCount,
  legend,
  drawn,
  loaded,
  recordStyle,
  recordFilters,
  toggles,
  pointFileState,
  data,
  nearby,
  nearbyOnMap,
}: {
  /** One of split view's two maps, which leaves the date colouring to the split itself. */
  inSplitPanel: boolean;
  fullscreen: boolean;
  scientificName: string | undefined;
  assessmentYear: number | null | undefined;
  assessmentDate: string | null | undefined;
  breakdown: RecordTypeBreakdown | null;
  pinnedPlaces: PinnedPlace[];
  onExplainCount: (() => void) | undefined;
  legend: LegendState;
  drawn: DrawnRecordsState;
  loaded: RecordCountsState;
  recordStyle: RecordStyleState;
  recordFilters: RecordFilterState;
  toggles: LayerTogglesState;
  pointFileState: PointFileState;
  data: OccurrenceDataState;
  nearby: NearbySearchesState;
  nearbyOnMap: NearbyOnMapState;
}) {
  const { legendRef, legendOpen, legendSize, startLegendResize, toggleLegend } = legend;
  const {
    visibleGeoreferences,
    mappedPositionedCount,
    struckOutCount,
  } = drawn;
  const { isFullSample, allRecordsTiles, tileDates, loadedForTiles } = loaded;
  const { minDateNum, minDateLabel, maxDateNum, maxDateLabel } = recordStyle;
  const { checkedTypes } = recordFilters;
  const {
    showMyGeoreferences,
    setShowMyGeoreferences,
    showPins,
    setShowPins,
    showPointFile,
    setShowPointFile,
    showGbif,
    setShowGbif,
    colorByDate,
    setColorByDate,
    showAllRecords,
    setAllRecordsFailed,
    setShowAllRecords,
    allRecordsFailed,
    showExcludedOnMap,
    setShowExcludedOnMap,
  } = toggles;
  const { pointFile } = pointFileState;
  return (
    // Wide enough for the GBIF row to carry its name, its colour ramp and its
    // count on one line, which is what that row is: one layer, described.
    // Rolled up it shrinks to its own title, since the point of rolling it up
    // is the corner of the map it was standing on. Open, it can be dragged
    // bigger from any corner — a species with six neighbours drawn and every
    // overlay on has more rows than 16rem of a map's corner will hold.
    <div
      ref={legendRef}
      className={`group/legend relative flex flex-col bg-white dark:bg-zinc-800 rounded-lg shadow-md border border-zinc-200 dark:border-zinc-700 py-1 ${
        legendOpen ? (legendSize ? "max-w-full" : "w-64 max-w-full") : "w-auto"
      }`}
      style={legendOpen && legendSize ? { width: legendSize.w, height: legendSize.h } : undefined}
    >
      {/* One grip per corner. The panel is pinned to the map's bottom-left, so
          what actually moves is its top and right edges — but a reader reaches
          for whichever corner is nearest, and a panel that only answered to one
          of them read as not resizable at all. */}
      {legendOpen &&
        (["nw", "ne", "sw", "se"] as const).map((corner) => (
          <span
            key={corner}
            onPointerDown={(e) => startLegendResize(e, corner)}
            title="Drag to resize the legend"
            className={`absolute z-10 h-3 w-3 opacity-0 group-hover/legend:opacity-100 ${
              corner === "nw"
                ? "left-0 top-0 cursor-nwse-resize"
                : corner === "ne"
                  ? "right-0 top-0 cursor-nesw-resize"
                  : corner === "sw"
                    ? "bottom-0 left-0 cursor-nesw-resize"
                    : "bottom-0 right-0 cursor-nwse-resize"
            }`}
          >
            <span className="absolute inset-[3px] rounded-sm border-zinc-400 dark:border-zinc-500" style={{
              borderTopWidth: corner.startsWith("n") ? 1.5 : 0,
              borderBottomWidth: corner.startsWith("s") ? 1.5 : 0,
              borderLeftWidth: corner.endsWith("w") ? 1.5 : 0,
              borderRightWidth: corner.endsWith("e") ? 1.5 : 0,
            }} />
          </span>
        ))}
      {/* The title is the switch. A legend is read once and then in the way —
          it sits over the bottom-left of the map, which on a species with a
          coastal range is where the records are — and every other panel on
          this map already rolls up from its own heading. */}
      <button
        onClick={toggleLegend}
        title={legendOpen ? "Roll the legend up" : "Show the legend"}
        aria-expanded={legendOpen}
        className="flex shrink-0 items-center gap-1 px-2 pb-0.5 text-[9px] uppercase tracking-wide text-zinc-400 hover:text-zinc-600 dark:text-zinc-500 dark:hover:text-zinc-300"
      >
        <svg
          className={`h-2.5 w-2.5 shrink-0 transition-transform ${legendOpen ? "rotate-90" : ""}`}
          fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
        </svg>
        Legend
      </button>
      {legendOpen && (
      <div className={legendSize ? "min-h-0 flex-1 overflow-y-auto" : "contents"}>
      {/* The assessor's own layers first, GBIF's last. These are the ones you
          are deciding about; GBIF's points are the ground they're decided
          against, and they carry the most explanation, so they anchor the
          bottom rather than pushing everything else down. */}
      {fullscreen && visibleGeoreferences.length > 0 && (
        <LegendRow
          checked={showMyGeoreferences}
          onToggle={() => setShowMyGeoreferences((v) => !v)}
          accent="accent-violet-600"
          // The colour the markers are actually drawn in.
          mark={<span className="w-2.5 h-2.5 rounded-full shrink-0 border-[1.5px] border-white shadow-sm" style={{ background: "#7c3aed" }} />}
          name="Your georeferences"
          count={visibleGeoreferences.length}
        />
      )}
      {pinnedPlaces.length > 0 && (
        <LegendRow
          checked={showPins}
          onToggle={() => setShowPins((v) => !v)}
          accent="accent-zinc-700"
          // The glyph they're drawn as.
          mark={
            <svg className="w-3 h-3 shrink-0 text-zinc-900 dark:text-zinc-200" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5A2.5 2.5 0 1 1 12 6a2.5 2.5 0 0 1 0 5.5z" />
            </svg>
          }
          name="Pinned localities"
          count={pinnedPlaces.length}
        />
      )}
      {fullscreen && pointFile && (
        <LegendRow
          checked={showPointFile}
          onToggle={() => setShowPointFile((v) => !v)}
          accent="accent-blue-600"
          // The shape they're drawn in.
          mark={<span className="w-2 h-2 rotate-45 shrink-0" style={{ background: POINT_FILE_COLOR }} />}
          name="Imported records"
          nameTitle={pointFile.fileName}
          count={pointFile.points.length}
        />
      )}
      <label className="flex items-center gap-1.5 px-2 py-0.5 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer text-[11px]">
        <input
          type="checkbox"
          checked={showGbif}
          onChange={() => setShowGbif((v) => !v)}
          className="w-3 h-3 rounded accent-blue-500 shrink-0"
        />
        {/* One circle, in the green the recent end of the scale draws — the
            points themselves run a ramp, and the ramp is on the right of this
            row where there is room to label both ends. This is here so every
            row in the panel is led by the thing it draws. */}
        <span
          className="w-2.5 h-2.5 rounded-full shrink-0"
          style={{ background: "#4ade80", border: "1.5px solid #16a34a" }}
        />
        {/* "GBIF" on both of its rows: an imported file and the assessor's own
            points can be listed under them. */}
        <span
          title={isFullSample ? undefined : "The GBIF records loaded so far, human observations first. Click a dot for its details."}
          className="shrink-0 text-zinc-700 dark:text-zinc-200"
        >
          {isFullSample ? "GBIF records" : "GBIF: loaded"}
        </span>
        {/* How the points are coloured, as one switch on the row it colours.
            It was a menu, with the split view in it: drawn inside the corner
            stack, which scrolls, the menu was cut off and neither entry could
            be reached. The split view is a button in the toolbar now. */}
        {!inSplitPanel && assessmentYear && (
          <button
            type="button"
            data-colour-by-date
            aria-pressed={colorByDate}
            onClick={(e) => {
              // Inside the row's <label>, so a plain click would land on the
              // checkbox and take the layer off the map.
              e.preventDefault();
              e.stopPropagation();
              setColorByDate(!colorByDate);
            }}
            title={colorByDate ? "Coloured by date. Click to colour by before and after the assessment" : "Coloured by before and after the assessment. Click to colour by date"}
            aria-label="Colour the points by date"
            className={`block shrink-0 rounded p-0.5 ${colorByDate ? "text-blue-600 dark:text-blue-400" : "text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"}`}
          >
            <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 3a9 9 0 100 18c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1.1.9-2 2-2h2.4c2 0 3.6-1.6 3.6-3.6C21 6.5 17 3 12 3z" />
              <circle cx="7.5" cy="11.5" r="1" fill="currentColor" stroke="none" />
              <circle cx="10.5" cy="7.5" r="1" fill="currentColor" stroke="none" />
              <circle cx="15" cy="7.5" r="1" fill="currentColor" stroke="none" />
            </svg>
          </button>
        )}
        {/* The colour key on the same row as the name it belongs to, which is
            what the panel was widened for. */}
        {showGbif && !inSplitPanel && colorByDate && (
          <span className="flex items-center gap-0.5 min-w-0 text-[9px] tabular-nums text-zinc-400">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ background: dateToColor(minDateNum).fill, border: `1.5px solid ${dateToColor(minDateNum).stroke}` }}
            />
            {minDateLabel}
            <span>→</span>
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ background: dateToColor(maxDateNum).fill, border: `1.5px solid ${dateToColor(maxDateNum).stroke}` }}
            />
            {maxDateLabel}
          </span>
        )}
        <span className="ml-auto tabular-nums text-[10px] text-zinc-400">
          {(mappedPositionedCount - struckOutCount).toLocaleString()}
        </span>
      </label>
      {allRecordsTiles && (
        <label
          title="The GBIF records with coordinates that aren't loaded, except any GBIF flags as suspect. Each dot is a group of them, bigger for more, drawn at the group's middle: click one to load its records. Follows the Basis of Record and date filters, not the others."
          className="flex items-center gap-1.5 px-2 py-0.5 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer text-[11px]"
        >
          <input
            type="checkbox"
            checked={showAllRecords}
            onChange={() => {
              // Ticking it again asks for the tiles again, so the last failure is no longer news.
              setAllRecordsFailed(null);
              setShowAllRecords((v) => !v);
            }}
            className="w-3 h-3 rounded accent-cyan-500 shrink-0"
          />
          <span className="w-2.5 h-2.5 shrink-0 rounded-full" style={{ background: ALL_RECORDS_COLOR.onMap, opacity: 0.6 }} />
          <span className="text-zinc-700 dark:text-zinc-200">GBIF: not loaded yet</span>
          <span className="ml-auto tabular-nums text-[10px] text-zinc-400">
            {allRecordsFailed === allRecordsTiles && <span className="text-amber-600 dark:text-amber-400">some didn&apos;t load · </span>}
            {/* GBIF's totals are for every date. */}
            {breakdown && tileDates.from == null && tileDates.to == null && Math.max(0, BASIS_OF_RECORD.reduce((n, b) => n + (checkedTypes[b.key] ? breakdown[b.key] : 0), 0) - loadedForTiles.length).toLocaleString()}
          </span>
        </label>
      )}
      <LegendTaxonGroups
        scientificName={scientificName}
        onExplainCount={onExplainCount}
        drawn={drawn}
        toggles={toggles}
        data={data}
      />
        {/* Struck-out records get their own row rather than being folded into
          the one above: the count that matters is what's still counted, and
          the greyed points need a key of their own to be read as deliberate. */}
      {showGbif && struckOutCount > 0 && (
        <LegendRow
          checked={showExcludedOnMap}
          onToggle={() => setShowExcludedOnMap((v) => !v)}
          accent="accent-zinc-400"
          mark={
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0 border-[1.5px]"
              style={{ background: "transparent", borderColor: "#6b7280", opacity: 0.85 }}
            />
          }
          name="Excluded GBIF records"
          muted
          count={struckOutCount}
        />
      )}
      {/* What the GBIF points' colours mean, under the row that draws them —
          for every species, assessed or not.
          An assessed species used to have this in a bar of its own below the
          panel, which made two legends about one layer: the row that draws the
          points here, the key to their colours there. The colouring is a
          property of that row, so it belongs under it, and the toggle that
          switches between the two schemes belongs with the key it changes. */}
      {/* Only in the before/after scheme: the date ramp has its own key inline
          on the row above, where both ends can be labelled. */}
      {showGbif && !inSplitPanel && assessmentYear && !colorByDate && (
        <div className="px-2 pb-0.5 pl-6 text-[10px] text-zinc-500 dark:text-zinc-400">
<div className="flex flex-col gap-0.5">
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full shrink-0 bg-gray-400 border-[1.5px] border-gray-500" />
              ≤{assessmentDate?.split("T")[0] ?? assessmentYear}
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full shrink-0 bg-green-400 border-[1.5px] border-green-600" />
              After {assessmentDate?.split("T")[0] ?? assessmentYear}
            </span>
          </div>
        </div>
      )}
      <LegendNearbySpecies
        nearby={nearby}
        nearbyOnMap={nearbyOnMap}
      />
      </div>
      )}
    </div>
  );
}
