"use client";

import { useCallback, useRef, useState } from "react";

// An even split between the map and the list, and the bounds the divider can
// be dragged between — enough map to stay a map, enough list to stay a list.
// Even rather than map-weighted: side by side, the list is a sixteen-column
// reference table, and the half it was getting cut it off mid-record.
export const FULLSCREEN_DEFAULT_MAP_PCT = 50;
export const FULLSCREEN_MIN_MAP_PCT = 20;
export const FULLSCREEN_MAX_MAP_PCT = 85;

/**
 * The divider between the map and the list, side by side in fullscreen:
 * the map's share of the width, dragged or moved with the arrow keys.
 *
 * @param onSettled called when a drag ends, for the map to redraw at its final size.
 */
export function useSplitDivider(onSettled: () => void) {
  // Share of the fullscreen width given to the map, as a percentage, dragged
  // from the divider between the map and the list beside it.
  const [splitPct, setSplitPct] = useState(FULLSCREEN_DEFAULT_MAP_PCT);
  const [draggingDivider, setDraggingDivider] = useState(false);
  const splitRef = useRef<HTMLDivElement>(null);

  // Dragging the divider between map and list. Pointer capture keeps the drag
  // alive when the pointer outruns the handle, which it will — the handle is
  // only a few pixels tall.
  const handleDividerPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraggingDivider(true);
  }, []);

  const handleDividerPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingDivider) return;
    const container = splitRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    // The divider is fullscreen's, and fullscreen is side by side: what it
    // moves is the boundary between two columns.
    if (rect.width === 0) return;
    const pct = ((e.clientX - rect.left) / rect.width) * 100;
    setSplitPct(Math.min(FULLSCREEN_MAX_MAP_PCT, Math.max(FULLSCREEN_MIN_MAP_PCT, pct)));
  }, [draggingDivider]);

  const handleDividerPointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDraggingDivider(false);
    // MapLibre tracks its container's size itself, but ask once at the end so
    // the final frame is definitely drawn at the size it settled on.
    onSettled();
  }, [onSettled]);

  // Arrow keys move the divider too, so it isn't mouse-only. Left and right,
  // the way it moves: the divider is a vertical line between two columns.
  const handleDividerKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowLeft" ? -5 : e.key === "ArrowRight" ? 5 : 0;
    if (step === 0) return;
    e.preventDefault();
    setSplitPct((pct) =>
      Math.min(FULLSCREEN_MAX_MAP_PCT, Math.max(FULLSCREEN_MIN_MAP_PCT, pct + step))
    );
  }, []);

  return {
    splitPct,
    splitRef,
    draggingDivider,
    handleDividerPointerDown,
    handleDividerPointerMove,
    handleDividerPointerUp,
    handleDividerKeyDown,
  };
}

/** The record panel's height on the dashboard, dragged from its bottom edge or moved with the arrow keys. */
export function useListEdgeResize() {
  /**
   * How tall the record panel is on the dashboard, in pixels.
   *
   * Not a percentage like fullscreen's: the dashboard's container grows with
   * its content, so a share of it has nothing to be a share of.
   */
  const [listHeightPx, setListHeightPx] = useState(448);
  /**
   * The dashboard resizes the record panel from its own bottom edge.
   *
   * Stacked vertically there is nothing between the map and the panel to drag:
   * a handle in the gap looked like it belonged to both and moved the boundary
   * between them, which on a page that scrolls is not the thing anyone wants
   * moved. Growing the panel downwards is, and it is where every resizable
   * pane on the web puts its grip.
   */
  const listPanelRef = useRef<HTMLDivElement>(null);
  const [draggingListEdge, setDraggingListEdge] = useState(false);
  const handleListEdgeDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraggingListEdge(true);
  }, []);
  const handleListEdgeMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingListEdge) return;
    const rect = listPanelRef.current?.getBoundingClientRect();
    if (!rect) return;
    setListHeightPx(Math.min(1200, Math.max(160, e.clientY - rect.top)));
  }, [draggingListEdge]);
  const handleListEdgeUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    setDraggingListEdge(false);
  }, []);
  const handleListEdgeKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowUp" ? -40 : e.key === "ArrowDown" ? 40 : 0;
    if (step === 0) return;
    e.preventDefault();
    setListHeightPx((px) => Math.min(1200, Math.max(160, px + step)));
  }, []);

  return {
    listHeightPx,
    listPanelRef,
    draggingListEdge,
    handleListEdgeDown,
    handleListEdgeMove,
    handleListEdgeUp,
    handleListEdgeKeyDown,
  };
}

/** The legend's size, dragged from any of its corners; null until it has been. */
export function useLegendResize() {
  /** The size it has been dragged to, or null for "as big as its contents". */
  const [legendSize, setLegendSize] = useState<{ w: number; h: number } | null>(null);
  const legendRef = useRef<HTMLDivElement>(null);

  /**
   * Drag a corner to resize the legend.
   *
   * Measured from the box and the pointer as they were when the drag started,
   * rather than from the live box, which resizes underneath the pointer and
   * chases itself. The panel is anchored to the map's bottom-left corner, so
   * growing it moves its top and right edges; the signs here are what makes
   * pulling away from the panel's middle mean "bigger" at every corner.
   */
  const startLegendResize = useCallback(
    (e: React.PointerEvent<HTMLSpanElement>, corner: "nw" | "ne" | "sw" | "se") => {
      e.preventDefault();
      e.stopPropagation();
      const box = legendRef.current?.getBoundingClientRect();
      if (!box) return;
      const handle = e.currentTarget;
      handle.setPointerCapture(e.pointerId);
      const from = { x: e.clientX, y: e.clientY, w: box.width, h: box.height };
      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - from.x;
        const dy = ev.clientY - from.y;
        setLegendSize({
          w: Math.max(150, Math.min(640, from.w + (corner.endsWith("e") ? dx : -dx))),
          h: Math.max(60, Math.min(720, from.h + (corner.startsWith("s") ? dy : -dy))),
        });
      };
      const onUp = (ev: PointerEvent) => {
        handle.releasePointerCapture?.(ev.pointerId);
        handle.removeEventListener("pointermove", onMove);
        handle.removeEventListener("pointerup", onUp);
      };
      handle.addEventListener("pointermove", onMove);
      handle.addEventListener("pointerup", onUp);
    },
    []
  );

  return { legendSize, legendRef, startLegendResize };
}
