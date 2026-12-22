"use client";
import type { RowScrollState } from "@/hooks/mapping/list/useRowScroll";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ColumnDef } from "@/components/mapping/list/types";
import { clearColumnPrefs, loadColumnPrefs, saveColumnPrefs, type ColumnPrefs } from "@/lib/mapping/record-list-prefs";
import { PINNED_COLUMNS, DEFAULT_VISIBLE_COLUMNS, clampColumnWidth, layoutWithColumnMoved, layoutWithVisible, orderColumns } from "@/lib/mapping/record-list-layout";

/** The same object every render, so a row is not redrawn for widths that haven't changed. */
const NO_WIDTHS: Record<string, number> = {};

/**
 * Which columns are drawn, in what order and how wide: the reader's saved
 * layout applied to the catalogue of columns, and the gestures that change it
 * (the picker's ticks, dragging a header, dragging a column's edge).
 *
 * Its actions are plain closures over the current render, so a component that
 * takes them must not be memoised on them.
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
  const resetLayout = () => {
    setColumnPrefs(null);
    clearColumnPrefs();
  };

  // The catalogue in the reader's own order, then the subset actually drawn.
  const orderedColumns = useMemo(() => orderColumns(columns, columnPrefs?.order ?? null), [columns, columnPrefs]);

  const visibleKeys = useMemo(
    () => new Set(columnPrefs ? columnPrefs.visible : DEFAULT_VISIBLE_COLUMNS),
    [columnPrefs]
  );

  // The pinned columns are always drawn: they aren't fields of the record,
  // and a saved layout from before they existed doesn't know to ask for them.
  const visibleColumns = useMemo(
    () => orderedColumns.filter((c) => PINNED_COLUMNS.has(c.key) || visibleKeys.has(c.key)),
    [orderedColumns, visibleKeys]
  );

  const columnWidths = columnPrefs?.widths ?? NO_WIDTHS;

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
      const width = clampColumnWidth(drag.startWidth + (e.clientX - drag.startX));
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

  /** Shows exactly these columns, in the order they already have. */
  const showColumns = (keys: string[]) => {
    updatePrefs(layoutWithVisible(orderedColumns.map((c) => c.key), keys, columnWidths));
  };

  /** Drops the dragged column into the position of the one it was dropped on. */
  const moveColumnBefore = (dragged: string | null, target: string) => {
    const next = layoutWithColumnMoved(orderedColumns.map((c) => c.key), visibleKeys, columnWidths, dragged, target);
    if (next) updatePrefs(next);
  };

  const startColumnDrag = (key: string) => setDragColumn(key);
  const endColumnDrag = () => setDragColumn(null);
  /** Lets go of the dragged column on another: it takes that one's place. */
  const dropColumnOn = (target: string) => {
    moveColumnBefore(dragColumn, target);
    setDragColumn(null);
  };

  /** A press on a column's edge: the drag starts from the width it has now. */
  const startResize = (key: string, startX: number, startWidth: number) => {
    resizeRef.current = { key, startX, startWidth };
    setResizingColumn(key);
  };

  return {
    dragColumn,
    startColumnDrag,
    dropColumnOn,
    endColumnDrag,
    resizingColumn,
    startResize,
    resetLayout,
    orderedColumns,
    visibleKeys,
    visibleColumns,
    columnWidths,
    showColumns,
  };
}

export type ColumnLayoutState = ReturnType<typeof useColumnLayout>;
