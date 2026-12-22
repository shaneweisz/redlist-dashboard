"use client";

import { useState, useEffect, useMemo } from "react";
import { hasPosition, occurrenceDateKey } from "@/lib/mapping/occurrence-style";
import { classifyOccurrence, isMapped } from "@/lib/mapping/record-filter";
import { type OccurrenceFeature } from "@/lib/mapping/occurrence-types";
import { gbifRecordTiles } from "@/lib/mapping/gbif-record-tiles";
import { areaWithin } from "@/lib/mapping/map-area";
import type { RecordSetTotals } from "@/lib/mapping/occurrence-types";
import type { MapArea } from "@/lib/mapping/map-area";
import type { RecordTypeKey } from "@/lib/mapping/record-filter";

/**
 * How much of the species is loaded, for the counts row and the legend:
 * records with and without coordinates, whether the sample is the whole
 * species, whether everything in view is loaded, and the tiles for the ones that
 * are not.
 */
export function useRecordCounts({
  occurrences,
  recordSetTotals,
  totalOccurrences,
  loadedArea,
  viewArea,
  dateRangeFrom,
  dateRangeTo,
  splitView,
  taxonKeys,
  checkedTypes,
  countryCode,
  loadingOccurrences,
  occurrencesError,
}: {
  occurrences: OccurrenceFeature[];
  recordSetTotals: RecordSetTotals | null;
  totalOccurrences: number | null;
  loadedArea: { area: MapArea; total: number; } | null;
  viewArea: MapArea | null;
  dateRangeFrom: string | null;
  dateRangeTo: string | null;
  splitView: boolean;
  taxonKeys: string[];
  checkedTypes: Record<RecordTypeKey, boolean>;
  countryCode: string | null | undefined;
  loadingOccurrences: boolean;
  occurrencesError: boolean;
}) {
  // Georeferenced records — the ones GBIF has coordinates for, whether or not
  // it flags them. Counted apart from `occurrences.length`, which can also hold
  // records fetched with no coordinates at all and would otherwise make a
  // partial sample look complete.
  const georeferencedLoadedCount = useMemo(
    () => occurrences.filter(hasPosition).length,
    [occurrences]
  );

  const missingLoadedCount = useMemo(
    () => occurrences.filter((o) => o.properties.coordinateStatus === "missing").length,
    [occurrences]
  );

  /** Records with no coordinates still to fetch. Named in the list's footer
   *  only when there are some — "all N loaded" is a fact with nothing to do
   *  about it, and they are in the table either way. */
  const missingToLoad = Math.max(0, (recordSetTotals?.missing ?? 0) - missingLoadedCount);

  const georeferencedTotal = recordSetTotals
    ? recordSetTotals.mapped + recordSetTotals.issue
    : totalOccurrences;

  // Once every GBIF record for this species is loaded (no more to page in), the
  // basis-of-record dropdown's "total" and "loaded" columns are always identical —
  // collapse them into one column rather than showing the same number twice.
  const isFullSample = georeferencedTotal == null || georeferencedTotal <= georeferencedLoadedCount;

  /**
   * Load the records in the part of the map on screen; zoomed right out, that
   * is all of them. Says so instead once the area, or one around it, has no more.
   */
  const viewLoaded = loadedArea != null && (viewArea == null || areaWithin(viewArea, loadedArea.area));

  /** The date filter once its slider rests: every step of a drag would be a new set of tiles to ask GBIF for. */
  const [tileDates, setTileDates] = useState({ from: dateRangeFrom, to: dateRangeTo });

  useEffect(() => {
    const timer = window.setTimeout(() => setTileDates({ from: dateRangeFrom, to: dateRangeTo }), 400);
    return () => window.clearTimeout(timer);
  }, [dateRangeFrom, dateRangeTo]);

  /** Where the loaded records are that the faint dots count too: under the same record types and dates, and none GBIF flags. */
  const loadedForTiles = useMemo(
    () => occurrences.filter((o) => {
      if (!isMapped(o) || !hasPosition(o) || !checkedTypes[classifyOccurrence(o)]) return false;
      if (tileDates.from == null && tileDates.to == null) return true;
      const date = occurrenceDateKey(o);
      return !!date && (tileDates.from == null || date >= tileDates.from) && (tileDates.to == null || date <= tileDates.to);
    }).map((o) => [o.geometry!.coordinates[0], o.geometry!.coordinates[1]] as const),
    [occurrences, checkedTypes, tileDates]
  );

  const unflaggedLoadedCount = useMemo(() => occurrences.filter(isMapped).length, [occurrences]);

  const allUnflaggedLoaded = isFullSample || (recordSetTotals != null && unflaggedLoadedCount >= recordSetTotals.mapped);

  /**
   * All the records, behind the sample: only while some that they show aren't
   * loaded (they leave out the ones GBIF flags), and not in split view, whose two maps divide the records by a date these dots
   * don't carry.
   */
  const allRecordsTiles = useMemo(
    () => (splitView || allUnflaggedLoaded ? null : gbifRecordTiles(taxonKeys, checkedTypes, { country: countryCode, dates: tileDates })),
    [allUnflaggedLoaded, splitView, taxonKeys, checkedTypes, countryCode, tileDates]
  );

  // GBIF holds no record of the species with coordinates: an empty world map
  // reads as a map that failed, so a line says so in its place, and the
  // record list (where the records without coordinates are) follows. The map
  // comes back when it is asked for, or has something else to draw.
  const nothingToMap = !loadingOccurrences && !occurrencesError && !splitView && totalOccurrences != null && georeferencedTotal === 0;

  return {
    georeferencedLoadedCount,
    missingLoadedCount,
    missingToLoad,
    georeferencedTotal,
    isFullSample,
    viewLoaded,
    tileDates,
    loadedForTiles,
    allRecordsTiles,
    nothingToMap,
  };
}

export type RecordCountsState = ReturnType<typeof useRecordCounts>;
