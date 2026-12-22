"use client";

import { useState, useRef } from "react";
import { type NearbyPoint } from "@/lib/mapping/nearby-species";
import type { NearbySearch } from "@/hooks/mapping/useNearbySearches";

/**
 * A nearby search as it is handled on the map: the neighbour's record whose
 * panel is open, the ring being dragged to change the radius, and whether its
 * part of the legend is open.
 */
export function useNearbyOnMap({
  nearbyActiveId,
  nearbyActive,
}: {
  nearbyActiveId: string | null;
  nearbyActive: NearbySearch | null;
}) {
  /**
   * The neighbours' records under the last click, and which of them is showing.
   *
   * A list rather than one record, because these stack: a locality collected
   * from repeatedly puts several dots on the same pixel, and with only the top
   * one clickable the ones underneath were unreachable — the same problem the
   * map's own records solve by paging, so this pages the same way.
   */
  const [nearbyShownGroup, setNearbyShownGroup] = useState<NearbyPoint[]>([]);

  const [nearbyShownIndex, setNearbyShownIndex] = useState(0);

  const nearbyShown = nearbyShownGroup[Math.min(nearbyShownIndex, nearbyShownGroup.length - 1)] ?? null;

  /** Whether the legend's nearby-species list is rolled up. */
  const [nearbyLegendOpen, setNearbyLegendOpen] = useState(true);

  /**
   * The search whose ring is being dragged, and whether the pointer is over one.
   *
   * The circle is the radius made visible, so it is also the way to change it:
   * a control that draws the answer and can't be pulled is asking to be pulled.
   * The buttons stay as the distances people ask for most.
   */
  const [draggingRadius, setDraggingRadius] = useState<string | null>(null);

  /**
   * The same fact, in a ref.
   *
   * The fit-to-the-circle effect has to know that a drag is in progress the
   * moment it starts, and state reaches an effect a render later — long enough
   * for the first radius change to refit the map, which moves the ground under
   * the pointer, which changes the radius again. The ring ran away to the
   * widest setting every time.
   */
  const draggingRadiusRef = useRef<string | null>(null);

  const [hoveringRing, setHoveringRing] = useState(false);

  // The record panel opened from a neighbour's dot belongs to the search that
  // drew it, so switching search or radius puts it away rather than leaving a
  // point described that the map is no longer drawing.
  const nearbyDrawnKey = `${nearbyActiveId},${nearbyActive?.radiusKm}`;

  const lastNearbyDrawnKey = useRef(nearbyDrawnKey);

  if (lastNearbyDrawnKey.current !== nearbyDrawnKey) {
    lastNearbyDrawnKey.current = nearbyDrawnKey;
    if (nearbyShownGroup.length) setNearbyShownGroup([]);
  }

  return {
    nearbyShownGroup,
    setNearbyShownGroup,
    nearbyShownIndex,
    setNearbyShownIndex,
    nearbyShown,
    nearbyLegendOpen,
    setNearbyLegendOpen,
    draggingRadius,
    setDraggingRadius,
    draggingRadiusRef,
    hoveringRing,
    setHoveringRing,
  };
}

export type NearbyOnMapState = ReturnType<typeof useNearbyOnMap>;
