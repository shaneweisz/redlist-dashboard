"use client";

import type { RowScrollState } from "@/hooks/mapping/list/useRowScroll";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ColumnDef } from "@/components/mapping/list/types";




import { clearColumnPrefs, loadColumnPrefs, saveColumnPrefs, type ColumnPrefs } from "@/lib/mapping/record-list-prefs";
import { ALWAYS_VISIBLE_COLUMNS, DEFAULT_VISIBLE_COLUMNS, MAX_COLUMN_WIDTH, MIN_COLUMN_WIDTH } from "@/lib/mapping/record-list-layout";

/**
 * Which columns are drawn, in what order and how wide: the reader's saved
 * layout applied to the catalogue of columns, and the gestures that change it
 * (the picker's ticks, dragging a header, dragging a column's edge).
 */
export function useColumnLayout({
  columns,
  scrollRef,
}: {
  columns: ColumnDef[];
  scrollRef: RowScrollState["scrollRef"];
}) {
  // Which columns are shown and in what order, remembered per browser. Read
  // lazily so the first paint is already the reader's own layout rather than
  // the default flashing past.
  const [columnPrefs, setColumnPrefs] = useState<ColumnPrefs | null>(() => loadColumnPrefs());

  const [dragColumn, setDragColumn] = useState<string | null>(null);

  const updatePrefs = (next: ColumnPrefs) => {
    setColumnPrefs(next);
    saveColumnPrefs(next);
  };

  /**
   * Back to the shipped layout — order, visibility and widths together.
   * Resetting only the visible set left a reordered table looking unreset,
   * which is the one thing a reset button must not do.
   */
  const resetPrefs = () => {
    setColumnPrefs(null);
    clearColumnPrefs();
  };

  // The catalogue in the reader's own order, then the subset actually drawn.
  // Unknown ids in stored prefs are ignored and new columns fall in at the end,
  // so a saved layout survives this table gaining fields.
  const orderedColumns = useMemo(() => {
    // The unfold chevron and the excluded list's own columns lead, whatever
    // the reader's saved order says. They're not fields of the record but
    // handles on the row, and a saved layout from before they existed would
    // otherwise leave them at the far right, past sixteen columns of fields.
    const pinned = columns.filter((c) => ALWAYS_VISIBLE_COLUMNS.has(c.key));
    const rest = columns.filter((c) => !ALWAYS_VISIBLE_COLUMNS.has(c.key));
    if (!columnPrefs) return [...pinned, ...rest];
    const byKey = new Map(rest.map((c) => [c.key, c]));
    const ordered = columnPrefs.order.map((key) => byKey.get(key)).filter((c): c is ColumnDef => !!c);
    const seen = new Set(ordered.map((c) => c.key));
    return [...pinned, ...ordered, ...rest.filter((c) => !seen.has(c.key))];
  }, [columns, columnPrefs]);

  const visibleKeys = useMemo(
    () => new Set(columnPrefs ? columnPrefs.visible : DEFAULT_VISIBLE_COLUMNS),
    [columnPrefs]
  );

  // The excluded list's own two columns are always drawn: they aren't fields
  // of the record but the tab's reason for existing, and a saved layout from
  // before they existed doesn't know to ask for them.
  const visibleColumns = useMemo(
    () => orderedColumns.filter((c) => ALWAYS_VISIBLE_COLUMNS.has(c.key) || visibleKeys.has(c.key)),
    [orderedColumns, visibleKeys]
  );

  const columnWidths = columnPrefs?.widths ?? {};

  // Dragging the right edge of a header resizes that column. Tracked in a ref
  // rather than state: this fires on every mousemove, and a re-render per pixel
  // would make the drag feel like treacle on a long table.
  const resizeRef = useRef<{ key: string; startX: number; startWidth: number } | null>(null);

  const [resizingColumn, setResizingColumn] = useState<string | null>(null);

  useEffect(() => {
    if (!resizingColumn) return;
    const onMove = (e: MouseEvent) => {
      const drag = resizeRef.current;
      if (!drag) return;
      const width = Math.min(
        MAX_COLUMN_WIDTH,
        Math.max(MIN_COLUMN_WIDTH, drag.startWidth + (e.clientX - drag.startX))
      );
      const th = scrollRef.current?.querySelector<HTMLElement>(`th[data-column="${drag.key}"]`);
      if (th) {
        th.style.width = `${width}px`;
        th.style.minWidth = `${width}px`;
        th.style.maxWidth = `${width}px`;
      }
    };
    const onUp = () => {
      const drag = resizeRef.current;
      resizeRef.current = null;
      setResizingColumn(null);
      if (!drag) return;
      const th = scrollRef.current?.querySelector<HTMLElement>(`th[data-column="${drag.key}"]`);
      const width = th ? parseInt(th.style.width, 10) : drag.startWidth;
      if (!Number.isFinite(width)) return;
      updatePrefs({
        order: orderedColumns.map((c) => c.key),
        visible: orderedColumns.filter((c) => visibleKeys.has(c.key)).map((c) => c.key),
        widths: { ...columnWidths, [drag.key]: width },
      });
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resizingColumn]);

  const setVisible = (keys: string[]) => {
    // Store in catalogue order so the visible list can't imply an order that
    // contradicts the column order itself.
    const wanted = new Set(keys);
    updatePrefs({
      order: orderedColumns.map((c) => c.key),
      visible: orderedColumns.filter((c) => wanted.has(c.key)).map((c) => c.key),
      widths: columnWidths,
    });
  };

  /** Drops the dragged column into the position of the one it was dropped on. */
  const moveColumnBefore = (dragged: string | null, target: string) => {
    if (!dragged || dragged === target) return;
    const order = orderedColumns.map((c) => c.key);
    const from = order.indexOf(dragged);
    const to = order.indexOf(target);
    if (from < 0 || to < 0) return;
    order.splice(to, 0, ...order.splice(from, 1));
    updatePrefs({
      order,
      visible: order.filter((k) => visibleKeys.has(k)),
      widths: columnWidths,
    });
  };

  /** A press on a column's edge: the drag starts from the width it has now. */
  const startResize = (key: string, startX: number, startWidth: number) => {
    resizeRef.current = { key, startX, startWidth };
    setResizingColumn(key);
  };

  return {
    columnPrefs,
    setColumnPrefs,
    dragColumn,
    setDragColumn,
    resizingColumn,
    startResize,
    resetPrefs,
    orderedColumns,
    visibleKeys,
    visibleColumns,
    columnWidths,
    setVisible,
    moveColumnBefore,
  };
}

export type ColumnLayoutState = ReturnType<typeof useColumnLayout>;
