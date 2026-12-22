"use client";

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

  const sorted = useMemo(() => {
    const col = columns.find((c) => c.key === sortKey);
    if (!col) return occurrences;
    const dir = sortAsc ? 1 : -1;
    return [...occurrences].sort((a, b) => {
      const av = col.value(a.properties, a);
      const bv = col.value(b.properties, b);
      // Blanks always sort last, whichever direction the column is sorted in —
      // a page of empty cells at the top is never what you asked for.
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      if (typeof av === "number" && typeof bv === "number") return (av - bv) * dir;
      return String(av).localeCompare(String(bv)) * dir;
    });
  }, [occurrences, columns, sortKey, sortAsc]);

  const toggleSort = (key: string) => {
    // Text columns read best A→Z first; dates and counts most-recent/largest
    // first.
    const asc =
      key === sortKey
        ? !sortAsc
        : !["date", "uncertainty", "elevation", "gbifID", "flags", "coordinates"].includes(key);
    setSortKey(key);
    setSortAsc(asc);
    // Kept, because it is a way of reading rather than a passing choice: an
    // assessor working through a species by collection date was re-sorting the
    // table on every reload.
    saveSortPrefs({ key, asc });
  };

  return {
    sortKey,
    setSortKey,
    sortAsc,
    setSortAsc,
    sorted,
    toggleSort,
  };
}

export type RecordSortState = ReturnType<typeof useRecordSort>;
