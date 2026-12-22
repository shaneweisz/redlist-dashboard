"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { InatObservation } from "@/components/InatPhotoCard";
import { type OccurrenceFeature } from "@/lib/mapping/occurrence-types";

/**
 * The record under the pointer and the record popup that stays open: what is
 * hovered, where it was hovered from, whether its popup is pinned, and the
 * short delay that lets the pointer cross from a dot to its popup.
 *
 * Everything that changes this state is an action here (hoverRecord,
 * openRecord, openPointFilePoint, pageGroup, holdPopup, releasePopup,
 * clearHoverSoon, closePopup), so the rules about a pinned popup are written
 * once: hovering never replaces or removes one, opening another record does.
 *
 * @param onClose called when the popup closes (the list's row menu closes with it).
 */
export function useRecordHover({ onClose }: { onClose: () => void }) {
  // Hovered iNat observation (for map highlight)
  const [hoveredObs, setHoveredObs] = useState<InatObservation | null>(null);

  // Hovered occurrence on map (for hover popup)
  const [hoveredFeature, setHoveredFeatureState] = useState<OccurrenceFeature | null>(null);
  /** The hovered record's id as of the last action, for actions to compare against without depending on the render. */
  const hoveredIdRef = useRef<number | null>(null);
  const setHoveredFeature = useCallback((feature: OccurrenceFeature | null) => {
    hoveredIdRef.current = feature ? feature.properties.gbifID : null;
    setHoveredFeatureState(feature);
  }, []);
  /** The map the record was pointed at on, where there is more than one; null when it was reached from the list or a marker. */
  const [hoveredMapId, setHoveredMapId] = useState<string | null>(null);
  /**
   * Where the current hover came from.
   *
   * Both the map and the list set the same hoveredFeature — that's what links
   * them — but only a hover on the map itself opens the popup. Reading down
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
  // Which of the records sharing a point the popup is showing, and whether
  // the pointer has moved onto the popup itself — without that, reaching for
  // the pager takes the pointer off the point and dismisses the thing.
  const [groupIndex, setGroupIndex] = useState(0);
  const [popupHeld, setPopupHeld] = useState(false);
  /**
   * Clearing the hover is delayed by a beat so the pointer can travel from the
   * point (or the row) onto the popup itself. Without the gap the popup
   * unmounts the instant you set off towards its pager, which makes paging
   * between co-located records impossible to actually reach.
   */
  const hoverClearTimer = useRef<number | null>(null);
  /**
   * Set once you page through the records at a point, and only then.
   *
   * Hovering stays hovering — but the moment you click through the pager the
   * popup has to stop being hover-driven, because it resizes as you go: step
   * onto a record with no specimen image and it shrinks out from under the
   * pointer, which reads as "hovered away" and loses your place mid-sequence.
   * Kept in a ref as well as state so the pinning is in effect before the
   * mouseleave that same click provokes.
   */
  const [popupPinned, setPopupPinned] = useState(false);
  const popupPinnedRef = useRef(false);
  const pinPopup = useCallback(() => {
    popupPinnedRef.current = true;
    setPopupPinned(true);
  }, []);
  const unpinPopup = useCallback(() => {
    popupPinnedRef.current = false;
    setPopupPinned(false);
  }, []);
  const cancelHoverClear = useCallback(() => {
    if (hoverClearTimer.current != null) {
      window.clearTimeout(hoverClearTimer.current);
      hoverClearTimer.current = null;
    }
  }, []);
  const closePopup = useCallback(() => {
    onClose();
    cancelHoverClear();
    unpinPopup();
    setPopupHeld(false);
    setHoveredFeature(null);
    setHoveredMapId(null);
    setPointFileHover(null);
  }, [cancelHoverClear, onClose, unpinPopup, setHoveredFeature]);

  /** The pointer has left a record: the hover clears after a beat, unless a popup is pinned. */
  const clearHoverSoon = useCallback(() => {
    if (popupPinnedRef.current) return;
    cancelHoverClear();
    hoverClearTimer.current = window.setTimeout(() => {
      hoverClearTimer.current = null;
      setHoveredFeature(null);
      setHoveredMapId(null);
    }, 220);
  }, [cancelHoverClear, setHoveredFeature]);

  /**
   * The pointer is on a record: on the map (`source: "map"`, which shows its
   * popup) or on its row in the list (`"list"`, which only highlights it).
   *
   * A pinned popup is one you asked for. Hovering doesn't take it away and
   * doesn't swap it for the next record the pointer crosses: it goes when you
   * close it, or when you open another record.
   */
  const hoverRecord = useCallback(
    (feature: OccurrenceFeature, { source, mapId = null }: { source: "map" | "list"; mapId?: string | null }) => {
      if (popupPinnedRef.current) return;
      // The pointer reaches a record across bare map or another row, and that
      // last move has already queued the hover to clear.
      cancelHoverClear();
      setHoverSource(source);
      if (feature.properties.gbifID !== hoveredIdRef.current) setGroupIndex(0);
      setHoveredFeature(feature);
      setHoveredMapId(mapId);
    },
    [cancelHoverClear, setHoveredFeature]
  );

  /**
   * Open a record's popup and keep it open: a click on its dot or marker, or
   * "Show on map" from the list.
   *
   * @param anchor where the popup hangs for a record with no position of its
   *   own (the imported point that matched it).
   * @param unlessPinned for a record that opens by itself, not by a click: it
   *   leaves a popup the reader opened alone.
   * @returns whether the record was opened.
   */
  const openRecord = useCallback(
    (
      feature: OccurrenceFeature,
      {
        mapId = null,
        anchor,
        unlessPinned = false,
      }: { mapId?: string | null; anchor?: { lng: number; lat: number }; unlessPinned?: boolean } = {}
    ) => {
      if (unlessPinned && popupPinnedRef.current) return false;
      cancelHoverClear();
      setPointFileHover(null);
      setHoverSource("map");
      if (anchor) setHoverAnchor({ gbifID: feature.properties.gbifID, ...anchor });
      setGroupIndex(0);
      setHoveredFeature(feature);
      setHoveredMapId(mapId);
      pinPopup();
      return true;
    },
    [cancelHoverClear, pinPopup, setHoveredFeature]
  );

  /** Open the small popup of an imported point that matched no record. */
  const openPointFilePoint = useCallback(
    (point: { row: number; lat: number; lng: number; panelId: string }) => {
      setHoveredFeature(null);
      setHoveredMapId(null);
      setPointFileHover(point);
      pinPopup();
    },
    [pinPopup, setHoveredFeature]
  );

  /** Step through the records sharing a point. Paging pins the popup: see popupPinned. */
  const pageGroup = useCallback(
    (step: 1 | -1, total: number) => {
      pinPopup();
      setGroupIndex((i) => (i + step + total) % total);
    },
    [pinPopup]
  );

  /** The pointer is on the popup itself, which keeps it from clearing. */
  const holdPopup = useCallback(() => {
    cancelHoverClear();
    setPopupHeld(true);
  }, [cancelHoverClear]);
  const releasePopup = useCallback(() => {
    setPopupHeld(false);
    clearHoverSoon();
  }, [clearHoverSoon]);

  /**
   * Escape closes an open popup; nothing else does but its own close button.
   *
   * Clicking off it used to close it too, which made every click on the map —
   * to measure, to ask what a protected area is, to reach the record you were
   * comparing this one against — take the popup away with it. Reading a record
   * and using the map are the same activity, so the popup stays until it's
   * dismissed, or until another record replaces it.
   */
  useEffect(() => {
    if (!popupPinned) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closePopup();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [popupPinned, closePopup]);

  return {
    hoveredObs,
    setHoveredObs,
    hoveredFeature,
    hoveredMapId,
    hoverSource,
    hoverAnchor,
    pointFileHover,
    groupIndex,
    popupHeld,
    popupPinned,
    hoverRecord,
    openRecord,
    openPointFilePoint,
    pageGroup,
    holdPopup,
    releasePopup,
    clearHoverSoon,
    closePopup,
  };
}

export type RecordHoverState = ReturnType<typeof useRecordHover>;
