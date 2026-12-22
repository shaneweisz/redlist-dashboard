import type { MapArea } from "./map-area";

/** GBIF groups records on its map tiles by geohash: a box, halved in longitude and latitude by turns. */
const ALPHABET = "0123456789bcdefghjkmnpqrstuvwxyz";

/** The geohash box of `length` characters a point is in. */
export function geohashOf(lon: number, lat: number, length: number): string {
  const lons = [-180, 180];
  const lats = [-90, 90];
  let hash = "";
  let east = true;
  for (let c = 0; c < length; c++) {
    let n = 0;
    for (let bit = 0; bit < 5; bit++) {
      const [range, value] = east ? [lons, lon] : [lats, lat];
      const middle = (range[0] + range[1]) / 2;
      const upper = value >= middle;
      n = n * 2 + (upper ? 1 : 0);
      range[upper ? 0 : 1] = middle;
      east = !east;
    }
    hash += ALPHABET[n];
  }
  return hash;
}

/** The box a geohash stands for. */
export function geohashArea(hash: string): MapArea {
  const lons = [-180, 180];
  const lats = [-90, 90];
  let east = true;
  for (const c of hash) {
    const n = ALPHABET.indexOf(c);
    for (let bit = 4; bit >= 0; bit--) {
      const range = east ? lons : lats;
      range[(n >> bit) & 1 ? 0 : 1] = (range[0] + range[1]) / 2;
      east = !east;
    }
  }
  return [lons[0], lats[0], lons[1], lats[1]];
}
