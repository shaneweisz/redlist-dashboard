"use client";
import type { OccurrenceListTableProps } from "@/components/mapping/list/types";
import { useCallback, useEffect, useRef } from "react";

/**
 * The table's scroll box and its rows by record, for bringing a record to the
 * top: the one the map asks for, or the next match of a search.
 */
export function useRowScroll({
  focusGbifId,
  loading,
}: {
  focusGbifId: OccurrenceListTableProps["focusGbifId"];
  loading: OccurrenceListTableProps["loading"];
}) {
  const rowRefs = useRef(new Map<number, HTMLTableRowElement>());

  const scrollRef = useRef<HTMLDivElement>(null);

  /** Each row says where it is as it mounts, and that it has gone as it leaves. */
  const registerRow = useCallback((gbifID: number, row: HTMLTableRowElement | null) => {
    if (row) rowRefs.current.set(gbifID, row);
    else rowRefs.current.delete(gbifID);
  }, []);

  /**
   * Bring a row to the top of the table rather than merely into view: you're
   * reading down from the record you just picked, so it wants to be where the
   * reading starts. Offset by the sticky header, which would otherwise sit on
   * top of it — scrollIntoView has no way to account for that.
   */
  const scrollRowToTop = (gbifID: number | null) => {
    if (gbifID == null) return;
    const container = scrollRef.current;
    const row = rowRefs.current.get(gbifID);
    if (!container || !row) return;
    const headerHeight = container.querySelector("thead")?.getBoundingClientRect().height ?? 0;
    const delta = row.getBoundingClientRect().top - container.getBoundingClientRect().top - headerHeight;
    container.scrollBy({ top: delta, behavior: "smooth" });
  };

  // After the row has been laid out, or there is nothing to scroll to yet: a
  // record picked on the map while the list loads is scrolled to once it's in.
  useEffect(() => {
    if (focusGbifId == null || loading) return;
    const frame = requestAnimationFrame(() => scrollRowToTop(focusGbifId));
    return () => cancelAnimationFrame(frame);
  }, [focusGbifId, loading]);

  return {
    registerRow,
    scrollRef,
    scrollRowToTop,
  };
}

export type RowScrollState = ReturnType<typeof useRowScroll>;
