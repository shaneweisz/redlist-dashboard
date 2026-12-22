"use client";

import { firstSortAscending, sortRecords } from "@/lib/mapping/record-list-rows";
import type { ColumnDef } from "@/components/mapping/list/types";
import { useMemo, useState } from "react";
import type { OccurrenceListTableProps } from "@/components/mapping/list/types";

import { loadSortPrefs, saveSortPrefs } from "@/lib/mapping/record-list-prefs";

/**
 * The table's sort: the column and direction, remembered per browser, and
 * the records in that order.
 */
export function useRecordSort({
  columns,
  occurrences,
}: {
  columns: ColumnDef[];
  occurrences: OccurrenceListTableProps["occurrences"];
}) {
  // Newest first by default, matching GBIF's own result order — and whatever
  // you last sorted by after that. Read lazily so the first paint is already
  // sorted your way rather than the default flashing past.
  const [sortKey, setSortKey] = useState<string>(() => loadSortPrefs()?.key ?? "date");

  const [sortAsc, setSortAsc] = useState(() => loadSortPrefs()?.asc ?? false);

  const sorted = useMemo(
    () => sortRecords(occurrences, columns, sortKey, sortAsc),
    [occurrences, columns, sortKey, sortAsc]
  );

  const toggleSort = (key: string) => {
    const asc = key === sortKey ? !sortAsc : firstSortAscending(key);
    setSortKey(key);
    setSortAsc(asc);
    // Kept, because it is a way of reading rather than a passing choice: an
    // assessor working through a species by collection date was re-sorting the
    // table on every reload.
    saveSortPrefs({ key, asc });
  };

  return {
    sortKey,
    sortAsc,
    sorted,
    toggleSort,
  };
}

export type RecordSortState = ReturnType<typeof useRecordSort>;
