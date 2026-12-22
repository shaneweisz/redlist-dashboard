"use client";
import { withUnfoldedDuplicates } from "@/lib/mapping/record-list-rows";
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
  variant,
  exclusions,
  sorted,
  duplicates,
  unfolded,
}: {
  excludedIds: OccurrenceListTableProps["excludedIds"];
  variant: OccurrenceListTableProps["variant"];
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
    // Only on the list of records: the excluded list is nothing but excluded
    // records and has no toggle, so hiding them there would empty it for good.
    () => (showExcluded || variant !== "records" ? sorted : sorted.filter((f) => !isExcluded(f))),
    [sorted, showExcluded, isExcluded, variant]
  );

  /** The rows as drawn: each one, with its duplicates beneath it where they are unfolded. */
  const displayRows = useMemo(() => withUnfoldedDuplicates(rows, duplicates, unfolded), [rows, duplicates, unfolded]);

  const toggleShowExcluded = () => setShowExcluded((shown) => !shown);

  return {
    showExcluded,
    toggleShowExcluded,
    isExcluded,
    excludedCount,
    rows,
    displayRows,
  };
}

export type ListRowsState = ReturnType<typeof useListRows>;
