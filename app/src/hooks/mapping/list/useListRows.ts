"use client";

import type { RecordSortState } from "@/hooks/mapping/list/useRecordSort";
import { useCallback, useMemo, useState } from "react";
import type { OccurrenceListTableProps } from "@/components/mapping/list/types";




import type { OccurrenceFeature } from "@/lib/mapping/occurrence-types";

/**
 * The rows the table draws: the sorted records, with the ones the filters
 * removed kept or hidden, and each unfolded primary's duplicates under it.
 */
export function useListRows({
  excludedIds,
  exclusions,
  sorted,
  duplicates,
  unfolded,
}: {
  excludedIds: OccurrenceListTableProps["excludedIds"];
  exclusions: OccurrenceListTableProps["exclusions"];
  sorted: RecordSortState["sorted"];
  duplicates: OccurrenceListTableProps["duplicates"];
  /** The primaries whose duplicates are shown under them. */
  unfolded: Set<number>;
}) {
  const [showExcluded, setShowExcluded] = useState(true);

  /** Excluded either way — by a filter, or by hand with a reason. */
  const isExcluded = useCallback(
    (f: OccurrenceFeature) =>
      (excludedIds?.has(f.properties.gbifID) ?? false) || !!exclusions?.[f.properties.gbifID],
    [excludedIds, exclusions]
  );

  const excludedCount = useMemo(() => sorted.filter(isExcluded).length, [sorted, isExcluded]);

  const rows = useMemo(
    () => (showExcluded ? sorted : sorted.filter((f) => !isExcluded(f))),
    [sorted, showExcluded, isExcluded]
  );

  /**
   * The rows as drawn: each one, and — where its duplicates are unfolded —
   * those beneath it. The duplicates are excluded records, so they are in no
   * list of their own here; they are borrowed from the other tab to be read
   * against the record they were set aside for.
   */
  const displayRows = useMemo(() => {
    if (!duplicates || duplicates.size === 0) return rows;
    const out: OccurrenceFeature[] = [];
    for (const f of rows) {
      out.push(f);
      if (unfolded.has(f.properties.gbifID)) out.push(...(duplicates.get(f.properties.gbifID) ?? []));
    }
    return out;
  }, [rows, duplicates, unfolded]);

  return {
    showExcluded,
    setShowExcluded,
    isExcluded,
    excludedCount,
    rows,
    displayRows,
  };
}

export type ListRowsState = ReturnType<typeof useListRows>;
