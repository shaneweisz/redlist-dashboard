"use client";

import { useState, useEffect, useCallback } from "react";
import type { MapRef, ViewStateChangeEvent } from "react-map-gl/maplibre";
import { type BasemapKey } from "@/lib/mapping/basemaps";
import { shownArea, type MapArea } from "@/lib/mapping/map-area";
import type { RefObject } from "react";

/**
 * How the map is being looked at: the basemap, split view and its date, the
 * view the two split maps share, and the part of the world on screen.
 */
export function useMapView({
  assessmentDate,
  mapRef,
}: {
  assessmentDate: string | null | undefined;
  mapRef: RefObject<MapRef | null>;
}) {
  // The street map by default, though the other maps open on Hybrid: this one
  // opens on a species' whole range, in hundreds of small dots, which imagery's
  // own colours compete with. Zoomed in, it names parks and reserves. What is
  // on the ground at one record is Hybrid's to answer, from the picker.
  const [basemap, setBasemap] = useState<BasemapKey>("streets");

  /**
   * Whether the basemap list is showing, or just its icon.
   *
   * Folded to one button until asked for. Six basemap names down the side of
   * the map is a lot of furniture for a choice most people make once, if ever.
   */
  const [basemapOpen, setBasemapOpen] = useState(false);

  const [splitView, setSplitViewState] = useState(false);

  const [splitDate, setSplitDate] = useState<string>(assessmentDate?.split("T")[0] || "");

  const [sharedViewState, setSharedViewState] = useState({ longitude: 0, latitude: 20, zoom: 1.5 });

  /** The part of the world on screen, once the map has moved. */
  const [viewArea, setViewArea] = useState<MapArea | null>(null);

  /**
   * Split view opens on what the single map was showing.
   *
   * Its two maps share one view, held here. Left at its starting value that
   * view is the whole world, whatever the species' records cover. Each of the
   * two is half as wide as the map it replaces, so the view is taken one zoom
   * level out: the same ground stays in sight.
   */
  const setSplitView = useCallback(
    (open: boolean) => {
      const map = mapRef.current?.getMap();
      if (open && map) {
        const centre = map.getCenter();
        setSharedViewState({ longitude: centre.lng, latitude: centre.lat, zoom: Math.max(0, map.getZoom() - 1) });
      }
      setSplitViewState(open);
    },
    [mapRef]
  );

  // Handle view state change for split view sync
  const handleMoveForSync = useCallback((e: ViewStateChangeEvent) => {
    setSharedViewState({
      longitude: e.viewState.longitude,
      latitude: e.viewState.latitude,
      zoom: e.viewState.zoom,
    });
  }, []);

  // What split view's maps show, once they have settled on the shared view.
  useEffect(() => {
    if (!splitView) return;
    const timer = window.setTimeout(() => {
      const map = mapRef.current?.getMap();
      if (map) setViewArea(shownArea(map));
    }, 150);
    return () => window.clearTimeout(timer);
  }, [splitView, sharedViewState, mapRef]);

  return {
    basemap,
    setBasemap,
    basemapOpen,
    setBasemapOpen,
    splitView,
    setSplitView,
    splitDate,
    setSplitDate,
    sharedViewState,
    viewArea,
    setViewArea,
    handleMoveForSync,
  };
}

export type MapViewState = ReturnType<typeof useMapView>;
