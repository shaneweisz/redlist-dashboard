/**
 * Protected areas found by name (docs/specs/place.md, R19), and one site's
 * whole boundary by its id (R3). Both are questions of WDPA's polygon layer,
 * which answers a name in about half a second and an id in a tenth.
 *
 * Kept apart from the place search (geocode.ts): the two are different
 * services with different answers, and either can be down without the other.
 */
import { MAP_SERVER, esriRingsToMultiPolygon } from "./protected-areas";

/** The layer of sites held as polygons: a site held only as a point has no boundary to search. */
const POLYGONS = `${MAP_SERVER}/1/query`;

/** A site, as a search lists it. */
export interface ProtectedAreaHit {
  siteId: string;
  /** WDPA's English name, else its original one. */
  name: string;
  designation: string | null;
  /** ISO3, as WDPA gives it: "ZAF", or "BLR;POL" for a site across a border. */
  country: string | null;
  /** Reported area in km², over all the site's parcels. */
  areaKm2: number;
}

/** A site with its boundary: every parcel, as one MultiPolygon. */
export interface ProtectedSite {
  siteId: string;
  name: string;
  designation: string | null;
  geometry: GeoJSON.MultiPolygon;
}

/** The shortest name searched for: shorter, and the pattern matches half of WDPA. */
export const AREA_SEARCH_MIN = 3;
/** How many sites a search lists. */
export const AREA_SEARCH_SHOWN = 8;
/** How many rows are asked for, largest first, to pick those from. */
const AREA_SEARCH_ROWS = 500;

const SPECIAL: Record<string, string> = { ł: "l", ø: "o", đ: "d", ß: "ss", æ: "ae", œ: "oe", ð: "d", þ: "th", ı: "i" };

/** A name as it is compared: lower case, accents off, hyphens and spaces alike. */
export function foldName(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[łøđßæœðþı]/g, (c) => SPECIAL[c])
    .replace(/[’‘`´]/g, "'")
    .replace(/[\s\-–—]+/g, " ")
    .trim();
}

/** The consonants a mark is written on, each with its marked forms, commonest first. */
const MARKED: Record<string, string> = { C: "ÇČĆ", N: "ÑŃŇ", S: "ŠŞŚ", Z: "ŽŻŹ", L: "Ł", R: "Ř", G: "Ğ", T: "ŢŤ", D: "ĐĎ" };
/** How many marked spellings are tried: each is one more pattern for the service to scan for. */
const MARKED_TRIED = 8;

/**
 * What was typed as a SQL LIKE pattern, upper case, without the "%" around
 * it. The service compares bytes and offers no way to fold accents, so every
 * vowel, space and hyphen (anything that isn't a plain consonant or digit) is
 * "_", one of anything: "Galapagos" reaches "Galápagos". That lets in near
 * misses ("Gelipagos"), which parseAreaSearch drops.
 */
export function namePattern(query: string): string {
  return query.trim().replace(/\s+/g, " ").toUpperCase().replace(/[^B-DF-HJ-NP-TV-Z0-9]/g, "_");
}

/**
 * The same with a mark on one consonant: "Donana" as "D_Ñ_N_", "Sumava" as
 * "Š_M_V_". Asked only when the plain spelling finds nothing, the commonest
 * mark of each consonant first, up to MARKED_TRIED. (The marked letter itself
 * and not "_": with the vowels gone too, "Donana" would be "D___N_", which
 * crowds the name wanted out of what the service returns.) A name with marks
 * on two consonants is found only when typed with them.
 */
export function markedPatterns(query: string): string[] {
  const base = namePattern(query);
  const patterns: string[] = [];
  for (let form = 0; form < 3; form++) {
    for (let i = 0; i < base.length; i++) {
      const marked = MARKED[base[i]]?.[form];
      if (marked) patterns.push(base.slice(0, i) + marked + base.slice(i + 1));
    }
  }
  return patterns.slice(0, MARKED_TRIED);
}

/** Whether a name leaves enough to search by: under two plain consonants or digits, the pattern is most of WDPA. */
const searchable = (query: string) => (namePattern(query).match(/[^_]/g)?.length ?? 0) >= 2;

/**
 * The request for sites whose name (or English name) fits one of the
 * patterns: anywhere in it, or `exact`, end to end.
 */
export function areaSearchUrl(patterns: string[], exact = false): string {
  const where = patterns
    .map((p) => (exact ? p : `%${p}%`))
    .flatMap((like) => [`UPPER(name) LIKE '${like}'`, `UPPER(name_eng) LIKE '${like}'`])
    .join(" OR ");
  const params = new URLSearchParams({
    where,
    outFields: "site_id,name,name_eng,desig_eng,desig_type,iso3,rep_area",
    returnGeometry: "false",
    orderByFields: "rep_area DESC",
    resultRecordCount: String(AREA_SEARCH_ROWS),
    f: "json",
  });
  return `${POLYGONS}?${params}`;
}

type Row = { attributes?: Record<string, unknown> };

const str = (value: unknown): string | null => {
  const s = value == null ? "" : String(value).trim();
  return s === "" || s === "Null" || s === "Not Reported" || s === "Not Applicable" ? null : s;
};

/** ArcGIS answers 200 with an `error` in the body. */
function rowsOf(json: unknown): Row[] {
  const body = json as { error?: { message?: string }; features?: unknown } | null;
  if (!body || body.error) throw new Error(`WDPA: ${body?.error?.message ?? "no answer"}`);
  return Array.isArray(body.features) ? (body.features as Row[]) : [];
}

/**
 * Searches' rows as the sites to list: one a site (its parcels' areas
 * added), only those whose name really contains what was typed, an exact
 * name first, then names starting with it; among those a national
 * designation before an international one, then the largest.
 */
export function parseAreaSearch(json: unknown, query: string, more: unknown[] = []): ProtectedAreaHit[] {
  const wanted = foldName(query);
  const sites = new Map<string, ProtectedAreaHit & { rank: number; national: number; parcels: Set<string> }>();
  for (const { attributes: a } of [json, ...more].flatMap(rowsOf)) {
    const siteId = str(a?.site_id);
    const [english, original] = [str(a?.name_eng), str(a?.name)];
    const name = english ?? original;
    if (!siteId || !name) continue;
    const folded = [english, original].filter((n): n is string => n != null).map(foldName);
    if (!folded.some((n) => n.includes(wanted))) continue;
    const area = Number(a?.rep_area) || 0;
    // A row of both answers is one parcel, counted once.
    const parcel = `${folded.join("|")}|${area}`;
    const seen = sites.get(siteId);
    if (seen) {
      if (!seen.parcels.has(parcel)) seen.areaKm2 += area;
      seen.parcels.add(parcel);
      continue;
    }
    const rank = folded.some((n) => n === wanted) ? 0 : folded.some((n) => n.startsWith(wanted)) ? 1 : 2;
    // A country's own designation before an international one laid over it
    // (Serengeti the national park, before Serengeti the World Heritage site).
    const national = str(a?.desig_type)?.toLowerCase() === "national" ? 0 : 1;
    sites.set(siteId, { siteId, name, designation: str(a?.desig_eng), country: str(a?.iso3), areaKm2: area, rank, national, parcels: new Set([parcel]) });
  }
  return [...sites.values()]
    .sort((x, y) => x.rank - y.rank || x.national - y.national || y.areaKm2 - x.areaKm2 || x.name.localeCompare(y.name))
    .slice(0, AREA_SEARCH_SHOWN)
    .map(({ rank: _rank, national: _national, parcels: _parcels, ...hit }) => hit);
}

const exceeded = (json: unknown) => (json as { exceededTransferLimit?: boolean } | null)?.exceededTransferLimit === true;

async function ask(url: string, signal?: AbortSignal): Promise<unknown> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`WDPA search failed: ${response.status}`);
  return response.json();
}

/**
 * The protected areas of a name. Nothing is asked under AREA_SEARCH_MIN
 * characters. Up to three questions, each only when the one before left the
 * name unfound:
 *
 * 1. sites whose name contains it, as spelt (accents on vowels allowed for);
 * 2. where those are more than a request returns (the largest come first), or
 *    it is too little to search by: sites named exactly it, so a small park
 *    of a common name is still found by its whole name;
 * 3. sites whose name contains it with a mark on one consonant.
 */
export async function searchProtectedAreas(query: string, signal?: AbortSignal): Promise<ProtectedAreaHit[]> {
  if (foldName(query).length < AREA_SEARCH_MIN) return [];
  const plain = [namePattern(query)];
  const answers: unknown[] = [];
  if (searchable(query)) {
    answers.push(await ask(areaSearchUrl(plain), signal));
    const hits = parseAreaSearch(answers[0], query);
    if (hits.length > 0 && !exceeded(answers[0])) return hits;
  }
  if (answers.length === 0 || exceeded(answers[0])) {
    answers.unshift(await ask(areaSearchUrl(plain, true), signal));
    const hits = parseAreaSearch(answers[0], query, answers.slice(1));
    if (hits.length > 0) return hits;
  }
  const marked = searchable(query) ? markedPatterns(query) : [];
  if (marked.length === 0) return [];
  return parseAreaSearch(await ask(areaSearchUrl(marked), signal), query);
}

/** How long a boundary is waited for. */
export const BOUNDARY_TIMEOUT_MS = 20_000;

/** A site id WDPA's layer is asked by: a whole number. */
const isSiteNumber = (siteId: string) => /^\d{1,12}$/.test(siteId);

export function siteBoundaryUrl(siteId: string, maxAllowableOffset: number): string {
  const params = new URLSearchParams({
    where: `site_id=${siteId}`,
    outFields: "site_id,site_pid,name,name_eng,desig_eng",
    outSR: "4326",
    maxAllowableOffset: String(maxAllowableOffset),
    geometryPrecision: "5",
    orderByFields: "site_pid",
    f: "json",
  });
  return `${POLYGONS}?${params}`;
}

/** A boundary query's rows as one site: its parcels' polygons together. Null when there are none. */
export function parseSiteBoundary(json: unknown, siteId: string): ProtectedSite | null {
  const polygons: GeoJSON.Position[][][] = [];
  let name: string | null = null;
  let designation: string | null = null;
  for (const row of rowsOf(json) as (Row & { geometry?: { rings?: unknown } })[]) {
    name ??= str(row.attributes?.name_eng) ?? str(row.attributes?.name);
    designation ??= str(row.attributes?.desig_eng);
    const parcel = esriRingsToMultiPolygon(row.geometry?.rings);
    if (parcel) polygons.push(...parcel.coordinates);
  }
  if (polygons.length === 0) return null;
  return { siteId, name: name ?? "Protected area", designation, geometry: { type: "MultiPolygon", coordinates: polygons } };
}

/**
 * One site's whole boundary, generalised to `maxAllowableOffset` degrees.
 * Null for an id WDPA holds no polygon under. Throws when WDPA can't be reached.
 */
export async function protectedSite(siteId: string, maxAllowableOffset: number, signal?: AbortSignal): Promise<ProtectedSite | null> {
  if (!isSiteNumber(siteId)) return null;
  // A site picked, previewed, opened and come back to is read from WDPA once.
  const key = `${siteId}@${maxAllowableOffset}`;
  const held = sitesRead.get(key);
  if (held) return held;
  const site = await readSite(siteId, maxAllowableOffset, signal);
  if (site) {
    sitesRead.set(key, site);
    if (sitesRead.size > SITES_KEPT) sitesRead.delete(sitesRead.keys().next().value!);
  }
  return site;
}

/** The last few boundaries read, by site and precision. */
const sitesRead = new Map<string, ProtectedSite>();
const SITES_KEPT = 8;

async function readSite(siteId: string, maxAllowableOffset: number, signal?: AbortSignal): Promise<ProtectedSite | null> {
  // Given up on after a while: a pick that never answers would leave its "Reading the boundary…" up for ever.
  // (A controller and a timer, not AbortSignal.timeout: older Safari hasn't got it.)
  const giveUp = new AbortController();
  const abort = () => giveUp.abort();
  signal?.addEventListener("abort", abort);
  const timer = setTimeout(abort, BOUNDARY_TIMEOUT_MS);
  try {
    const response = await fetch(siteBoundaryUrl(siteId, maxAllowableOffset), { signal: giveUp.signal });
    if (!response.ok) throw new Error(`WDPA boundary failed: ${response.status}`);
    return parseSiteBoundary(await response.json(), siteId);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}

/**
 * A site named so that its namesakes can be told apart: "Galápagos (National
 * Park)" beside "Galápagos (Marine Reserve)". A name that already says its
 * designation ("Kruger National Park") is left as it is.
 */
export function siteLabel(name: string, designation?: string | null): string {
  const kind = designation?.trim();
  return kind && !foldName(name).includes(foldName(kind)) ? `${name} (${kind})` : name;
}
