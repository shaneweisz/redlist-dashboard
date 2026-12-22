"use client";

import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { MapRef } from "react-map-gl/maplibre";
import { uncertaintyCircle } from "@/lib/mapping/georeferences";

type Bbox = [number, number, number, number];

/**
 * When the map moves by itself: to the records when they arrive, again when
 * the map is replaced or changes size, and to a nearby search's circle.
 *
 * Never on a filter change. Every rule about when the view may jump is here.
 *
 * @param bbox the extent of every loaded record, as the server computed it.
 * @param nearbyActive the nearby search in view, whose circle the map fits to.
 * @param draggingRadiusRef the search whose ring is being dragged, if any: no fitting during a drag.
 * @returns `fitMapToBbox` to move the map to an extent (false if there is no
 *   map yet), and `fitLoadedMap` to call when a map instance has loaded.
 */
export function useMapFit({
  mapRef,
  bbox,
  splitView,
  fullscreen,
  nearbyActive,
  draggingRadiusRef,
}: {
  mapRef: RefObject<MapRef | null>;
  bbox: Bbox | null;
  splitView: boolean;
  fullscreen: boolean;
  nearbyActive: { id: string; lat: number; lng: number; radiusKm: number } | null | undefined;
  draggingRadiusRef: RefObject<string | null>;
}) {
  const fitMapToBbox = useCallback((target: [number, number, number, number]) => {
    const map = mapRef.current;
    if (!map) return false;
    const [minLon, minLat, maxLon, maxLat] = target;
    if (minLon === maxLon && minLat === maxLat) {
      map.flyTo({ center: [minLon, minLat], zoom: 10, duration: 500 });
    } else {
      map.fitBounds([[minLon, minLat], [maxLon, maxLat]], { padding: 40, maxZoom: 14, duration: 500 });
    }
    return true;
  }, [mapRef]);

  /**
   * Bring the radius into view when it is asked for, and when it changes.
   *
   * Drawn to scale and left alone, a 10 km circle on a map fitted to a species'
   * whole range is a few pixels across — technically the answer and no use as
   * one. Fitting to the circle is what makes "within 10 km" a place rather than
   * a number. Keyed on the search and its radius, so switching to another
   * question's tab takes you to where that question was asked, and panning away
   * to look at something is not undone on the next render.
   */
  const fittedNearbyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!nearbyActive) {
      fittedNearbyRef.current = null;
      return;
    }
    const key = `${nearbyActive.id},${nearbyActive.radiusKm}`;
    if (fittedNearbyRef.current === key) return;
    // Not while the ring is being dragged. Fitting to the circle mid-drag zooms
    // the map out from under the pointer, which makes the pointer further away
    // in kilometres, which fits the map out again: every drag ran away to the
    // widest radius on offer. Marked as fitted so letting go doesn't jump the
    // view either — the reader is already looking at the circle they drew.
    if (draggingRadiusRef.current) {
      fittedNearbyRef.current = key;
      return;
    }
    // Twice the circle, not the circle itself. Fitted tight, the ring reaches
    // the edges of the map and there is nowhere left to drag it out to — a
    // radius could only ever be made smaller. At half the width it is still
    // unmistakably the subject, and 10 km can be pulled out to 100.
    const ring = uncertaintyCircle(
      nearbyActive.lat,
      nearbyActive.lng,
      nearbyActive.radiusKm * 2000
    ).coordinates[0];
    const lons = ring.map((c) => c[0]);
    const lats = ring.map((c) => c[1]);
    if (fitMapToBbox([Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)])) {
      fittedNearbyRef.current = key;
    }
  }, [nearbyActive, fitMapToBbox, draggingRadiusRef]);

  // Track whether we've fitted bounds for the current bbox
  const fittedBboxRef = useRef<string | null>(null);
  const pendingBboxRef = useRef<[number, number, number, number] | null>(null);

  // Reset fitted state when split view toggles (new map instances are mounted)
  const prevSplitViewRef = useRef(splitView);
  useEffect(() => {
    if (prevSplitViewRef.current !== splitView) {
      prevSplitViewRef.current = splitView;
      fittedBboxRef.current = null;
      // Back to one map: it is a new instance, to be fitted when it loads.
      // Into split view there is nothing to fit, the two maps are given a view.
      if (bbox && !splitView) {
        pendingBboxRef.current = bbox;
      }
    }
  }, [splitView, bbox]);

  // Entering or leaving fullscreen changes the map's size dramatically, and a
  // map keeps its centre and zoom when it resizes — so on a species whose
  // records sit off to one side, the change can slide them straight out of
  // view. Re-fit to the data once the new layout has settled.
  const prevFullscreenRef = useRef(fullscreen);
  useEffect(() => {
    if (prevFullscreenRef.current === fullscreen) return;
    prevFullscreenRef.current = fullscreen;
    if (!bbox) return;
    const timer = window.setTimeout(() => {
      mapRef.current?.resize();
      if (!fitMapToBbox(bbox)) pendingBboxRef.current = bbox;
    }, 80);
    return () => window.clearTimeout(timer);
  }, [fullscreen, bbox, fitMapToBbox, mapRef]);

  // Fit bounds when the (unfiltered) bbox changes (may need to wait for map to
  // be ready) — deliberately keyed on `bbox` (the server-computed extent of
  // every loaded record), not a filtered subset: re-fitting to whatever's left
  // after toggling a filter checkbox felt jarring, since the view would jump
  // every time. The map now only re-fits on genuinely new data (a new species,
  // or loading a larger sample), not on filter changes.
  useEffect(() => {
    if (!bbox) return;
    const key = bbox.join(",");
    if (fittedBboxRef.current === key) return;
    if (fitMapToBbox(bbox)) {
      fittedBboxRef.current = key;
      pendingBboxRef.current = null;
    } else {
      // Map not ready yet — store as pending for onLoad
      pendingBboxRef.current = bbox;
    }
  }, [bbox, fitMapToBbox]);

  /**
   * Fit whenever a map instance loads, not only when a fit was left pending.
   *
   * The panel swaps the map out for a spinner while occurrences are fetching,
   * so every refetch — fetching the records without coordinates, loading more —
   * mounts a brand new map at its default world view. The fit-once-per-bbox
   * guard then skips it, because that bbox was already fitted on the previous
   * instance, and the species' records end up as specks somewhere off-centre.
   */
  const fitLoadedMap = useCallback(() => {
    // Split view's maps are given their view (the one the single map had), so
    // a map loading there is already where it should be, unless new records
    // arrived while it was away and left a fit pending.
    const target = splitView ? pendingBboxRef.current : (pendingBboxRef.current ?? bbox);
    if (!target) return;
    if (fitMapToBbox(target)) {
      fittedBboxRef.current = target.join(",");
      pendingBboxRef.current = null;
    }
  }, [bbox, fitMapToBbox, splitView]);

  return { fitMapToBbox, fitLoadedMap };
}
