/**
 * Esri World Imagery tiles that never show "Map data not yet available".
 *
 * How deep the imagery goes depends on where you are: z19 over London, z18
 * over Borneo, z17 over the Amazon, z16 over the Sahara, z13 over open ocean
 * (probed December 2026). Below that Esri answers with a grey placeholder
 * tile saying "Map data not yet available", which is what a map zoomed in
 * on a remote occurrence used to fill with (issue #743). No single maxzoom
 * fits: one deep enough for London is too deep for the Sahara.
 *
 * So the basemap asks for its tiles through this loader instead (the
 * `esri-imagery://` protocol, registered in load-map.ts). It requests the
 * tile with `blankTile=false`, which makes Esri answer 404 instead of the
 * placeholder (a 404 the browser reports as a failed fetch: no CORS header,
 * so Esri's tilemap is asked whether the tile exists), and then goes up a
 * level at a time to the deepest tile that exists, enlarging the quarter
 * (sixteenth, ...) of it that covers the tile asked for. The map keeps
 * zooming, for the points on it; the ground just stops getting sharper
 * where the imagery does.
 *
 * MapLibre alone doesn't do this: with a 404 it shows nothing, unless a
 * parent tile happens to be loaded already, which it isn't for a map opened
 * or panned at a deep zoom.
 */

export const IMAGERY_PROTOCOL = "esri-imagery";

const ESRI_IMAGERY_SERVICE = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer";
const ESRI_IMAGERY = `${ESRI_IMAGERY_SERVICE}/tile`;

/** The basemap's tile URL template: the protocol, which this module answers. */
export const IMAGERY_TILES = `${IMAGERY_PROTOCOL}://{z}/{y}/{x}`;

/** The deepest imagery anywhere we probed; MapLibre enlarges past it itself. */
export const IMAGERY_MAX_ZOOM = 19;

/** How many levels up to look for a tile: from z19 down to open ocean's z13 is 6. */
const MAX_LEVELS_UP = 8;

/** Tiles Esri has said it doesn't have (a 404, or its tilemap), so panning doesn't ask again. */
const missing = new Set<string>();

/** A tile's address from the protocol URL ("esri-imagery://17/62/43"). */
export function parseImageryUrl(url: string): { z: number; y: number; x: number } | null {
  const m = /^esri-imagery:\/\/(\d+)\/(\d+)\/(\d+)$/.exec(url);
  return m ? { z: Number(m[1]), y: Number(m[2]), x: Number(m[3]) } : null;
}

/**
 * The tile `up` levels above (z, y, x), and where in it (z, y, x) lies: the
 * source square to enlarge, in fractions of the ancestor's width.
 */
export function ancestorTile(z: number, y: number, x: number, up: number) {
  const n = 2 ** up;
  const ay = Math.floor(y / n), ax = Math.floor(x / n);
  return { z: z - up, y: ay, x: ax, left: (x - ax * n) / n, top: (y - ay * n) / n, size: 1 / n };
}

export const imageryTileUrl = (z: number, y: number, x: number) => `${ESRI_IMAGERY}/${z}/${y}/${x}?blankTile=false`;

/** Esri's own record of which tiles exist: {"data":[0]} for one it doesn't have. */
export const imageryTilemapUrl = (z: number, y: number, x: number) => `${ESRI_IMAGERY_SERVICE}/tilemap/${z}/${y}/${x}/1/1`;

/** Whether Esri's tilemap says it has no tile here; false when it can't be asked. */
async function esriHasNoTile(z: number, y: number, x: number, signal?: AbortSignal): Promise<boolean> {
  try {
    const res = await fetch(imageryTilemapUrl(z, y, x), { signal });
    if (!res.ok) return false;
    const body = (await res.json()) as { data?: number[] };
    return body.data?.[0] === 0;
  } catch {
    return false;
  }
}

/** The tile's image, from itself or the deepest ancestor Esri has. */
export async function loadImageryTile(url: string, signal?: AbortSignal): Promise<ArrayBuffer> {
  const at = parseImageryUrl(url);
  if (!at) throw new Error(`imagery: not a tile URL: ${url}`);
  for (let up = 0; up <= MAX_LEVELS_UP && at.z - up >= 0; up++) {
    const a = ancestorTile(at.z, at.y, at.x, up);
    const key = `${a.z}/${a.y}/${a.x}`;
    if (missing.has(key)) continue;
    let res: Response;
    try {
      res = await fetch(imageryTileUrl(a.z, a.y, a.x), { signal });
    } catch (e) {
      // Esri's 404 carries no CORS header, so a browser reports it as a failed
      // fetch, the same as no signal. Its tilemap answers which it was; only a
      // tile it says isn't there is skipped. Anything else fails as it did, so
      // the map shows the error (the offline checklist keeps its snapshot)
      // and the tile is asked for again later.
      if (signal?.aborted || !(await esriHasNoTile(a.z, a.y, a.x, signal))) throw e;
      missing.add(key);
      continue;
    }
    if (res.status === 404) { missing.add(key); continue; }
    if (!res.ok) throw new Error(`imagery: ${res.status} for ${key}`);
    if (up === 0) return res.arrayBuffer();
    const image = await createImageBitmap(await res.blob());
    const canvas = new OffscreenCanvas(image.width, image.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("imagery: no 2d context");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, a.left * image.width, a.top * image.height, a.size * image.width, a.size * image.height,
      0, 0, canvas.width, canvas.height);
    image.close();
    return (await canvas.convertToBlob({ type: "image/jpeg", quality: 0.9 })).arrayBuffer();
  }
  throw new Error(`imagery: none within ${MAX_LEVELS_UP} levels of ${at.z}/${at.y}/${at.x}`);
}
