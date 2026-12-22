"use client";

import { dateToColor } from "@/lib/mapping/occurrence-style";
import { BASIS_OF_RECORD } from "@/lib/mapping/record-filter";
import { groupNote, OTHER_SHAPE, contextNote, type TaxonGroup } from "@/lib/mapping/occurrence-taxa-groups";
import { POINT_FILE_COLOR } from "@/lib/mapping/iucn-point-file";
import { nearbyLayerKey } from "@/hooks/mapping/useNearbySearches";
import { ALL_RECORDS_COLOR } from "../AllRecordsLayer";
import { type PinnedPlace } from "@/lib/mapping/geocode";
import { type Georeference } from "@/lib/mapping/georeferences";
import { contextLabel, ShapeGlyph } from "./shapes";
import type { NearbySearchesState } from "@/hooks/mapping/useNearbySearches";
import type { OccurrenceDataState } from "@/hooks/mapping/useOccurrenceData";
import type { PointFileState } from "@/hooks/mapping/usePointFile";
import type { LayerTogglesState } from "@/hooks/mapping/useLayerToggles";
import type { Dispatch, RefObject, SetStateAction } from "react";
import type { ContextOccurrence } from "@/lib/mapping/occurrence-types";
import type { ContextGroup } from "@/lib/mapping/occurrence-taxa-groups";
import type { RecordTypeBreakdown } from "@/hooks/mapping/useRecordBreakdown";
import type { RecordTypeKey } from "@/lib/mapping/record-filter";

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
  legendRef,
  legendOpen,
  legendSize,
  startLegendResize,
  setLegendOpen,
  fullscreen,
  visibleGeoreferences,
  pinnedPlaces,
  isFullSample,
  label,
  assessmentYear,
  minDateNum,
  minDateLabel,
  maxDateNum,
  maxDateLabel,
  mappedPositionedCount,
  struckOutCount,
  allRecordsTiles,
  breakdown,
  tileDates,
  checkedTypes,
  showTaxonGroups,
  onExplainCount,
  taxonGroupList,
  toggleTaxonGroups,
  drawnByGroup,
  otherTaxonGroups,
  hasContext,
  restOfName,
  contextShown,
  contextGroupList,
  scientificName,
  assessmentDate,
  setNearbyLegendOpen,
  nearbyLegendOpen,
  layers,
  pointFileState,
  data,
  nearby,
}: {
  legendRef: RefObject<HTMLDivElement | null>;
  legendOpen: boolean;
  legendSize: { w: number; h: number; } | null;
  startLegendResize: (e: React.PointerEvent<HTMLSpanElement>, corner: "nw" | "ne" | "sw" | "se") => void;
  setLegendOpen: Dispatch<SetStateAction<boolean>>;
  fullscreen: boolean;
  visibleGeoreferences: Georeference[];
  pinnedPlaces: PinnedPlace[];
  isFullSample: boolean;
  label: string | null;
  assessmentYear: number | null | undefined;
  minDateNum: number;
  minDateLabel: string;
  maxDateNum: number;
  maxDateLabel: string;
  mappedPositionedCount: number;
  struckOutCount: number;
  allRecordsTiles: string | null;
  breakdown: RecordTypeBreakdown | null;
  tileDates: { from: string | null; to: string | null; };
  checkedTypes: Record<RecordTypeKey, boolean>;
  showTaxonGroups: boolean;
  onExplainCount: (() => void) | undefined;
  taxonGroupList: TaxonGroup[];
  toggleTaxonGroups: (groups: TaxonGroup[]) => void;
  drawnByGroup: Map<string, number>;
  otherTaxonGroups: TaxonGroup[];
  hasContext: boolean;
  restOfName: string | null;
  contextShown: ContextOccurrence[];
  contextGroupList: ContextGroup[];
  scientificName: string | undefined;
  assessmentDate: string | null | undefined;
  setNearbyLegendOpen: Dispatch<SetStateAction<boolean>>;
  nearbyLegendOpen: boolean;
  layers: LayerTogglesState;
  pointFileState: PointFileState;
  data: OccurrenceDataState;
  nearby: NearbySearchesState;
}) {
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
    hiddenTaxonGroups,
    showContext,
    setShowContext,
    hiddenContextGroups,
    setHiddenContextGroups,
    showExcludedOnMap,
    setShowExcludedOnMap,
  } = layers;
  const { pointFile } = pointFileState;
  const { taxonTotals, countedTaxa, contextOccurrences, contextTotal, recordSetTotals } = data;
  const {
    nearbyActive,
    nearbyHidden,
    setNearbyHidden,
    nearbyColors,
    nearbyPoints,
    nearbyFailed,
    toggleNearbyPicked,
  } = nearby;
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
          onClick={() => setLegendOpen((v) => !v)}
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
          <label className="flex items-center gap-1.5 px-2 py-0.5 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer text-[11px]">
            <input
              type="checkbox"
              checked={showMyGeoreferences}
              onChange={() => setShowMyGeoreferences((v) => !v)}
              className="w-3 h-3 rounded accent-violet-600 shrink-0"
            />
            {/* The colour the markers are actually drawn in, so the row is a key
                rather than a label. */}
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0 border-[1.5px] border-white shadow-sm"
              style={{ background: "#7c3aed" }}
            />
            <span className="flex-1 min-w-0 text-zinc-700 dark:text-zinc-200 truncate">
              Your georeferences
            </span>
            <span className="tabular-nums text-[10px] text-zinc-400">
              {visibleGeoreferences.length.toLocaleString()}
            </span>
          </label>
        )}
        {pinnedPlaces.length > 0 && (
          <label className="flex items-center gap-1.5 px-2 py-0.5 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer text-[11px]">
            <input
              type="checkbox"
              checked={showPins}
              onChange={() => setShowPins((v) => !v)}
              className="w-3 h-3 rounded accent-zinc-700 shrink-0"
            />
            {/* The glyph they're drawn as, so the row names what's on the map. */}
            <svg className="w-3 h-3 shrink-0 text-zinc-900 dark:text-zinc-200" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5A2.5 2.5 0 1 1 12 6a2.5 2.5 0 0 1 0 5.5z" />
            </svg>
            <span className="flex-1 min-w-0 text-zinc-700 dark:text-zinc-200 truncate">
              Pinned localities
            </span>
            <span className="tabular-nums text-[10px] text-zinc-400">
              {pinnedPlaces.length.toLocaleString()}
            </span>
          </label>
        )}
        {fullscreen && pointFile && (
          <label className="flex items-center gap-1.5 px-2 py-0.5 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer text-[11px]">
            <input
              type="checkbox"
              checked={showPointFile}
              onChange={() => setShowPointFile((v) => !v)}
              className="w-3 h-3 rounded accent-blue-600 shrink-0"
            />
            {/* The shape they're drawn in, so the legend names what's on the
                map rather than what colour it is. */}
            <span className="w-2 h-2 rotate-45 shrink-0" style={{ background: POINT_FILE_COLOR }} />
            <span
              title={pointFile.fileName}
              className="flex-1 min-w-0 text-zinc-700 dark:text-zinc-200 truncate"
            >
              Imported records
            </span>
            <span className="tabular-nums text-[10px] text-zinc-400">
              {pointFile.points.length.toLocaleString()}
            </span>
          </label>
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
          {!label && assessmentYear && (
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
          {showGbif && !label && colorByDate && (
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
            title="Every GBIF record with coordinates, except any GBIF flags as suspect, grouped by area: the bigger the dot, the more records. A dot is the middle of its group, so its place is approximate until you zoom in. Follows the Basis of Record and date filters, not the others."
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
            <span className="w-2.5 h-2.5 shrink-0 rounded-full border border-cyan-950" style={{ background: ALL_RECORDS_COLOR }} />
            <span className="text-zinc-700 dark:text-zinc-200">GBIF: all, by area</span>
            <span className="ml-auto tabular-nums text-[10px] text-zinc-400">
              {allRecordsFailed === allRecordsTiles && <span className="text-amber-600 dark:text-amber-400">some didn&apos;t load · </span>}
              {/* GBIF's totals are for every date. */}
              {breakdown && tileDates.from == null && tileDates.to == null && BASIS_OF_RECORD.reduce((n, b) => n + (checkedTypes[b.key] ? breakdown[b.key] : 0), 0).toLocaleString()}
            </span>
          </label>
        )}
        {/* The names the records are filed under, where there is more than one:
            a shape each, what it is and why it counts, and a switch. The count is
            what the map draws; "of N" is GBIF's own total for a claimed taxon,
            because a sample of the whole says little about a small part of it. */}
        {showGbif && showTaxonGroups && (
          <div className="pl-6 pr-2 pb-0.5">
            <div className="pb-0.5 flex items-baseline justify-between gap-2">
              <span className="text-[9px] uppercase tracking-wide text-zinc-400">Filed in CoL under</span>
              {onExplainCount && (
                <button type="button" onClick={onExplainCount}
                  className="text-[10px] text-zinc-500 underline decoration-dotted underline-offset-2 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200">
                  How the count is made
                </button>
              )}
            </div>
            {taxonGroupList.filter((g) => !g.other).map((g) => {
              const total = g.taxonKey != null ? taxonTotals[g.taxonKey] : undefined;
              return (
                <label
                  key={g.key}
                  title={`${g.name}: ${groupNote(g)}`}
                  className="flex items-start gap-1.5 py-0.5 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer text-[11px] rounded"
                >
                  <input
                    type="checkbox"
                    checked={!hiddenTaxonGroups.has(g.key)}
                    onChange={() => toggleTaxonGroups([g])}
                    className="w-3 h-3 rounded accent-blue-500 shrink-0 mt-0.5"
                  />
                  <ShapeGlyph shape={g.shape} fill="#4ade80" stroke="#16a34a" className="mt-px" />
                  <span className="min-w-0 flex-1 text-zinc-700 dark:text-zinc-200">
                    <span className="italic">{g.name}</span>
                    <span className="text-zinc-400">
                      {" "}
                      {g.speciesName ? (
                        // The species it leads to in italics, like every name here.
                        <>{groupNote(g).split(g.speciesName)[0]}<span className="italic">{g.speciesName}</span>{groupNote(g).split(g.speciesName).slice(1).join(g.speciesName)}</>
                      ) : groupNote(g)}
                    </span>
                  </span>
                  <span className="shrink-0 tabular-nums text-[10px] text-zinc-400">
                    {(drawnByGroup.get(g.key) ?? 0).toLocaleString()}
                    {total != null && total >= 0 && <> of {total.toLocaleString()}</>}
                  </span>
                </label>
              );
            })}
            {/* Past the fifth name, one row and one shape: more shapes than a
                reader can hold send them back and forth to the legend. The
                names are in the tooltip, and each record's panel says its own. */}
            {otherTaxonGroups.length > 0 && (
              <label
                title={otherTaxonGroups.map((g) => `${g.name}: ${groupNote(g)}`).join("\n")}
                className="flex items-start gap-1.5 py-0.5 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer text-[11px] rounded"
              >
                <input
                  type="checkbox"
                  checked={otherTaxonGroups.some((g) => !hiddenTaxonGroups.has(g.key))}
                  onChange={() => toggleTaxonGroups(otherTaxonGroups)}
                  className="w-3 h-3 rounded accent-blue-500 shrink-0 mt-0.5"
                />
                <ShapeGlyph shape={OTHER_SHAPE} fill="#4ade80" stroke="#16a34a" className="mt-px" />
                <span className="min-w-0 flex-1 text-zinc-700 dark:text-zinc-200">
                  {otherTaxonGroups.length} other names
                  <span className="text-zinc-400"> (hover to list)</span>
                </span>
                <span className="shrink-0 tabular-nums text-[10px] text-zinc-400">
                  {otherTaxonGroups.reduce((n, g) => n + (drawnByGroup.get(g.key) ?? 0), 0).toLocaleString()}
                </span>
              </label>
            )}
            {hasContext && (
              <>
                <label
                  title="CoL species beside this one that its count doesn't take: the rest of the species its name is filed under, or species CoL split from it, which may need their own assessments. Drawn for context; never in the list or the point file."
                  className="flex items-start gap-1.5 py-0.5 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer text-[11px] rounded"
                >
                  <input
                    type="checkbox"
                    checked={showContext}
                    onChange={() => setShowContext((v) => !v)}
                    className="w-3 h-3 rounded accent-zinc-500 shrink-0 mt-0.5"
                  />
                  <ShapeGlyph shape="circle" fill="none" stroke="#52525b" className="mt-px" />
                  <span className="min-w-0 flex-1 text-zinc-500 dark:text-zinc-400">
                    {contextLabel(countedTaxa?.context ?? [], restOfName)}
                  </span>
                  <span className="shrink-0 tabular-nums text-[10px] text-zinc-400">
                    {showContext ? (contextOccurrences ? <>{contextShown.length.toLocaleString()}{contextTotal != null && <> of {Math.max(0, contextTotal - ((countedTaxa?.context ?? []).some((c) => c.why === "rest") ? recordSetTotals?.mapped ?? 0 : 0)).toLocaleString()}</>}</> : (
                      <svg className="w-3 h-3 animate-spin text-zinc-400" fill="none" viewBox="0 0 24 24" aria-label="Loading">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                      </svg>
                    )) : ""}
                  </span>
                </label>
                {/* Once loaded, a row per species, with its hollow shape. */}
                {showContext && contextGroupList.length > 0 && contextGroupList.map((g) => (
                  <label
                    key={g.key}
                    title={`${g.name}: ${contextNote(g.why, scientificName)}`}
                    className="flex items-start gap-1.5 py-0.5 pl-4 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer text-[11px] rounded"
                  >
                    <input
                      type="checkbox"
                      checked={!hiddenContextGroups.has(g.key)}
                      onChange={() =>
                        setHiddenContextGroups((prev) => {
                          const next = new Set(prev);
                          if (next.has(g.key)) next.delete(g.key);
                          else next.add(g.key);
                          return next;
                        })
                      }
                      className="w-3 h-3 rounded accent-zinc-500 shrink-0 mt-0.5"
                    />
                    <ShapeGlyph shape={g.shape} fill="none" stroke="#52525b" className="mt-px" />
                    <span className="min-w-0 flex-1 text-zinc-500 dark:text-zinc-400">
                      <span className="italic">{g.name}</span>
                      {g.why === "split" ? " split from it in CoL" : g.why === "rest" ? ", the rest of the species" : ""}
                    </span>
                    <span className="shrink-0 tabular-nums text-[10px] text-zinc-400">{g.loaded.toLocaleString()}</span>
                  </label>
                ))}
              </>
            )}
          </div>
        )}
          {/* Struck-out records get their own row rather than being folded into
            the one above: the count that matters is what's still counted, and
            the greyed points need a key of their own to be read as deliberate. */}
        {showGbif && struckOutCount > 0 && (
          <label className="flex items-center gap-1.5 px-2 py-0.5 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer text-[11px]">
            <input
              type="checkbox"
              checked={showExcludedOnMap}
              onChange={() => setShowExcludedOnMap((v) => !v)}
              className="w-3 h-3 rounded accent-zinc-400 shrink-0"
            />
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0 border-[1.5px]"
              style={{ background: "transparent", borderColor: "#6b7280", opacity: 0.85 }}
            />
            <span className="flex-1 min-w-0 text-zinc-500 dark:text-zinc-400 truncate">Excluded GBIF records</span>
            <span className="tabular-nums text-[10px] text-zinc-400">
              {struckOutCount.toLocaleString()}
            </span>
          </label>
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
        {showGbif && !label && assessmentYear && !colorByDate && (
          <div className="px-2 pb-0.5 pl-6 text-[10px] text-zinc-500 dark:text-zinc-400">
            {(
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
            )}
          </div>
        )}
        {/* The neighbours currently drawn — last, under GBIF's own points.
            Sitting above them it read as a heading over the whole legend, so
            "Records / Recorded nearby / <a species> / GBIF points" left it
            genuinely unclear which rows the heading spoke for. These are the
            outermost layer here — not this species, not this map's own data — so
            the bottom is where they belong. */}
        {nearbyActive && nearbyActive.picked.length > 0 && (
          <div className="px-2 pt-1 pb-0.5 border-t border-zinc-100 dark:border-zinc-700">
            {/* Rolled up when the list gets long: opening six neighbours puts six
                rows in a legend that also has to show the map's own layers. */}
            <button
              onClick={() => setNearbyLegendOpen((v) => !v)}
              className="flex w-full items-center gap-1 pb-0.5 text-[9px] uppercase tracking-wide text-zinc-400 hover:text-zinc-600 dark:text-zinc-500 dark:hover:text-zinc-300"
            >
              <svg
                className={`w-2.5 h-2.5 shrink-0 transition-transform ${nearbyLegendOpen ? "rotate-90" : ""}`}
                fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
              </svg>
              Other species nearby
              <span className="ml-auto tabular-nums">{nearbyActive.picked.length}</span>
            </button>
            {nearbyLegendOpen && nearbyActive.picked.map((p) => {
              const layer = nearbyLayerKey(nearbyActive, p.key);
              return (
              <label
                key={p.key}
                className="flex items-start gap-1.5 px-0 py-0.5 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer text-[11px] rounded"
              >
                <input
                  type="checkbox"
                  checked={!nearbyHidden.has(layer)}
                  onChange={() =>
                    setNearbyHidden((prev) => {
                      const next = new Set(prev);
                      if (next.has(layer)) next.delete(layer);
                      else next.add(layer);
                      return next;
                    })
                  }
                  className="w-3 h-3 rounded shrink-0 mt-0.5"
                  style={{ accentColor: nearbyColors[p.key] }}
                />
                <span
                  className="shrink-0 w-2 h-2 rounded-full border border-white mt-1"
                  style={{ backgroundColor: nearbyColors[p.key] }}
                />
                <span className="min-w-0 flex-1 text-zinc-700 dark:text-zinc-200">
                  <span className="italic">{p.name}</span>
                  {p.commonName && <span className="text-zinc-400"> ({p.commonName})</span>}
                </span>
                <span className="shrink-0 tabular-nums text-zinc-400">
                  {nearbyPoints[layer] ? nearbyPoints[layer].points.length : nearbyFailed.has(layer) ? "not loaded" : "…"}
                </span>
                {/* The checkbox hides a layer; this takes it off the map for
                    good. Two different things, and a legend that only offered the
                    first left the list growing with every species opened. */}
                <button
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    toggleNearbyPicked(nearbyActive.id, p);
                  }}
                  title={`Remove ${p.name} from the map`}
                  className="shrink-0 text-zinc-300 hover:text-red-600 dark:text-zinc-600 dark:hover:text-red-400"
                >
                  <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 7h12M9 7V5h6v2m-7 0v12h8V7" />
                  </svg>
                </button>
              </label>
              );
            })}
          </div>
        )}
        </div>
        )}
      </div>
    
  );
}
