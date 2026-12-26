import { useCallback, useEffect, useRef } from "react";
import { useMoreToTheRight } from "@/hooks/useMoreToTheRight";
import type { LayoutMode } from "@/hooks/useFilterParams";
import { columnLeft } from "@/lib/summary/columnScroll";
import type { ColumnId } from "@/lib/summary/types";

/**
 * The table's scroll box: on a phone it starts scrolled to the Assessed
 * column, and a fade at its right edge says there is more to the right.
 */
export function useSummaryAutoScroll({ rowsIn, flatLoading, layoutMode }: {
  /** The taxa rows: the scroll is set again whenever they change. */
  rowsIn: unknown[];
  flatLoading: boolean;
  layoutMode: LayoutMode;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const { ref: rightFadeRef, fade: rightFade } = useMoreToTheRight();
  // Where the scroll was last put, to tell it from where the reader has put it since.
  const placedAtRef = useRef(0);

  // The column to start at in place of Assessed: the one a group was opened from, going back.
  const startAt = useRef<{ col: ColumnId; layoutMode: LayoutMode } | null>(null);

  // On a phone, scroll the table's horizontal overflow past # Described to
  // show the Assessed column. Wider than that, the table only overflows when a
  // deep drill-down's indented names widen the first column, and it is left
  // where it starts: the counts begin right of the sticky name column, never
  // under it, and the reader scrolls right for the rest.
  const autoScroll = useCallback((el: HTMLDivElement) => {
    if (window.innerWidth >= 768) return;
    // To where Assessed starts just right of the sticky name column (the name
    // column's width alone left part of # Described showing when that column
    // is narrower than it, as in the SSC view). Found by its mark, not as the
    // third column: the Country view's table has no # Described, and skipping
    // its second column hid Assessed.
    const col = startAt.current?.layoutMode === layoutMode ? startAt.current.col : "assessed";
    const left = columnLeft(el, col) ?? columnLeft(el, "assessed");
    if (left != null) {
      el.scrollLeft = left;
      placedAtRef.current = el.scrollLeft;
    }
  }, [layoutMode]);
  const startAtColumn = useCallback((col: ColumnId | null) => {
    startAt.current = col && { col, layoutMode };
    if (scrollRef.current) autoScroll(scrollRef.current);
  }, [layoutMode, autoScroll]);

  const scrollBoxRef = useCallback((el: HTMLDivElement | null) => {
    scrollRef.current = el;
    placedAtRef.current = 0;
    const done = rightFadeRef(el);
    // The columns can still be settling when the scroll is first placed (it
    // then landed short of Assessed now and then). Place it again whenever the
    // table's size changes, for as long as the reader has left it where it was put.
    const table = el?.querySelector("table");
    const resized = el && table ? new ResizeObserver(() => { if (el.scrollLeft === placedAtRef.current) autoScroll(el); }) : null;
    if (table) resized?.observe(table);
    return () => { resized?.disconnect(); done?.(); scrollRef.current = null; };
  }, [rightFadeRef, autoScroll]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el && rowsIn.length > 0) {
      // rAF so the scroll is applied after layout settles (otherwise it can
      // land before column widths are known and fail to reveal Assessed).
      requestAnimationFrame(() => autoScroll(el));
    }
  }, [rowsIn, autoScroll]);

  // Table 1a's and the groups' tables mount only once their own data is in
  // (a spinner until then): scroll then too, as for the taxa table, or on a
  // phone they stayed at # Described.
  useEffect(() => {
    const el = scrollRef.current;
    if (el && !flatLoading) requestAnimationFrame(() => autoScroll(el));
  }, [flatLoading, layoutMode, autoScroll]);

  return { scrollBoxRef, rightFade, startAtColumn };
}
