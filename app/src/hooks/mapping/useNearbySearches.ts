"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { uncertaintyCircle } from "@/lib/mapping/georeferences";
import { assignPickedColors, nearbyPointsCollection, type NearbyLayerRequest } from "@/lib/mapping/nearby-layers";
import {
  decodeNearbySearches,
  encodeNearbySearches,
  NEARBY_MAX_PICKED,
  NEARBY_MAX_SEARCHES,
  NEARBY_RADIUS_DEFAULT,
  type NearbyRadiusKm,
} from "@/lib/mapping/nearby-species";
import { useNearbyPoints } from "./useNearbyPoints";

/**
 * One "what is near here" question: where it was asked, how wide, and of what.
 *
 * Its id is what the tab, the map's pin and the drawn layers all key off, so a
 * search can be closed or reordered without any of them following a position.
 */
export type NearbySearch = {
  id: string;
  lat: number;
  lng: number;
  /** The record it was opened from, named in the panel. "" when it was ground. */
  recordName: string;
  radiusKm: NearbyRadiusKm;
  /** The neighbours this question has put on the map. */
  picked: { key: string; name: string; commonName: string | null }[];
};

/**
 * What one drawn species is called on the map: the search, its radius and the
 * species. The radius is part of it because a species' records within 10 km are
 * a different set from its records within 50, and both are worth keeping — so
 * going 10 → 50 → 10 km redraws the first answer instead of asking GBIF for it
 * again, and two searches over the same species keep their own sets.
 */
export function nearbyLayerKey(search: { id: string; radiusKm: number }, speciesKey: string) {
  return `${search.id}|${search.radiusKm}|${speciesKey}`;
}

/**
 * The species map's "what is near here" searches: the questions asked, which
 * one is being read, what each has drawn, and all of it as map data.
 *
 * @param onShow called with the search to bring forward (its tab), or null
 *   when the last one has been closed. Keep it stable.
 */
export function useNearbySearches(onShow: (searchId: string | null) => void) {
  /**
   * The spots the "recorded nearby" panel is describing, one per question.
   *
   * A list rather than a single point, because the question people actually
   * arrive with is comparative: what is around this record, and what is around
   * the site a valley away that is being proposed for something. Each search
   * keeps its own radius and its own drawn neighbours, takes a tab of its own,
   * and is marked on the map — the active one's pin filled in, the rest waiting
   * where they were asked.
   *
   * Held here rather than with the popup that opened it so a search outlives
   * it: you ask what else is here, then carry on clicking around the map with
   * the answer still up beside it.
   */
  const [nearbySearches, setNearbySearches] = useState<NearbySearch[]>([]);

  /** Which search the panel and the map are currently answering for. */
  const [nearbyActiveId, setNearbyActiveId] = useState<string | null>(null);
  /**
   * The searches the link that opened this page was carrying.
   *
   * Fullscreen is a page of its own, so entering and leaving it is a real
   * navigation and everything held in the map component goes with it. The
   * questions themselves ride across in `near`, put there by whichever link
   * was clicked; read once, on mount, because after that this hook owns them.
   * What each search had drawn is not restored — that is a click, and species
   * keys do not belong in an address bar.
   */
  useEffect(() => {
    const carried = decodeNearbySearches(new URLSearchParams(window.location.search).get("near"));
    if (carried.length === 0) return;
    const restored = carried.map((at, i) => ({
      id: `url${i}`,
      recordName: "",
      picked: [],
      ...at,
    }));
    setNearbySearches(restored);
    setNearbyActiveId(restored[restored.length - 1].id);
    onShow(restored[restored.length - 1].id);
    // Once, on mount: see above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * Picked species currently switched off in the legend.
   *
   * Hiding is not un-picking: the list in the panel still shows what you chose
   * and its colour, and the records are already fetched, so switching one back
   * on is instant. It is the same distinction the map's own layers make between
   * a checkbox and removing a thing.
   */
  const [nearbyHidden, setNearbyHidden] = useState<Set<string>>(new Set());

  /** The search the panel is showing, or null when none has been asked. */
  const nearbyActive = useMemo(
    () => nearbySearches.find((s) => s.id === nearbyActiveId) ?? null,
    [nearbySearches, nearbyActiveId]
  );

  /** A colour per species the active search has picked. */
  const nearbyColors = useMemo(() => assignPickedColors(nearbyActive?.picked ?? []), [nearbyActive]);

  /**
   * Ask what is near a point.
   *
   * The same spot asked twice is the same question, so it comes forward rather
   * than opening a second tab that would say the same thing — a record's panel
   * and a right-click on the record's own dot are two ways to the same circle.
   */
  const openNearbySearch = useCallback(
    (at: { lat: number; lng: number; recordName: string }) => {
      // "The same spot" is generous — 5e-4° is about 50 m, three orders of
      // magnitude inside the narrowest radius on offer, so two clicks at what
      // anyone would call the same place ask one question rather than opening
      // a pair of tabs whose answers are identical.
      const same = nearbySearches.find(
        (s) => Math.abs(s.lat - at.lat) < 5e-4 && Math.abs(s.lng - at.lng) < 5e-4
      );
      if (same) {
        setNearbyActiveId(same.id);
        onShow(same.id);
        return;
      }
      const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      // Past a handful the tab strip stops being readable, so the oldest
      // question makes way — the same bargain the picked-species palette makes.
      setNearbySearches((prev) =>
        [...prev, { id, ...at, radiusKm: NEARBY_RADIUS_DEFAULT, picked: [] }].slice(-NEARBY_MAX_SEARCHES)
      );
      setNearbyActiveId(id);
      onShow(id);
    },
    [nearbySearches, onShow]
  );

  /** Close one search; the tab strip falls back to the one beside it. */
  const closeNearbySearch = useCallback(
    (id: string) => {
      const rest = nearbySearches.filter((s) => s.id !== id);
      setNearbySearches(rest);
      if (nearbyActiveId !== id) return;
      const next = rest[rest.length - 1] ?? null;
      setNearbyActiveId(next?.id ?? null);
      onShow(next?.id ?? null);
    },
    [nearbySearches, nearbyActiveId, onShow]
  );

  const setNearbyRadius = useCallback((id: string, km: NearbyRadiusKm) => {
    setNearbySearches((prev) => prev.map((s) => (s.id === id ? { ...s, radiusKm: km } : s)));
  }, []);

  const toggleNearbyPicked = useCallback(
    (searchId: string, species: { key: string; name: string; commonName: string | null }) => {
      setNearbySearches((prev) =>
        prev.map((s) => {
          if (s.id !== searchId) return s;
          if (s.picked.some((p) => p.key === species.key)) {
            setNearbyHidden((hidden) => {
              const layer = nearbyLayerKey(s, species.key);
              if (!hidden.has(layer)) return hidden;
              const next = new Set(hidden);
              next.delete(layer);
              return next;
            });
            return { ...s, picked: s.picked.filter((p) => p.key !== species.key) };
          }
          // Past the palette the map stops being readable, so the oldest pick
          // makes way rather than the newest being silently refused.
          return { ...s, picked: [...s.picked, species].slice(-NEARBY_MAX_PICKED) };
        })
      );
    },
    []
  );

  /**
   * One request per picked species, across every search.
   *
   * Nothing already held is asked for again: re-picking a species, going back
   * to a radius, or returning to an earlier tab all draw from what is already
   * here. Every search fetches, not only the one on screen, so switching tabs
   * shows its neighbours at once. And every change to the searches asks again
   * for what isn't held, a layer that failed last time included, so anything
   * that changes them is a retry.
   */
  const requests = useMemo<NearbyLayerRequest[]>(
    () =>
      nearbySearches.flatMap((search) =>
        search.picked.map((picked) => ({
          key: nearbyLayerKey(search, picked.key),
          speciesKey: picked.key,
          where: { lat: search.lat, lng: search.lng, radiusKm: search.radiusKm },
        }))
      ),
    [nearbySearches]
  );
  const { points: nearbyPoints, failed: nearbyFailed } = useNearbyPoints(requests);

  /** Every search's circle, tagged with whether it is the one being read. */
  const nearbyRingsGeoJson = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: "FeatureCollection",
      features: nearbySearches.map((search) => ({
        type: "Feature" as const,
        properties: { id: search.id, active: search.id === nearbyActiveId },
        geometry: uncertaintyCircle(search.lat, search.lng, search.radiusKm * 1000),
      })),
    }),
    [nearbySearches, nearbyActiveId]
  );

  /** The active search's picked species' records, less the ones switched off. */
  const nearbyPointsGeoJson = useMemo<GeoJSON.FeatureCollection>(
    () =>
      nearbyPointsCollection(
        (nearbyActive?.picked ?? [])
          .map((p) => ({ key: nearbyLayerKey(nearbyActive!, p.key), color: nearbyColors[p.key] }))
          .filter((layer) => !nearbyHidden.has(layer.key)),
        nearbyPoints
      ),
    [nearbyActive, nearbyPoints, nearbyColors, nearbyHidden]
  );

  /** The open searches, as the links carry them. */
  const nearbyParam = useMemo(() => encodeNearbySearches(nearbySearches), [nearbySearches]);

  return {
    nearbySearches,
    nearbyActiveId,
    setNearbyActiveId,
    nearbyActive,
    nearbyColors,
    nearbyPoints,
    nearbyFailed,
    nearbyHidden,
    setNearbyHidden,
    openNearbySearch,
    closeNearbySearch,
    setNearbyRadius,
    toggleNearbyPicked,
    nearbyRingsGeoJson,
    nearbyPointsGeoJson,
    nearbyParam,
  };
}

export type NearbySearchesState = ReturnType<typeof useNearbySearches>;
