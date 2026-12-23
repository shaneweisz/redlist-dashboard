/**
 * Making a checklist's address from a place: a search result, a tapped point,
 * or where you're standing. Shared by the checklist page's "New checklist"
 * and the Nearby Species map, so both make the same checklist of the same place.
 */
import { checklistHref } from "@/lib/checklist/checklist";
import { geometryForGbif, type GbifGeometry } from "@/lib/mapping/gbif-geometry";
import { isParkKind, radiusForPlace, type Place, ADDRESS_KINDS } from "@/lib/mapping/geocode";
import { boundsOf } from "@/lib/mapping/place-on-map";
import { protectedSite, type ProtectedSite } from "@/lib/mapping/protected-area-search";
import { identifyProtectedAreas, type ProtectedArea } from "@/lib/mapping/protected-areas";
import { NEARBY_RADII_KM, type NearbyRadiusKm, type NearbyScope } from "@/lib/mapping/nearby-species";
import { circlePlace, isPlaceSiteId, parkPlace, PLACE_NAME_MAX, type PlaceFilter, placeKm } from "@/lib/place";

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

/**
 * A site's boundary among those at a point. A site with several parcels there:
 * the lowest parcel id, so the same address is always the same boundary
 * (docs/specs/place.md, R3).
 */
export function parkOfSite(parks: ParkHere[], siteId: string): ParkHere | undefined {
  return parks
    .filter((p) => p.site.siteId === siteId)
    .sort((a, b) => a.site.sitePid.localeCompare(b.site.sitePid, undefined, { numeric: true }))[0];
}

/**
 * The site a search result means, of those at its point: the one of its name,
 * else the first. A point is often inside several (Table Mountain National
 * Park lies within the Cape Floral Region Protected Areas, a World Heritage
 * site WDPA lists first), and the one searched for is the one wanted.
 */
export function parkNamed(parks: ParkHere[], name: string): ParkHere | undefined {
  const wanted = name.trim().toLowerCase();
  return parks.find((p) => p.site.name.trim().toLowerCase() === wanted) ?? parks[0];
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
    const park = parkNamed(parks, place.name);
    if (park) return parkChecklistHref(park, at, scope);
  }
  return circleChecklistHref(at, km, place.name, scope);
}

/**
 * A place found by the place search as the dashboard's Place filter
 * (docs/specs/place.md, R10): the circle that fits it, park or not. A
 * protected area is found by its own search (R19) and is areaFilter's.
 */
export function placeFilterFromSearch(place: Place, fallbackKm: NearbyRadiusKm): PlaceFilter {
  return { place: circlePlace(place.lat, place.lng, placeRadius(place, fallbackKm)), name: place.name.slice(0, PLACE_NAME_MAX) };
}

/** The least a named place's circle is: a town's own extent is its centre, with few records. */
export const PLACE_RADIUS_MIN: NearbyRadiusKm = 5;

/** The circle a place found by name opens with: one that covers it, and no smaller than 5 km unless it is an address. */
export function placeRadius(place: Pick<Place, "lat" | "lng" | "kind" | "bbox">, fallbackKm: NearbyRadiusKm): NearbyRadiusKm {
  const km = placeKm(radiusForPlace(place, NEARBY_RADII_KM, fallbackKm));
  return (place.kind && ADDRESS_KINDS.has(place.kind)) || km >= PLACE_RADIUS_MIN ? km : PLACE_RADIUS_MIN;
}

/** A protected area by its id, with its whole boundary ready to send to GBIF (R3). */
export interface SiteReady {
  site: ProtectedSite;
  ready: GbifGeometry;
}

/**
 * A site's whole boundary, by its id. `at` is the part to keep when the site
 * is too detailed for GBIF. Null when WDPA holds no boundary under the id, or
 * it can't be sent; throws when WDPA can't be reached.
 */
export async function siteReady(siteId: string, at: { lat: number; lng: number } | null, signal?: AbortSignal): Promise<SiteReady | null> {
  const site = await protectedSite(siteId, PARK_BOUNDARY_OFFSET, signal);
  const ready = site && geometryForGbif(site.geometry, { baseUrlBytes: 400, focus: at ? [at.lng, at.lat] : undefined });
  return site && ready ? { site, ready } : null;
}

/**
 * A protected area found by name as the Place filter: the site, with the
 * middle of its box as the address's point (R3: where a map of it centres).
 * Null for a site with no boundary, or an id an address can't carry.
 */
export function areaFilter(site: ProtectedSite): PlaceFilter | null {
  const bounds = boundsOf(site.geometry);
  if (!bounds || !isPlaceSiteId(site.siteId)) return null;
  const [[w, s], [e, n]] = bounds;
  // A box across the date line runs east past 180: its middle is brought back onto the globe.
  const lng = (w + e) / 2;
  return { place: parkPlace((s + n) / 2, lng > 180 ? lng - 360 : lng, site.siteId), name: site.name.slice(0, PLACE_NAME_MAX) };
}

/** A protected area found at a point, as the Place filter; null for a site whose id an address can't carry. */
export function parkFilter(park: ParkHere, at: { lat: number; lng: number }): PlaceFilter | null {
  if (!isPlaceSiteId(park.site.siteId)) return null;
  return { place: parkPlace(at.lat, at.lng, park.site.siteId), name: park.site.name.slice(0, PLACE_NAME_MAX) };
}

/**
 * The checklist of the dashboard's place: its circle, or its boundary as it
 * was searched (`wkt`). Null for a protected area whose boundary isn't known
 * (still loading, or it failed): there is no checklist of it to link to.
 */
export function placeFilterChecklistHref(filter: PlaceFilter, wkt: string | null, siteName: string | null = null): string | null {
  const { place, name } = filter;
  if (place.kind === "circle") return circleChecklistHref(place, place.radiusKm, name);
  return wkt ? checklistHref({ lat: place.lat, lng: place.lng, radiusKm: 10, wkt, scope: "all" }, name ?? siteName) : null;
}
