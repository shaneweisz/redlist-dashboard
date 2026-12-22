import { useCallback, useEffect, useRef } from "react";
import { useMoreToTheRight } from "@/hooks/useMoreToTheRight";
import type { LayoutMode } from "@/hooks/useFilterParams";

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
  const scrollBoxRef = useCallback((el: HTMLDivElement | null) => {
    scrollRef.current = el;
    const done = rightFadeRef(el);
    return () => { done?.(); scrollRef.current = null; };
  }, [rightFadeRef]);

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
    const nameTh = el.querySelector('thead th:nth-child(1)') as HTMLElement | null;
    const assessedTh = el.querySelector('thead th[data-col="assessed"]') as HTMLElement | null;
    if (nameTh && assessedTh) el.scrollLeft = Math.max(0, assessedTh.offsetLeft - nameTh.offsetWidth);
  }, []);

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

  return { scrollBoxRef, rightFade };
}
