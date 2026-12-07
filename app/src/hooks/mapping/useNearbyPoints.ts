"use client";

import { useEffect, useRef, useState } from "react";
import { nearbyPointsParams, type NearbyLayerPoints, type NearbyLayerRequest } from "@/lib/mapping/nearby-layers";

/** The set without a key — the same set when it never held it, so React can skip the render. */
function withoutKey(set: Set<string>, key: string): Set<string> {
  if (!set.has(key)) return set;
  const next = new Set(set);
  next.delete(key);
  return next;
}

/**
 * The records behind every picked species, fetched once per layer key.
 *
 * Answers are kept by key and never dropped, so a key that names the ground as
 * well as the species (as both callers' do) makes going 10 → 50 → 10 km redraw
 * the first answer instead of asking GBIF for it again.
 *
 * @param requests every layer wanted now. Memoise it: a new array is a new
 *   round, which aborts whatever the last one still had in flight.
 */
export function useNearbyPoints(requests: readonly NearbyLayerRequest[]) {
  const [points, setPoints] = useState<Record<string, NearbyLayerPoints>>({});
  /**
   * What has already been fetched, mirrored for the fetch effect to read.
   *
   * The effect must know what it is holding to avoid asking twice, but taking
   * that as a dependency would restart it on its own results.
   */
  const pointsRef = useRef(points);
  useEffect(() => {
    pointsRef.current = points;
  }, [points]);
  /**
   * The layers whose request failed, kept apart from the answers.
   *
   * A failure used to be stored as an empty answer, which the legend and the
   * panel then reported as "0 records" for a species that may have hundreds
   * here — and, being an answer, it was never asked for again.
   */
  const [failed, setFailed] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    const controller = new AbortController();
    for (const request of requests) {
      const layer = request.key;
      if (pointsRef.current[layer]) continue;
      // Asked again, so no longer failed — until this answer says otherwise.
      setFailed((prev) => withoutKey(prev, layer));
      fetch(`/api/nearby-species/points?${nearbyPointsParams(request)}`, { signal: controller.signal })
        .then(async (r) => {
          const body = await r.json();
          if (!r.ok) throw new Error(body?.error ?? `Request failed (${r.status})`);
          setPoints((prev) => ({
            ...prev,
            [layer]: { points: body.points ?? [], total: body.total ?? 0 },
          }));
        })
        .catch((e: unknown) => {
          if (e instanceof DOMException && e.name === "AbortError") return;
          setFailed((prev) => new Set(prev).add(layer));
        });
    }
    return () => controller.abort();
  }, [requests]);

  return { points, failed };
}
