"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { elevationAt } from "@/lib/mapping/elevation";

/**
 * The map's two tools that take over a click: measuring a path, and asking
 * what is at a point (its coordinates and the ground's height).
 */
export function useMapTools() {
  /** Whether the map's tools menu — EOO/AOO and measuring — is showing. */
  const [toolsOpen, setToolsOpen] = useState(false);

  /**
   * What's at the point last right-clicked: its coordinates and elevation.
   *
   * Elevation is here because it's the constraint a specimen label gives you
   * that a locality description doesn't: "1900 m" is checkable against the
   * ground before you place a point, and having to leave the map to check it is
   * how it stops being checked. What an overlay says of the spot answers a left
   * click instead — see useMapOverlays.
   */
  const [pointQuery, setPointQuery] = useState<{
    panelId: string;
    lng: number;
    lat: number;
    elevation: number | null;
    elevationLoading: boolean;
  } | null>(null);

  const pointQueryId = useRef(0);

  /** Copied-to-clipboard acknowledgement, cleared on a timer. */
  const [copiedPoint, setCopiedPoint] = useState(false);

  /**
   * The measuring tool: the points clicked so far, along the ground.
   *
   * Started from the right-click menu, like Google Maps, because it's a mode —
   * while it's on, a left click adds a vertex rather than doing what a left
   * click normally does, and that needs to have been asked for.
   */
  const [measure, setMeasure] = useState<[number, number][] | null>(null);

  /**
   * Ask what a spot is — from a right click, or from a long press.
   *
   * Split out from the right-click handler because a phone has no right button:
   * holding a finger on the map is the gesture that means the same thing, and
   * both need the identical query rather than a second, thinner one.
   */
  const openPointQuery = useCallback((lng: number, lat: number, panelId: string) => {
    if (measure) return;
    const query = ++pointQueryId.current;
    // A second right-click while the first is in flight wins; without the guard
    // a slow answer would overwrite the panel you're already reading.
    const isCurrent = () => query === pointQueryId.current;
    setCopiedPoint(false);
    setPointQuery({ panelId, lng, lat, elevation: null, elevationLoading: true });

    elevationAt(lng, lat)
      .then((metres) => {
        if (!isCurrent()) return;
        setPointQuery((prev) => (prev ? { ...prev, elevation: metres, elevationLoading: false } : prev));
      })
      .catch(() => {
        if (!isCurrent()) return;
        setPointQuery((prev) => (prev ? { ...prev, elevation: null, elevationLoading: false } : prev));
      });

  }, [measure]);

  const copyPoint = useCallback((lat: number, lng: number) => {
    navigator.clipboard?.writeText(`${lat.toFixed(5)}, ${lng.toFixed(5)}`).then(
      () => {
        setCopiedPoint(true);
        window.setTimeout(() => setCopiedPoint(false), 1500);
      },
      () => setCopiedPoint(false)
    );
  }, []);

  // Escape ends measuring, the way it dismisses every other mode here.
  useEffect(() => {
    if (!measure) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMeasure(null);
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [measure]);

  return {
    toolsOpen,
    setToolsOpen,
    pointQuery,
    setPointQuery,
    copiedPoint,
    measure,
    setMeasure,
    openPointQuery,
    copyPoint,
  };
}

export type MapToolsState = ReturnType<typeof useMapTools>;
