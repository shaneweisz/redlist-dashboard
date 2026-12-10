/**
 * Making a checklist's address from a place: a search result, a tapped point,
 * or where you're standing. Shared by the checklist page's "New checklist"
 * and the Nearby Species map, so both make the same checklist of the same place.
 */
import { checklistHref } from "@/lib/checklist/checklist";
import { geometryForGbif, type GbifGeometry } from "@/lib/mapping/gbif-geometry";
import { isParkKind, radiusForPlace, type Place } from "@/lib/mapping/geocode";
import { identifyProtectedAreas, type ProtectedArea } from "@/lib/mapping/protected-areas";
import { NEARBY_RADII_KM, type NearbyRadiusKm, type NearbyScope } from "@/lib/mapping/nearby-species";

/**
 * How coarsely WDPA may hand back a boundary that's going to be searched, in
 * degrees (about 20 m): fixed, so a park is the same shape whatever screen asked.
 */
export const PARK_BOUNDARY_OFFSET = 0.0002;

/** A checklist's centre, to the metre-ish grid its address keeps. */
export const snapToGrid = (degrees: number) => Number(degrees.toFixed(3));

/** A protected area at a point, with its boundary ready to send to GBIF. */
export interface ParkHere {
  site: ProtectedArea;
  ready: GbifGeometry;
}

/**
 * The protected areas a point is inside, each with a boundary GBIF will take
 * (a site whose boundary can't be sent is left out: offering it would be a
 * button that does nothing). Asked about a small box around the point, so the
 * answer doesn't depend on how far out a map happens to be.
 */
export async function parksAt(lat: number, lng: number, signal?: AbortSignal): Promise<ParkHere[]> {
  const d = 0.02;
  const areas = await identifyProtectedAreas(
    {
      lng,
      lat,
      bounds: [lng - d, lat - d, lng + d, lat + d],
      width: 400,
      height: 400,
      tolerance: 1,
      maxAllowableOffset: PARK_BOUNDARY_OFFSET,
    },
    signal,
  );
  const out: ParkHere[] = [];
  for (const site of areas) {
    const ready = site.geometry && geometryForGbif(site.geometry, { baseUrlBytes: 400, focus: [lng, lat] });
    if (ready) out.push({ site, ready });
  }
  return out;
}

/** A park's checklist: its own boundary, named after it. */
export function parkChecklistHref(park: ParkHere, at: { lat: number; lng: number }, scope: NearbyScope = "all"): string {
  const lat = snapToGrid(at.lat);
  const lng = snapToGrid(at.lng);
  return checklistHref({ lat, lng, radiusKm: 10, wkt: park.ready.wkt, scope }, park.site.name);
}

/** A circle's checklist. */
export function circleChecklistHref(
  at: { lat: number; lng: number },
  radiusKm: NearbyRadiusKm,
  title?: string | null,
  scope: NearbyScope = "all",
): string {
  return checklistHref({ lat: snapToGrid(at.lat), lng: snapToGrid(at.lng), radiusKm, scope }, title);
}

/**
 * A search result's checklist: a park's own boundary when WDPA has one at its
 * point, else the circle that fits the place.
 */
export async function placeChecklistHref(place: Place, opts: { fallbackKm: NearbyRadiusKm; scope?: NearbyScope }): Promise<string> {
  const scope = opts.scope ?? "all";
  const at = { lat: snapToGrid(place.lat), lng: snapToGrid(place.lng) };
  const km = radiusForPlace(place, NEARBY_RADII_KM, opts.fallbackKm);
  if (isParkKind(place.kind)) {
    // Not waited on for ever: WDPA is slow at the best of times, and with a weak
    // signal the circle around the park is the checklist worth having now.
    // (A controller and a timer, not AbortSignal.timeout: older Safari hasn't got it.)
    const giveUp = new AbortController();
    const timer = setTimeout(() => giveUp.abort(), 15_000);
    const parks = await parksAt(at.lat, at.lng, giveUp.signal)
      .catch(() => [])
      .finally(() => clearTimeout(timer));
    if (parks[0]) return parkChecklistHref(parks[0], at, scope);
  }
  return circleChecklistHref(at, km, place.name, scope);
}
