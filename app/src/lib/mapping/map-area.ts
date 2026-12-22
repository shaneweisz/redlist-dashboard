/**
 * The part of the world a map is showing, for asking for the records in it.
 *
 * [west, south, east, north] in degrees. West is greater than east where the
 * map straddles the date line, as in GeoJSON.
 */
export type MapArea = [west: number, south: number, east: number, north: number];

/** Three decimals (about 100 m), always outward, so a point at the map's edge is inside. */
const down = (n: number) => Math.floor(n * 1000) / 1000;
const up = (n: number) => Math.ceil(n * 1000) / 1000;
/** MapLibre's longitudes run on past 180 as the map is dragged round. */
const wrap = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180;

interface Bounds { getWest(): number; getSouth(): number; getEast(): number; getNorth(): number }

export function mapArea(bounds: Bounds): MapArea {
  const [w, e] = [bounds.getWest(), bounds.getEast()];
  const south = Math.max(-90, down(bounds.getSouth()));
  const north = Math.min(90, up(bounds.getNorth()));
  if (e - w >= 360) return [-180, south, 180, north];
  return [Math.max(-180, down(wrap(w))), south, Math.min(180, up(wrap(e))), north];
}

export const WHOLE_WORLD: MapArea = [-180, -90, 180, 90];

/**
 * What a map is showing; the whole world once it can zoom out no further. By
 * then its sides may still be cut off, and the poles always are.
 */
export function shownArea(map: { getBounds(): Bounds; getZoom(): number; getMinZoom(): number }): MapArea {
  const area = mapArea(map.getBounds());
  const zoomedOut = map.getZoom() <= map.getMinZoom() + 0.01 || (area[1] <= -85 && area[3] >= 85);
  return zoomedOut ? WHOLE_WORLD : area;
}

export function inArea([w, s, e, n]: MapArea, lon: number, lat: number): boolean {
  return lat >= s && lat <= n && (w <= e ? lon >= w && lon <= e : lon >= w || lon <= e);
}

/** Whether one area lies inside another: zooming in on an area already loaded leaves nothing to load. */
export function areaWithin(inner: MapArea, outer: MapArea): boolean {
  if (inner[1] < outer[1] || inner[3] > outer[3]) return false;
  const width = (a: MapArea) => (a[0] <= a[2] ? a[2] - a[0] : a[2] - a[0] + 360);
  if (width(outer) >= 360) return true;
  const start = (inner[0] - outer[0] + 360) % 360;
  return start + width(inner) <= width(outer);
}

/** "w,s,e,n" back to an area, or null if it isn't one. */
export function parseMapArea(value: string): MapArea | null {
  const n = value.split(",").map((v) => (v.trim() === "" ? NaN : Number(v)));
  if (n.length !== 4 || !n.every(Number.isFinite)) return null;
  const [w, s, e, north] = n;
  if (Math.abs(w) > 180 || Math.abs(e) > 180 || Math.abs(s) > 90 || Math.abs(north) > 90 || s > north) return null;
  return [w, s, e, north];
}

/** The area as GBIF search parameters. Across the date line it is two longitude ranges, which GBIF ORs. */
export function setAreaParams(params: URLSearchParams, [w, s, e, n]: MapArea): void {
  params.set("decimalLatitude", `${s},${n}`);
  params.delete("decimalLongitude");
  for (const range of w <= e ? [`${w},${e}`] : [`${w},180`, `-180,${e}`]) params.append("decimalLongitude", range);
}

/**
 * Whether a map already frames these bounds well enough to leave it be: they
 * are all on screen, and fitting them would zoom in by less than a level.
 */
export function alreadyFramed(shown: MapArea, zoom: number, bbox: [number, number, number, number], fitZoom: number): boolean {
  return inArea(shown, bbox[0], bbox[1]) && inArea(shown, bbox[2], bbox[3]) && fitZoom - zoom < 1;
}
