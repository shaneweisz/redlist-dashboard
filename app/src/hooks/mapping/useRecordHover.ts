"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { InatObservation } from "@/components/InatPhotoCard";
import { type OccurrenceFeature } from "@/lib/mapping/occurrence-types";
import type { Dispatch, SetStateAction } from "react";

/**
 * The record under the pointer and the record panel that stays open: what is
 * hovered, where it was hovered from, whether its panel is pinned, and the
 * short delay that lets the pointer cross from a dot to its panel.
 *
 * @param setRowMenu closing a panel also closes the list's row menu.
 */
export function useRecordHover({
  setRowMenu,
}: {
  setRowMenu: Dispatch<SetStateAction<{ gbifID: number; x: number; y: number; } | null>>;
}) {
  // Hovered iNat observation (for map highlight)
  const [hoveredObs, setHoveredObs] = useState<InatObservation | null>(null);

  // Hovered occurrence on map (for hover tooltip)
  const [hoveredFeature, setHoveredFeature] = useState<OccurrenceFeature | null>(null);
  const [hoveredPanel, setHoveredPanel] = useState<string | null>(null);
  /**
   * Where the current hover came from.
   *
   * Both the map and the list set the same hoveredFeature — that's what links
   * them — but only a hover on the map itself opens the tooltip. Reading down
   * the table shouldn't have a panel following your pointer across the map;
   * seeing which point the row is is the whole of what's wanted there.
   */
  const [hoverSource, setHoverSource] = useState<"map" | "list" | null>(null);
  /**
   * Where to hang the panel for a record that has no coordinates of its own:
   * the imported point that matched it. Keyed by record so it can never be
   * left over from the last one hovered.
   */
  const [hoverAnchor, setHoverAnchor] = useState<{ gbifID: number; lng: number; lat: number } | null>(null);
  /** A hovered point from the loaded IUCN point file, which is not a GBIF record. */
  const [pointFileHover, setPointFileHover] = useState<{
    row: number;
    lat: number;
    lng: number;
    panelId: string;
  } | null>(null);
  // Which of the records sharing a point the tooltip is showing, and whether
  // the pointer has moved onto the tooltip itself — without that, reaching for
  // the pager takes the pointer off the point and dismisses the thing.
  const [groupIndex, setGroupIndex] = useState(0);
  const [tooltipHeld, setTooltipHeld] = useState(false);
  /**
   * Clearing the hover is delayed by a beat so the pointer can travel from the
   * point (or the row) onto the tooltip itself. Without the gap the tooltip
   * unmounts the instant you set off towards its pager, which makes paging
   * between co-located records impossible to actually reach.
   */
  const hoverClearTimer = useRef<number | null>(null);
  /**
   * Set once you page through the records at a point, and only then.
   *
   * Hovering stays hovering — but the moment you click through the pager the
   * tooltip has to stop being hover-driven, because it resizes as you go: step
   * onto a record with no specimen image and it shrinks out from under the
   * pointer, which reads as "hovered away" and loses your place mid-sequence.
   * Kept in a ref as well as state so the pinning is in effect before the
   * mouseleave that same click provokes.
   */
  const [tooltipPinned, setTooltipPinned] = useState(false);
  const tooltipPinnedRef = useRef(false);
  const pinTooltip = useCallback(() => {
    tooltipPinnedRef.current = true;
    setTooltipPinned(true);
  }, []);
  const unpinTooltip = useCallback(() => {
    tooltipPinnedRef.current = false;
    setTooltipPinned(false);
  }, []);
  const cancelHoverClear = useCallback(() => {
    if (hoverClearTimer.current != null) {
      window.clearTimeout(hoverClearTimer.current);
      hoverClearTimer.current = null;
    }
  }, []);
  const closeTooltip = useCallback(() => {
    setRowMenu(null);
    cancelHoverClear();
    unpinTooltip();
    setTooltipHeld(false);
    setHoveredFeature(null);
    setHoveredPanel(null);
    setPointFileHover(null);
  }, [cancelHoverClear, setRowMenu, unpinTooltip]);

  const clearHoverSoon = useCallback(() => {
    // A pinned tooltip (several records at one point) ignores hover-out
    // entirely; see tooltipPinned.
    if (tooltipPinnedRef.current) return;
    cancelHoverClear();
    hoverClearTimer.current = window.setTimeout(() => {
      hoverClearTimer.current = null;
      setHoveredFeature(null);
      setHoveredPanel(null);
    }, 220);
  }, [cancelHoverClear]);

  /**
   * Escape closes an open panel; nothing else does but its own close button.
   *
   * Clicking off it used to close it too, which made every click on the map —
   * to measure, to ask what a protected area is, to reach the record you were
   * comparing this one against — take the panel away with it. Reading a record
   * and using the map are the same activity, so the panel stays until it's
   * dismissed, or until another record replaces it.
   */
  useEffect(() => {
    if (!tooltipPinned) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeTooltip();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [tooltipPinned, closeTooltip]);

  return {
    hoveredObs,
    setHoveredObs,
    hoveredFeature,
    setHoveredFeature,
    hoveredPanel,
    setHoveredPanel,
    hoverSource,
    setHoverSource,
    hoverAnchor,
    setHoverAnchor,
    pointFileHover,
    setPointFileHover,
    groupIndex,
    setGroupIndex,
    tooltipHeld,
    setTooltipHeld,
    tooltipPinned,
    tooltipPinnedRef,
    pinTooltip,
    unpinTooltip,
    cancelHoverClear,
    closeTooltip,
    clearHoverSoon,
  };
}

export type RecordHoverState = ReturnType<typeof useRecordHover>;
