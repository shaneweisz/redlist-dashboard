/**
 * A place the dashboard's species can be narrowed to: a circle around a point,
 * or one protected area (docs/specs/place.md, R1, R2, R9).
 *
 * Pure: the address (`place=`), and the name on screen. Fetching the species
 * recorded there is hooks/dashboard/usePlace.ts.
 */
import { NEARBY_RADII_KM, NEARBY_RADIUS_DEFAULT, snapRadiusKm, type NearbyRadiusKm } from "@/lib/mapping/nearby-species";

/** A circle: every record within `radiusKm` of the point. */
export interface CirclePlace {
  kind: "circle";
  lat: number;
  lng: number;
  radiusKm: NearbyRadiusKm;
}

/** A WDPA site, searched by its whole boundary. The point is where a map of it centres (R3). */
export interface ParkPlace {
  kind: "park";
  lat: number;
  lng: number;
  siteId: string;
}

export type DashboardPlace = CirclePlace | ParkPlace;

/** The Place filter as the URL holds it: the place, and the name it is shown by (`placeName=`). */
export interface PlaceFilter {
  place: DashboardPlace;
  name: string | null;
}

/**
 * The grid a circle's centre is kept on: 3 decimals, about 110 m, so nearby
 * asks share one cached answer.
 */
export const snapPlaceDegrees = (degrees: number) => Number(degrees.toFixed(3));

/**
 * A protected area's point: 5 decimals, about 1 m. It only has to be inside
 * the site, and rounded further a point near the edge could fall outside it.
 */
const snapParkDegrees = (degrees: number) => Number(degrees.toFixed(5));

/** A site id `place=` can carry: a whole number, as WDPA's are. */
export const isPlaceSiteId = (siteId: string) => /^\d{1,12}$/.test(siteId);

/** The longest name `placeName=` is read to. */
export const PLACE_NAME_MAX = 80;

/** How a protected area's part of `place=` starts. */
const PARK_PREFIX = "wdpa";

const onGlobe = (lat: number, lng: number) =>
  Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

/** A number written out in full ("-33.988"), not "" or " 5" or "1e2". */
const asNumber = (raw: string) => (/^-?\d+(\.\d+)?$/.test(raw) ? Number(raw) : NaN);

/**
 * The widest circle a place is (docs/specs/place.md, R2). The dashboard's
 * place is the whole list of what is recorded there (R7), and 100 km around a
 * city is tens of thousands of species: a hundred requests to GBIF and most
 * of a minute, for something that is hardly one place.
 */
export const PLACE_RADIUS_MAX = 50;
/** The distances a place's circle is offered at. */
export const PLACE_RADII_KM = NEARBY_RADII_KM.filter((km) => km <= PLACE_RADIUS_MAX);
/** A distance as a place's: the widest when wider. */
export function placeKm(km: NearbyRadiusKm): NearbyRadiusKm {
  return km > PLACE_RADIUS_MAX ? PLACE_RADIUS_MAX : km;
}

export function circlePlace(lat: number, lng: number, radiusKm: NearbyRadiusKm = NEARBY_RADIUS_DEFAULT): CirclePlace {
  return { kind: "circle", lat: snapPlaceDegrees(lat), lng: snapPlaceDegrees(lng), radiusKm: placeKm(radiusKm) };
}

export function parkPlace(lat: number, lng: number, siteId: string): ParkPlace {
  return { kind: "park", lat: snapParkDegrees(lat), lng: snapParkDegrees(lng), siteId };
}

/**
 * `place=` read: `<lat>,<lng>,<km>` or `<lat>,<lng>,wdpa<siteId>`. Anything
 * else is no place (null): three parts, a position on the globe, a radius on
 * offer or a site id of letters and digits.
 */
export function parsePlace(raw: string | null | undefined): DashboardPlace | null {
  if (!raw) return null;
  const parts = raw.split(",");
  if (parts.length !== 3) return null;
  const lat = asNumber(parts[0]);
  const lng = asNumber(parts[1]);
  if (!onGlobe(lat, lng)) return null;
  const third = parts[2];
  if (third.startsWith(PARK_PREFIX)) {
    const siteId = third.slice(PARK_PREFIX.length);
    return isPlaceSiteId(siteId) ? parkPlace(lat, lng, siteId) : null;
  }
  const km = asNumber(third);
  return (NEARBY_RADII_KM as readonly number[]).includes(km) ? circlePlace(lat, lng, km as NearbyRadiusKm) : null;
}

/** `place=` written; parsePlace reads it back to the same place. */
export function formatPlace(place: DashboardPlace): string {
  if (place.kind === "park") return `${snapParkDegrees(place.lat)},${snapParkDegrees(place.lng)},${PARK_PREFIX}${place.siteId}`;
  return `${snapPlaceDegrees(place.lat)},${snapPlaceDegrees(place.lng)},${place.radiusKm}`;
}

/** "33.988° S, 18.432° E". */
export function coordinatesLabel(lat: number, lng: number): string {
  return `${Math.abs(lat).toFixed(3)}° ${lat < 0 ? "S" : "N"}, ${Math.abs(lng).toFixed(3)}° ${lng < 0 ? "W" : "E"}`;
}

/**
 * The place in words: a protected area's own name; "Within 10 km of
 * Kirstenbosch" for a circle from a search; the coordinates for a circle
 * nobody named. A protected area whose name the address didn't carry reads
 * "Protected area at <coordinates>".
 */
export function placeLabel(place: DashboardPlace, name?: string | null): string {
  const named = name?.trim();
  if (place.kind === "park") return named || `Protected area at ${coordinatesLabel(place.lat, place.lng)}`;
  return `Within ${place.radiusKm} km of ${named || coordinatesLabel(place.lat, place.lng)}`;
}

/**
 * The circle an old /nearby address named (`?lat=&lng=&r=`), or null when it
 * named no point: the radius snapped to the nearest on offer, the default when
 * absent, as that page read it (R13).
 */
export function nearbyAddressPlace(lat: string | undefined, lng: string | undefined, r: string | undefined): CirclePlace | null {
  const [la, lo] = [asNumber(lat ?? ""), asNumber(lng ?? "")];
  return onGlobe(la, lo) ? circlePlace(la, lo, snapRadiusKm(r)) : null;
}
