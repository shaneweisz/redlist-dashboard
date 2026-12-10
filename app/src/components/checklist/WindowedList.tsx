"use client";

/**
 * A long list that only draws the rows near the screen.
 *
 * A checklist is up to five thousand species. All of them in the page was
 * seventy thousand elements, and every tick redrew every row: on a phone, a
 * tap took over a second to show. Here the list is as tall as it would be,
 * and holds only the rows in and just around the window — a few dozen — with
 * padding standing in for the rest, so the page scrolls as it did.
 *
 * It scrolls with the page, not in a box of its own. Rows have fixed heights,
 * given by the caller (lib/checklist/windowing does the sums).
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { rowOffsets, rowsBetween } from "@/lib/checklist/windowing";

/** How far past the window's edges rows are kept drawn, in screens: a flick shows rows, not a gap. */
const OVERSCAN_SCREENS = 1;

export default function WindowedList<T>({
  items,
  heightOf,
  children,
  className,
}: {
  items: readonly T[];
  /** A row's height in pixels, borders included: it must be what the row is drawn at. */
  heightOf: (item: T) => number;
  /** One row, as an `<li>`. */
  children: (item: T, index: number) => ReactNode;
  className?: string;
}) {
  const offsets = useMemo(() => rowOffsets(items.map(heightOf)), [items, heightOf]);
  const total = offsets[offsets.length - 1];
  const ref = useRef<HTMLUListElement>(null);
  // Before the first measure (and on the server): the top of the list, a screenful or so.
  const [range, setRange] = useState<[number, number]>(() => rowsBetween(offsets, 0, 1600));

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const top = -el.getBoundingClientRect().top;
    const screen = window.innerHeight;
    const next = rowsBetween(offsets, top - screen * OVERSCAN_SCREENS, top + screen * (1 + OVERSCAN_SCREENS));
    setRange((was) => (was[0] === next[0] && was[1] === next[1] ? was : next));
  }, [offsets]);

  // After every render: what's above the list (the map, a banner) may have changed height,
  // or the list itself. Only sets state when the rows to draw actually differ.
  useLayoutEffect(measure);

  useEffect(() => {
    let frame = 0;
    const onMove = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        measure();
      });
    };
    window.addEventListener("scroll", onMove, { passive: true });
    window.addEventListener("resize", onMove);
    return () => {
      window.removeEventListener("scroll", onMove);
      window.removeEventListener("resize", onMove);
      cancelAnimationFrame(frame);
    };
  }, [measure]);

  const start = Math.min(range[0], items.length);
  const end = Math.min(range[1], items.length);
  return (
    <ul ref={ref} className={className} style={{ paddingTop: offsets[start], paddingBottom: total - offsets[end] }}>
      {items.slice(start, end).map((item, i) => children(item, start + i))}
    </ul>
  );
}
