"use client";

import type { ColumnLayoutState } from "@/hooks/mapping/list/useColumnLayout";
import type { ListRowsState } from "@/hooks/mapping/list/useListRows";
import type { RowScrollState } from "@/hooks/mapping/list/useRowScroll";
import { useMemo, useState } from "react";





/**
 * Find-in-table: highlights every hit and steps through them, and does not
 * filter. A record is read in its context, so the table stays as it is.
 */
export function useFindInTable({
  rows,
  visibleColumns,
  scrollRowToTop,
}: {
  rows: ListRowsState["rows"];
  visibleColumns: ColumnLayoutState["visibleColumns"];
  scrollRowToTop: RowScrollState["scrollRowToTop"];
}) {
  // Find-in-table: highlights every hit and steps through them, rather than
  // filtering. Same reasoning as the Excluded column — you want to see the
  // record in its context, not have the table rearrange itself under you.
  const [search, setSearch] = useState("");

  const [matchIndex, setMatchIndex] = useState(0);

  // Which rows match the find box, in display order.
  const matches = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return [];
    return rows
      .filter((f) =>
        visibleColumns.some((col) => {
          const v = col.value(f.properties, f);
          return v != null && String(v).toLowerCase().includes(needle);
        })
      )
      .map((f) => f.properties.gbifID);
  }, [rows, visibleColumns, search]);

  const matchSet = useMemo(() => new Set(matches), [matches]);

  const currentMatch = matches.length > 0 ? matches[Math.min(matchIndex, matches.length - 1)] : null;

  const stepMatch = (delta: number) => {
    if (matches.length === 0) return;
    const next = (matchIndex + delta + matches.length) % matches.length;
    setMatchIndex(next);
    scrollRowToTop(matches[next]);
  };

  return {
    search,
    setSearch,
    matchIndex,
    setMatchIndex,
    matches,
    matchSet,
    currentMatch,
    stepMatch,
  };
}

export type FindInTableState = ReturnType<typeof useFindInTable>;
