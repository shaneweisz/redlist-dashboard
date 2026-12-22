"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { type OccurrenceFeature } from "@/lib/mapping/occurrence-types";
import { POINT_FILE_COLOR, type PointFileComparison } from "@/lib/mapping/iucn-point-file";
import type { Dispatch, SetStateAction } from "react";
import type { NearbySearch } from "@/hooks/mapping/useNearbySearches";
import type { PointFileImport } from "@/lib/mapping/iucn-point-file";
import type { Exclusion } from "@/lib/mapping/georeferences";

/**
 * The record pane's tabs: which lists exist (GBIF's records, the ones set
 * aside, the imported file, each nearby search), their counts, and the record
 * the table should scroll to.
 */
export function useListTabs({
  occurrences,
  exclusions,
  pointFile,
  pointFileComparison,
  nearbySearches,
  listTab,
  setListTab,
}: {
  occurrences: OccurrenceFeature[];
  exclusions: Record<number, Exclusion>;
  pointFile: PointFileImport | null;
  pointFileComparison: PointFileComparison | null;
  nearbySearches: NearbySearch[];
  listTab: string;
  setListTab: Dispatch<SetStateAction<string>>;
}) {
  /**
   * The record lists under the map, and what each holds.
   *
   * Counted records, the ones set aside, and — when there is one — the
   * imported file. Three lists because they are three different judgements
   * about a record, not three filters on one table.
   */
  const countedOccurrences = useMemo(
    () => occurrences.filter((o) => !exclusions[o.properties.gbifID]),
    [occurrences, exclusions]
  );

  const excludedOccurrences = useMemo(
    () => occurrences.filter((o) => exclusions[o.properties.gbifID]),
    [occurrences, exclusions]
  );

  const listTabs = useMemo(() => {
    const tabs: { key: string; label: string; count: number; title: string; dot?: string }[] = [
      {
        key: "gbif",
        label: "GBIF records",
        count: countedOccurrences.length,
        title: "The records being counted",
      },
    ];
    if (excludedOccurrences.length > 0) {
      tabs.push({
        key: "excluded",
        label: "Excluded GBIF records",
        count: excludedOccurrences.length,
        title: "Records you've set aside, with the reason you gave — and a way to put them back",
      });
    }
    if (pointFile && pointFileComparison) {
      tabs.push({
        key: "file",
        label: "Imported records",
        count: pointFile.points.length,
        title: `The rows of ${pointFile.fileName}, as imported`,
        dot: POINT_FILE_COLOR,
      });
    }
    // The questions asked of the map go last, after the tables that are always
    // there. They come and go as searches are opened and closed, and in the
    // middle of the strip every new one shifted Excluded and Imported along
    // under the pointer.
    //
    // Each is named for where it was asked, with as many decimals as it takes
    // to tell them apart — two for points a kilometre or more apart, more for
    // questions asked of the same hillside, since a pair of tabs both reading
    // "Nearby 18.50, 84.00" is exactly the ambiguity coordinates are here to
    // remove.
    const places = (dp: number) => nearbySearches.map((s) => `${s.lat.toFixed(dp)}, ${s.lng.toFixed(dp)}`);
    const dp = [2, 4].find((d) => new Set(places(d)).size === nearbySearches.length) ?? 4;
    for (const search of nearbySearches) {
      tabs.push({
        key: `nearby:${search.id}`,
        label: `Nearby ${search.lat.toFixed(dp)}, ${search.lng.toFixed(dp)}`,
        count: 0,
        title: `Threatened species within ${search.radiusKm} km of ${search.lat.toFixed(4)}, ${search.lng.toFixed(4)}`,
      });
    }
    return tabs;
  }, [countedOccurrences, excludedOccurrences, pointFile, pointFileComparison, nearbySearches]);

  // A tab that empties — the last excluded record put back, the file removed —
  // takes its list with it, so the reader is left on the one that's still there.
  useEffect(() => {
    if (!listTabs.some((t) => t.key === listTab)) setListTab("gbif");
  }, [listTabs, listTab, setListTab]);

  /**
   * A record the table should scroll to and pick out.
   *
   * Cleared before it's set so that asking twice takes you back to it: the
   * table only scrolls when the id it's given changes.
   */
  const [focusRecord, setFocusRecord] = useState<number | null>(null);

  const showRecordInTable = useCallback(
    (gbifID: number) => {
      // On whichever list holds it. A record you've set aside is in the other
      // tab, and sending the table to a row that isn't in it does nothing.
      setListTab(exclusions[gbifID] ? "excluded" : "gbif");
      setFocusRecord(null);
      window.setTimeout(() => setFocusRecord(gbifID), 0);
    },
    [exclusions, setListTab]
  );

  return {
    countedOccurrences,
    excludedOccurrences,
    listTabs,
    focusRecord,
    showRecordInTable,
  };
}

export type ListTabsState = ReturnType<typeof useListTabs>;
