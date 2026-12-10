"use client";

import { useEffect, useState } from "react";
import {
  NEARBY_CHECKLIST_LIMIT,
  type NearbyChecklistSpecies,
  type NearbyRadiusKm,
  type NearbyResult,
  type NearbyScope,
  type NearbySpecies,
} from "@/lib/mapping/nearby-species";

/**
 * The species recorded around a point (or inside a boundary), fetched from
 * /api/nearby-species — shared by the species map's neighbours panel and the
 * /mapping explore panel.
 *
 * Loading isn't state of its own: it's "what I'm holding doesn't match what's
 * being asked", which the tag makes a comparison rather than a flag to keep in
 * step. That also settles what the panel shows mid-flight — switching 10 km to
 * 50 km blanks the old list instead of leaving it up, labelled 50, until the
 * new one lands.
 */
export function useNearbySpeciesResult<Full extends boolean = false>({
  lat,
  lng,
  radiusKm,
  area,
  scope,
  excludeGbifKey,
  full,
  month,
  enabled = true,
}: {
  lat: number;
  lng: number;
  radiusKm: NearbyRadiusKm;
  area?: { wkt: string } | null;
  scope: NearbyScope;
  excludeGbifKey?: string | null;
  /**
   * The whole list (a checklist), not the panel's commonest few hundred — and
   * each species then only what a checklist keeps (NearbyChecklistSpecies).
   */
  full?: Full;
  /**
   * With `full`: the month it is (1–12), to have each species' records around
   * it in the last ten years too, which a checklist ranks by.
   */
  month?: number;
  /** False to ask nothing (a checklist that already holds its list). */
  enabled?: boolean;
}) {
  type Result = NearbyResult<Full extends true ? NearbyChecklistSpecies : NearbySpecies>;
  const [answer, setAnswer] = useState<{ key: string; result?: Result; error?: string } | null>(null);
  const key = `${lat},${lng},${area ? area.wkt : radiusKm},${scope},${excludeGbifKey ?? ""},${!!full},${month ?? ""}`;
  const wkt = area?.wkt;

  useEffect(() => {
    if (!enabled) return;
    // A radius switched twice quickly would otherwise be free to land in the
    // order the network felt like, not the order it was asked in.
    const controller = new AbortController();
    // Held for a moment first. The radius is dragged on the map a kilometre at
    // a time, and asking GBIF to facet a radius search for every frame of that
    // is dozens of queries to answer the one the reader stops on.
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ lat: String(lat), lng: String(lng) });
      // A boundary replaces the radius rather than narrowing it; sending both
      // would ask GBIF for the part of the park within 10 km of the click.
      if (wkt) params.set("geometry", wkt);
      else params.set("radiusKm", String(radiusKm));
      if (scope !== "threatened") params.set("scope", scope);
      if (excludeGbifKey) params.set("exclude", excludeGbifKey);
      if (full) params.set("limit", String(NEARBY_CHECKLIST_LIMIT));
      if (full && month) params.set("month", String(month));
      fetch(`/api/nearby-species?${params}`, { signal: controller.signal })
        .then(async (r) => {
          const body = await r.json();
          // An answer without a species list is a failure however it arrived: the
          // panel and the checklist both read the list straight off it.
          if (!r.ok || !Array.isArray(body?.species)) throw new Error(body?.error ?? `Request failed (${r.status})`);
          setAnswer({ key, result: body as Result });
        })
        .catch((e: unknown) => {
          if (e instanceof DOMException && e.name === "AbortError") return;
          setAnswer({ key, error: e instanceof Error ? e.message : "Lookup failed" });
        });
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [lat, lng, radiusKm, wkt, scope, excludeGbifKey, full, month, enabled, key]);

  return {
    loading: answer?.key !== key,
    result: answer?.key === key ? answer.result : undefined,
    error: answer?.key === key ? answer.error : undefined,
  };
}
