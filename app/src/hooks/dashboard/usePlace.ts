"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { RedListSpecies } from "@/hooks/useRedListSpeciesQuery";
import { siteReady } from "@/lib/checklist/from-place";
import { NEARBY_CHECKLIST_LIMIT, type NearbyKeysResult } from "@/lib/mapping/nearby-species";
import { formatPlace, type DashboardPlace, type PlaceFilter } from "@/lib/place";
import type { PlaceSummary } from "@/lib/place-summary";

/** What a place holds: every species GBIF has records of there (docs/specs/place.md, R5). */
export interface PlaceAnswer {
  /** Each species' key (a row's gbif_species_key) and its records in the place. */
  records: ReadonlyMap<string, number>;
  /** Records in the place across all taxa. */
  totalRecords: number;
  /** The place holds more species than a request returns: these are its most recorded. */
  truncated: boolean;
  /** When GBIF's limit on species was reached: the fewest records a listed species has here. */
  minRecords: number | null;
  /** The place's species by the dashboard's lists (R21); null if that could not be counted. */
  summary: PlaceSummary | null;
  /** A protected area searched on a boundary cut down to what GBIF accepts. */
  simplified: boolean;
  /** A protected area's own name, as WDPA has it. */
  siteName: string | null;
  /** A protected area's boundary as it was searched (WKT), for a link to its checklist. */
  wkt: string | null;
  /** The same boundary as GeoJSON, for a map to draw. */
  boundary: GeoJSON.MultiPolygon | null;
}

export interface PlaceState {
  /** The place in the URL (null when the filter is off). */
  filter: PlaceFilter | null;
  loading: boolean;
  error: string | null;
  /** The answer for the current place, once it has arrived. */
  answer: PlaceAnswer | null;
  /** Ask again, after a failure. */
  retry: () => void;
}

const NO_SPECIES = () => false;

/** A failure a second ask would only repeat. */
class FinalError extends Error {}

/**
 * The last few places answered: one previewed on the map and then opened, or
 * come back to, is not asked for twice.
 */
const answered = new Map<string, PlaceAnswer>();
const ANSWERS_KEPT = 6;

/** The species recorded in a place: from those just answered, or asked of /api/nearby-species. */
export async function askPlace(place: DashboardPlace, signal: AbortSignal): Promise<PlaceAnswer> {
  const key = formatPlace(place);
  const held = answered.get(key);
  if (held) return held;
  const answer = await fetchPlace(place, signal);
  // An answer with a part missing is asked for again.
  if (!answer.truncated || answer.minRecords != null) {
    answered.set(key, answer);
    if (answered.size > ANSWERS_KEPT) answered.delete(answered.keys().next().value!);
  }
  return answer;
}

async function fetchPlace(place: DashboardPlace, signal: AbortSignal): Promise<PlaceAnswer> {
  const params = new URLSearchParams({ lat: String(place.lat), lng: String(place.lng) });
  let simplified = false;
  let siteName: string | null = null;
  let wkt: string | null = null;
  let boundary: GeoJSON.MultiPolygon | null = null;
  if (place.kind === "circle") {
    params.set("radiusKm", String(place.radiusKm));
  } else {
    // The site's whole boundary, by its id (R3); waited on for 20 seconds.
    let park;
    try {
      park = await siteReady(place.siteId, place, signal);
    } catch (e) {
      if (signal.aborted) throw e;
      throw new Error("The protected area's boundary could not be loaded from WDPA");
    }
    if (!park) throw new FinalError("WDPA has no boundary for this protected area, or it cannot be searched");
    params.set("geometry", park.ready.wkt);
    simplified = park.ready.simplified;
    siteName = park.site.name;
    wkt = park.ready.wkt;
    boundary = park.ready.geometry;
  }
  params.set("scope", "all");
  params.set("limit", String(NEARBY_CHECKLIST_LIMIT));
  params.set("keys", "1");
  const r = await fetch(`/api/nearby-species?${params}`, { signal }).catch((e: unknown) => {
    if (signal.aborted) throw e;
    throw new Error("The species recorded here could not be loaded");
  });
  const body = await r.json().catch(() => null);
  // The route's own reason when it gives one ("geometry is too long for GBIF to accept").
  // The route asked GBIF in full, with its own second tries: asking again is that much again.
  if (!r.ok || !body) throw new FinalError(body?.error ?? "The species recorded here could not be loaded");
  const result = body as NearbyKeysResult;
  return {
    records: new Map(result.keys),
    totalRecords: result.totalRecords,
    truncated: result.truncated,
    minRecords: result.minRecords ?? null,
    summary: result.summary ?? null,
    simplified,
    siteName,
    wkt,
    boundary,
  };
}

/**
 * The Place filter: the species GBIF has records of in a place.
 *
 * Asked once per place (every species there, as keys) and applied in the
 * browser like any other filter, by a row's gbif_species_key, so every chart,
 * the map and the list count the same species. Only the current place's answer
 * ever applies: while it is on its way the charts and list show spinners, and
 * if it fails no species are listed and the list, the chip and the card say why (R8).
 */
export function usePlace(filter: PlaceFilter | null) {
  const place = filter?.place ?? null;
  const [attempt, setAttempt] = useState(0);
  const key = place ? `${formatPlace(place)}#${attempt}` : "";
  const [result, setResult] = useState<{ key: string; answer?: PlaceAnswer; error?: string } | null>(null);

  useEffect(() => {
    if (!place || !key) return;
    const controller = new AbortController();
    askPlace(place, controller.signal)
      // Asked once more before saying so, where that could help: a dropped connection, or WDPA's.
      .catch((e: unknown) => {
        if (controller.signal.aborted || e instanceof FinalError) throw e;
        return askPlace(place, controller.signal);
      })
      .then((answer) => setResult({ key, answer }))
      .catch((e: unknown) => {
        if (controller.signal.aborted) return;
        setResult({ key, error: e instanceof Error ? e.message : "The place could not be loaded" });
      });
    // The answer goes with the place: one cleared and picked again is asked
    // again, not shown its old answer (or its old failure) while it loads.
    return () => {
      controller.abort();
      setResult(null);
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps -- key is the place, as its address

  const current = result?.key === key ? result : null;
  const answer = current?.answer ?? null;
  const failed = !!current?.error;
  /**
   * The predicate speciesFilter applies ("place" axis), or undefined while the
   * filter is off or its answer is on the way. A place that failed passes no
   * species: the page is under the place's name, and a list of the world's
   * species there would read as the place's (R8).
   */
  const matchesPlace = useMemo(
    () => (answer
      ? (s: RedListSpecies) => s.gbif_species_key != null && answer.records.has(s.gbif_species_key)
      : failed ? NO_SPECIES : undefined),
    [answer, failed]
  );
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const state: PlaceState = useMemo(() => ({
    filter,
    loading: !!place && current == null,
    error: current?.error ?? null,
    answer,
    retry,
  }), [filter, place, current, answer, retry]);
  return { placeState: state, matchesPlace };
}

/**
 * A place not opened yet, counted for the map's panel (R21): asked once the
 * pick has rested, so dragging a circle or clicking about asks once.
 */
export function usePlacePreview(place: DashboardPlace | null): { answer: PlaceAnswer | null; loading: boolean } {
  const key = place ? formatPlace(place) : "";
  const [result, setResult] = useState<{ key: string; answer: PlaceAnswer | null } | null>(null);
  useEffect(() => {
    if (!place || !key) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      askPlace(place, controller.signal)
        .then((answer) => setResult({ key, answer }))
        // A preview that fails says nothing: opening the place says why.
        .catch(() => { if (!controller.signal.aborted) setResult({ key, answer: null }); });
    }, PREVIEW_REST_MS);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps -- key is the place, as its address
  const current = result?.key === key ? result : null;
  return { answer: current?.answer ?? null, loading: !!place && current == null };
}
const PREVIEW_REST_MS = 600;
