/**
 * The dashboard's place (docs/specs/place.md) as a map needs it: the box to
 * frame and to ask for records in, and the ring or boundary to draw.
 */
import type { DashboardPlace } from "@/lib/place";
import { uncertaintyCircle } from "./georeferences";
import type { MapArea } from "./map-area";

export interface PlaceOnMap {
  /** The box the place fits in: what the map frames, and where its records are asked for. */
  area: MapArea;
  /** The circle, or the protected area's boundary as it was searched. */
  outline: GeoJSON.Polygon | GeoJSON.MultiPolygon;
}

type Corners = [[number, number], [number, number]];

/** The box a circle of `km` around a point fits in, as [[west, south], [east, north]]. */
export function circleBounds(lat: number, lng: number, km: number): Corners {
  const dLat = km / 111.32;
  const dLng = km / (111.32 * Math.max(Math.cos((lat * Math.PI) / 180), 0.01));
  return [[lng - dLng, lat - dLat], [lng + dLng, lat + dLat]];
}

/**
 * The box a boundary fits in; null for one with no rings. A site across the
 * date line (rings on both sides of ±180) is boxed across it, its east past
 * 180: not as the whole world, which is what its plain extremes would say.
 */
export function boundsOf(geometry: GeoJSON.MultiPolygon): Corners | null {
  const box = (shift: boolean): Corners | null => {
    let [w, s, e, n] = [Infinity, 90, -Infinity, -90];
    for (const polygon of geometry.coordinates) {
      for (const [lng, y] of polygon[0] ?? []) {
        const x = shift && lng < 0 ? lng + 360 : lng;
        w = Math.min(w, x); e = Math.max(e, x);
        s = Math.min(s, y); n = Math.max(n, y);
      }
    }
    return w <= e && s <= n ? [[w, s], [e, n]] : null;
  };
  const plain = box(false);
  if (!plain || plain[1][0] - plain[0][0] <= 180) return plain;
  const across = box(true);
  return across && across[1][0] - across[0][0] < plain[1][0] - plain[0][0] ? across : plain;
}

/** Three decimals outward and inside the globe, as a MapArea wants. */
const areaOf = ([[w, s], [e, n]]: Corners): MapArea => [
  Math.max(-180, Math.floor(w * 1000) / 1000),
  Math.max(-90, Math.floor(s * 1000) / 1000),
  Math.min(180, Math.ceil(e * 1000) / 1000),
  Math.min(90, Math.ceil(n * 1000) / 1000),
];

/**
 * A circle is known from its address; a protected area once its boundary has
 * loaded (`boundary`), and null until then.
 */
export function placeOnMap(place: DashboardPlace, boundary: GeoJSON.MultiPolygon | null): PlaceOnMap | null {
  if (place.kind === "circle") {
    return {
      area: areaOf(circleBounds(place.lat, place.lng, place.radiusKm)),
      outline: uncertaintyCircle(place.lat, place.lng, place.radiusKm * 1000),
    };
  }
  const bounds = boundary && boundsOf(boundary);
  // A site across the date line has no one box to ask for records in: its species open on their usual sample.
  return bounds && bounds[1][0] <= 180 ? { area: areaOf(bounds), outline: boundary! } : null;
}
