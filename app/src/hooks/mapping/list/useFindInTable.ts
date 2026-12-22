"use client";

import { findMatchingIds } from "@/lib/mapping/record-list-rows";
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
  const [search, setSearch] = useState("");

  const [matchIndex, setMatchIndex] = useState(0);

  // Which rows match the find box, in display order.
  const matches = useMemo(() => findMatchingIds(rows, visibleColumns, search), [rows, visibleColumns, search]);

  const matchSet = useMemo(() => new Set(matches), [matches]);

  const currentMatch = matches.length > 0 ? matches[Math.min(matchIndex, matches.length - 1)] : null;

  const stepMatch = (delta: number) => {
    if (matches.length === 0) return;
    const next = (matchIndex + delta + matches.length) % matches.length;
    setMatchIndex(next);
    scrollRowToTop(matches[next]);
  };

  /** A new search starts from its first match. */
  const searchFor = (text: string) => {
    setSearch(text);
    setMatchIndex(0);
  };

  return {
    search,
    searchFor,
    matchIndex,
    matches,
    matchSet,
    currentMatch,
    stepMatch,
  };
}

export type FindInTableState = ReturnType<typeof useFindInTable>;
