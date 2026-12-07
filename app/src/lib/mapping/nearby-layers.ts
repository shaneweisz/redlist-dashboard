/**
 * What both nearby maps draw from a picked species: its colour, the request
 * for its records, and the records as one GeoJSON layer. Shared by the species
 * map's nearby searches and the standalone /mapping view, which ask the same
 * route and paint the same dots.
 */

import { NEARBY_PICKED_COLORS, type NearbyPoint, type NearbyWhere } from "./nearby-species";

/** One picked species' records, as the points route answered. */
export interface NearbyLayerPoints {
  points: NearbyPoint[];
  total: number;
}

/** One picked species over one patch of ground: what to ask for, and the key its answer is kept under. */
export interface NearbyLayerRequest {
  key: string;
  speciesKey: string;
  where: NearbyWhere;
}

/**
 * A colour for each picked species, by its place among the picks: the palette
 * in order. Un-picking one moves every later pick up a colour, on the map and
 * in the legend together.
 */
export function assignPickedColors(picked: readonly { key: string }[]): Record<string, string> {
  const out: Record<string, string> = {};
  const taken = new Set<string>();
  for (const p of picked) {
    const free = NEARBY_PICKED_COLORS.find((c) => !taken.has(c)) ?? NEARBY_PICKED_COLORS[0];
    out[p.key] = free;
    taken.add(free);
  }
  return out;
}

/** The points route's query for one layer: a radius or a boundary, and the species. */
export function nearbyPointsParams(request: Pick<NearbyLayerRequest, "speciesKey" | "where">): URLSearchParams {
  const { where } = request;
  return "wkt" in where
    ? new URLSearchParams({ speciesKey: request.speciesKey, geometry: where.wkt })
    : new URLSearchParams({
        lat: String(where.lat),
        lng: String(where.lng),
        radiusKm: String(where.radiusKm),
        speciesKey: request.speciesKey,
      });
}

/**
 * Every drawn layer's records as one collection. Each feature names its layer
 * and its index in it, which is how a click finds the record again
 * (groupNearbyFeatures), and carries its colour so one map layer draws them all.
 */
export function nearbyPointsCollection(
  layers: readonly { key: string; color: string }[],
  points: Record<string, NearbyLayerPoints>
): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: layers.flatMap((layer) =>
      (points[layer.key]?.points ?? []).map((pt, i) => ({
        type: "Feature" as const,
        properties: { nearbyKey: layer.key, nearbyIndex: i, color: layer.color },
        geometry: { type: "Point" as const, coordinates: [pt.lng, pt.lat] },
      }))
    ),
  };
}
