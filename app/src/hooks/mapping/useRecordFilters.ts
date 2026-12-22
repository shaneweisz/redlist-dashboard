"use client";

import { useCallback, useMemo, useState } from "react";
import type { OccurrenceFeature } from "@/lib/mapping/occurrence-types";
import {
  QUALITY_FLAG_DESCRIPTIONS,
  QUALITY_FLAG_LABELS,
  QUALITY_FLAG_SOURCES,
  type QualityFlag,
} from "@/lib/mapping/quality-flags";
import {
  defaultAppliedChecks,
  defaultCheckedTypes,
  filterRowCounts,
  passesRecordFilters,
  type RecordFilters,
  type RecordTypeKey,
} from "@/lib/mapping/record-filter";

/**
 * The record filters — Basis of Record, Coordinate cleaning, Date range — and
 * everything read off them: the records they let through, and what each filter
 * row is deciding on its own. All of it over the one predicate in
 * lib/mapping/record-filter.ts, so the map and the rows' counts cannot disagree.
 *
 * @param occurrences every loaded record.
 * @param nativeCountries the native range the "Native range only" check runs
 *   on, from whichever source is selected; undefined when there is none.
 */
export function useRecordFilters(occurrences: OccurrenceFeature[], nativeCountries: string[] | undefined) {
  const [checkedTypes, setCheckedTypes] = useState(() => defaultCheckedTypes());

  // Advanced filter state
  const [maxUncertainty, setMaxUncertainty] = useState<number | null>(null);
  // Custom max-uncertainty entry, shown instead of the preset <select> when active
  const [customUncertaintyMode, setCustomUncertaintyMode] = useState(false);
  const [customUncertaintyInput, setCustomUncertaintyInput] = useState("");
  // Date-range filter — client-side, narrows the *already-loaded* sample to an
  // eventDate window. null means "no restriction on that end" (mirrors
  // maxUncertainty's null-means-off pattern); both start null so the slider's
  // handles sit at the full loaded range until the user actually drags one.
  const [dateRangeFrom, setDateRangeFrom] = useState<string | null>(null);
  const [dateRangeTo, setDateRangeTo] = useState<string | null>(null);
  // Coordinate-cleaning checks (zero/equal coords, GBIF HQ, duplicates — see
  // src/lib/mapping/coordinate-cleaning.ts), individually toggleable. Default all off —
  // opt-in, since these are plausibility heuristics with real false-positive risk
  // (documented per-check), not the same as GBIF's own hasGeospatialIssue=false
  // parsing-error filter, which stays on unconditionally upstream of this. No
  // exceptions: not even null island or exact duplicates are trimmed before the
  // assessor asks, so the viewer opens on everything GBIF holds for the species.
  const [appliedChecks, setAppliedChecks] = useState<Record<QualityFlag, boolean>>(() =>
    defaultAppliedChecks()
  );
  // Native range only — hide occurrences reported in a country outside this
  // species' native range. Off by default (folded into the Coordinate cleaning
  // dropdown as an opt-in check, same as every other check there).
  const [nativeRangeOnly, setNativeRangeOnly] = useState(false);
  // Records GBIF flags are always fetched: they have coordinates, so they
  // belong with the rest and are hidden (or not) by a coordinate-cleaning check
  // like any other suspect point, rather than by a separate opt-in.
  //
  // Off by default, like every other cleaning check: GBIF's flag is its own
  // verdict on a record (a zero coordinate, a country that doesn't match the
  // point, a swapped latitude), but whether a flagged point is wrong is the
  // assessor's call, so the map opens on everything. Checking it hides them;
  // unchecked they show in amber, and they are in the list either way.
  const [hideGbifFlagged, setHideGbifFlagged] = useState(false);

  // The filters as one value, for the one predicate that reads them
  // (lib/mapping/record-filter.ts) — the map's pipeline and every filter row's
  // "shown of loaded" count ask the same question of it.
  const recordFilters = useMemo<RecordFilters>(
    () => ({
      checkedTypes,
      maxUncertainty,
      appliedChecks,
      hideGbifFlagged,
      nativeRangeOnly,
      nativeCountries,
      dateFrom: dateRangeFrom,
      dateTo: dateRangeTo,
    }),
    [checkedTypes, maxUncertainty, appliedChecks, hideGbifFlagged, nativeRangeOnly, nativeCountries, dateRangeFrom, dateRangeTo]
  );

  // Every filter but the date range — kept as its own list so the date slider's
  // track spans what the other filters allow through, not a span already
  // narrowed by where its own handles sit.
  const dateFilterableOccurrences = useMemo(
    () => occurrences.filter((o) => passesRecordFilters(o, recordFilters, { ignore: ["dateRange"] })),
    [occurrences, recordFilters]
  );

  const filteredOccurrences = useMemo(() => {
    if (dateRangeFrom == null && dateRangeTo == null) return dateFilterableOccurrences;
    return dateFilterableOccurrences.filter((o) => passesRecordFilters(o, recordFilters));
  }, [dateFilterableOccurrences, recordFilters, dateRangeFrom, dateRangeTo]);

  // What each filter row is deciding on its own: of the loaded records it
  // concerns, how many would be on the map with that row alone switched off.
  // One pass, one predicate, so no row can disagree with the map about a
  // filter the others apply (see filterRowCounts).
  const rowCounts = useMemo(() => filterRowCounts(occurrences, recordFilters), [occurrences, recordFilters]);
  const flagCounts = rowCounts.flagLoaded;
  const flagShownCounts = rowCounts.flagShown;

  const flagDefs = useMemo(
    () =>
      (Object.keys(QUALITY_FLAG_LABELS) as QualityFlag[]).map((key) => ({
        key,
        label: QUALITY_FLAG_LABELS[key],
        description: QUALITY_FLAG_DESCRIPTIONS[key],
        source: QUALITY_FLAG_SOURCES[key],
        count: flagCounts[key] ?? 0,
        shown: flagShownCounts[key] ?? 0,
      })),
    [flagCounts, flagShownCounts]
  );

  const toggleCheck = useCallback((key: QualityFlag) => {
    setAppliedChecks((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const toggleType = useCallback((key: RecordTypeKey) => {
    setCheckedTypes((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  return {
    checkedTypes,
    setCheckedTypes,
    toggleType,
    maxUncertainty,
    setMaxUncertainty,
    customUncertaintyMode,
    setCustomUncertaintyMode,
    customUncertaintyInput,
    setCustomUncertaintyInput,
    dateRangeFrom,
    setDateRangeFrom,
    dateRangeTo,
    setDateRangeTo,
    appliedChecks,
    setAppliedChecks,
    toggleCheck,
    nativeRangeOnly,
    setNativeRangeOnly,
    hideGbifFlagged,
    setHideGbifFlagged,
    dateFilterableOccurrences,
    filteredOccurrences,
    flagDefs,
    flagShownCounts,
    gbifFlaggedCounts: rowCounts.gbifFlagged,
    nativeRangeHiddenCount: rowCounts.nativeRangeHidden,
    // Distinct from the Basis of Record rows' own counts, which are GBIF-wide
    // totals from the server.
    basisLoadedShownCounts: rowCounts.basis,
  };
}

/** The record filters as the hook hands them out: what the toolbar's menus read and set. */
export type RecordFilterState = ReturnType<typeof useRecordFilters>;
