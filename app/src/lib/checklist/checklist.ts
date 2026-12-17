/**
 * A species checklist for a place: the species GBIF has records for there,
 * which you tick off as you see them.
 *
 * There is no account behind it. A checklist lives in this browser's
 * localStorage, and is shared as a link: the place (so the recipient's page
 * asks for the same expected list), and optionally the sightings, compactly
 * encoded in the address. A link is the whole of it, so sharing works the same
 * for someone signed in or not, and nothing about a holiday is stored
 * anywhere but the phone it was ticked on.
 *
 * Pure functions only — the page (components/checklist) does the storage
 * and the fetching through these.
 */
import { parseScope, snapRadiusKm, type NearbyRadiusKm, type NearbyScope, type PlantForm } from "@/lib/mapping/nearby-species";

/** Where a checklist's expected species come from: a circle, or a boundary. */
export interface ChecklistPlace {
  lat: number;
  lng: number;
  radiusKm: NearbyRadiusKm;
  /** A protected area's boundary, as prepared for GBIF (see gbif-geometry). */
  wkt?: string;
  scope: NearbyScope;
}

/** One expected species, slimmed to what a checklist row shows. */
export interface ChecklistSpecies {
  /** GBIF species key, or `name:<binomial>` for an added species GBIF has no key for. */
  key: string;
  name: string;
  common: string | null;
  taxonGroup: string;
  category: string;
  /** GBIF records in the place; 0 for a species added by hand. */
  records: number;
  /**
   * Its order and family ("Passeriformes", "Sturnidae"), for grouping. Absent
   * on a list kept before they were carried; null where the data has none.
   */
  order?: string | null;
  family?: string | null;
  /** Their English names ("Perching birds", "Starlings"); null where there's none, absent where not yet asked. */
  orderCommon?: string | null;
  familyCommon?: string | null;
  /** Its class, lower case ("gastropoda"): absent on a list kept before it was carried. */
  className?: string | null;
  /**
   * How a plant grows (a tree, a shrub, anything else), from its Red List
   * assessment; null where that isn't known, absent for an animal and on a
   * list kept before it was carried.
   */
  form?: PlantForm | null;
}

export interface Sighting {
  key: string;
  /** When it was ticked, ms since the epoch. */
  at: number;
  /**
   * How much of `at` is known. Absent: the moment it was ticked. "day": ticked
   * for a day gone by, so the day alone — a time made up from when it was
   * ticked would read as one that was noted. Its `at` is that date's midnight
   * UTC, a calendar date and not a moment, so it's the same day wherever a
   * shared link is opened.
   */
  precision?: SightingPrecision;
  /**
   * Where, when the owner turned location on: kept on this device only —
   * share links carry the key and time, not where someone was standing.
   */
  where?: Fix;
}

/** How much of a sighting's time is known, short of the moment itself. */
export type SightingPrecision = "day";

/** A day on this device's calendar, as a date input holds it ("2026-12-09"). */
export function localDay(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** A sighting known to the day alone, for a date input's day ("2026-12-09"). */
export const dayOnly = (day: string): Omit<Sighting, "key"> => ({ at: Date.parse(`${day}T00:00:00Z`), precision: "day" });

/** The day a sighting was on: its date, or for one with a time, the date here. */
const sightingDay = (s: Pick<Sighting, "at" | "precision">) =>
  s.precision === "day" ? new Date(s.at).toISOString().slice(0, 10) : localDay(s.at);

/** A sighting as a datetime-local input holds it: one known to the day alone at 00:00. */
export function sightingInput(s: Pick<Sighting, "at" | "precision">): string {
  if (s.precision === "day") return `${sightingDay(s)}T00:00`;
  const d = new Date(s.at);
  return `${localDay(s.at)}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/**
 * A sighting's time set by hand (Edit sightings), from a datetime-local input's
 * value. One known to the day alone stays so while its time is left at 00:00,
 * the day moved or not; a time set makes it timed. One with a time keeps one,
 * midnight included.
 */
export function setSightingTime(list: Checklist, key: string, value: string, now: number): Checklist {
  const m = value.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
  if (!m) return list;
  const seen = list.seen.map((s) => {
    if (s.key !== key) return s;
    const { precision: _, ...rest } = s;
    if (s.precision === "day" && m[2] === "00:00") return { ...rest, ...dayOnly(m[1]) };
    const at = new Date(`${m[1]}T${m[2]}`).getTime();
    return Number.isFinite(at) ? { ...rest, at } : s;
  });
  return { ...list, seen, updated: now };
}

/** A position, and how far off it may be. */
export interface Fix {
  lat: number;
  lng: number;
  /** Metres, as the phone reported it. */
  acc: number;
}

export interface Checklist {
  id: string;
  title: string;
  place: ChecklistPlace;
  /** In the order they were seen. */
  seen: Sighting[];
  /** Species ticked that weren't on the expected list. */
  added: ChecklistSpecies[];
  /**
   * The expected list as it was first fetched — kept so the list doesn't shift
   * under a half-finished holiday as GBIF gains records, and so it opens
   * without a signal.
   */
  expected: ChecklistSpecies[] | null;
  /** How many `expected` holds — kept beside it, so a list of checklists needn't read the lists. */
  expectedCount?: number;
  /** Whether `expected` is only the commonest, the search having hit its limit. */
  truncated: boolean;
  /**
   * The commonest species recorded within 100 km — the likely ones a small
   * circle's records missed. Fetched when that section is first opened (or the
   * list is saved for offline), then kept like `expected`.
   */
  wider?: ChecklistSpecies[] | null;
  /** How many `wider` holds, beside it like `expectedCount`. */
  widerCount?: number;
  /** When it was saved to use without a signal: kept even if nothing's ticked yet. */
  offline?: number;
  created: number;
  updated: number;
}

// ── The address ─────────────────────────────────────────────────────────────

/** `?lat=&lng=&r=&scope=&area=&name=` → the place, or null when there isn't one. */
export function placeFromParams(sp: URLSearchParams): ChecklistPlace | null {
  const lat = Number(sp.get("lat"));
  const lng = Number(sp.get("lng"));
  if (!sp.get("lat") || !sp.get("lng") || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const wkt = sp.get("area") || undefined;
  return {
    lat: Number(lat.toFixed(3)),
    lng: Number(lng.toFixed(3)),
    radiusKm: snapRadiusKm(sp.get("r")),
    ...(wkt ? { wkt } : {}),
    // No scope is everything, as on the map.
    scope: sp.get("scope") ? parseScope(sp.get("scope")) : "all",
  };
}

export function placeParams(place: ChecklistPlace): URLSearchParams {
  const p = new URLSearchParams({ lat: place.lat.toFixed(3), lng: place.lng.toFixed(3) });
  if (place.wkt) p.set("area", place.wkt);
  else p.set("r", String(place.radiusKm));
  if (place.scope !== "all") p.set("scope", place.scope);
  return p;
}

/** Two places that would ask for the same expected list. */
export const samePlace = (a: ChecklistPlace, b: ChecklistPlace) =>
  placeParams(a).toString() === placeParams(b).toString();

/**
 * Where the 100 km circle is centred: the middle of a boundary's extent, so it covers a
 * park evenly whichever point it was searched from; a circle's own centre otherwise.
 */
export function widerCentre(place: ChecklistPlace): { lat: number; lng: number } {
  // Each vertex is "lng lat" (and maybe more), between commas and brackets.
  const points = (place.wkt ?? "")
    .split(/[(),]/)
    .map((v) => v.trim().split(/\s+/).map(Number))
    .filter((v) => v.length >= 2 && Number.isFinite(v[0]) && Number.isFinite(v[1]));
  if (!points.length) return { lat: place.lat, lng: place.lng };
  const lngs = points.map((v) => v[0]);
  const lats = points.map((v) => v[1]);
  const mid = (v: number[]) => +((Math.min(...v) + Math.max(...v)) / 2).toFixed(4);
  return { lat: mid(lats), lng: mid(lngs) };
}

/** "Around 33.963° S, 18.404° E" — a title for a place nobody named. */
export function defaultTitle(place: ChecklistPlace): string {
  const lat = `${Math.abs(place.lat).toFixed(3)}° ${place.lat < 0 ? "S" : "N"}`;
  const lng = `${Math.abs(place.lng).toFixed(3)}° ${place.lng < 0 ? "W" : "E"}`;
  // The radius is in the line under the title already.
  return `${place.wkt ? "Area at" : "Around"} ${lat}, ${lng}`;
}

/** The link that opens a checklist for a place, from the map. */
export function checklistHref(place: ChecklistPlace, title?: string | null): string {
  const p = placeParams(place);
  if (title) p.set("name", title);
  return `/checklist?${p}`;
}

// ── Sharing sightings ───────────────────────────────────────────────────────
//
// `seen=` is the sightings in order: each one `<key>.<minutes>`, where the
// first entry's minutes are since the epoch and every later one's are since the
// sighting before it, in base 36 — so a day's list costs a few characters a
// species, not a JSON blob. A step is negative ("-1a") once the order has been
// edited, since the order is what's kept and each sighting keeps its own time.
// A sighting known to the day alone ends in `~d` ("<key>.<minutes>~d"): a
// reader from before that was carried reads the minutes and lets the rest go.
//
// `add=` names every species seen: `<key>~<binomial>~<common>~<group>~<category>~<records>`.
// The recipient's page fetches the expected list afresh, and it needn't hold
// everything the sender's did — GBIF moves on, a long list's cut-off moves
// with it, and species added by hand were never on it — so a sighting the
// link only gave a key for could be counted but never shown.
// Keys never contain `.`, `,` or `~` (GBIF keys are alphanumeric; a hand-added
// species without one is keyed by its binomial).

const MINUTE = 60_000;

export function encodeSightings(seen: readonly Sighting[]): string {
  let prev = 0;
  return seen
    .map((s) => {
      const m = Math.round(s.at / MINUTE);
      // Negative when the order was edited to put a later sighting first.
      const out = `${s.key}.${(m - prev).toString(36)}${s.precision === "day" ? "~d" : ""}`;
      prev = m;
      return out;
    })
    .join(",");
}

export function decodeSightings(value: string | null): Sighting[] {
  if (!value) return [];
  const out: Sighting[] = [];
  const keys = new Set<string>();
  let prev = 0;
  for (const part of value.split(",")) {
    const dot = part.lastIndexOf(".");
    const key = dot > 0 ? part.slice(0, dot) : part;
    const [step, mark] = dot > 0 ? part.slice(dot + 1).split("~") : [];
    const delta = step ? parseInt(step, 36) : NaN;
    // The step counts even for an entry that's dropped: every later time is
    // relative to it.
    prev = Number.isFinite(delta) ? prev + delta : prev;
    if (!key || keys.has(key)) continue;
    keys.add(key);
    out.push(mark === "d" ? { key, at: prev * MINUTE, precision: "day" } : { key, at: prev * MINUTE });
  }
  return out;
}

const clean = (s: string) => s.replace(/[~,]/g, " ").trim();

export function encodeAdded(species: readonly ChecklistSpecies[]): string {
  return species
    .map((s) => [s.key, s.name, s.common ?? "", s.taxonGroup, s.category, String(s.records || "")].map(clean).join("~"))
    .join(",");
}

export function decodeAdded(value: string | null): ChecklistSpecies[] {
  if (!value) return [];
  return value.split(",").flatMap((part) => {
    const [key, name, common, taxonGroup, category, records] = part.split("~");
    if (!key || !name) return [];
    const n = Number(records);
    return [
      { key, name, common: common || null, taxonGroup: taxonGroup ?? "", category: category || "NE", records: Number.isFinite(n) && n > 0 ? n : 0 },
    ];
  });
}

/**
 * The link to share: the place and its title always; the sightings only when
 * asked to share them, so "send my mum the same list" and "show her what I
 * saw" are both one tap.
 *
 * Every sighting is named in full (`add=`) so the recipient sees it whatever
 * their own expected list holds. That's some ninety characters a species, and
 * a long trip's link would be past what hosts and messaging apps will carry:
 * over `maxLength`, only the species added by hand are named, and the rest go
 * by key alone, which the recipient's expected list names for all but a few.
 */
export const SHARE_LINK_MAX = 6000;
export function shareHref(origin: string, list: Checklist, withSightings: boolean, maxLength = SHARE_LINK_MAX): string {
  const p = placeParams(list.place);
  p.set("name", list.title);
  // When it was made: GBIF keeps growing, so the same place lists more later.
  // The day where it was made, not in UTC, which is a day off for half the world.
  const made = new Date(list.created);
  p.set("made", `${made.getFullYear()}-${String(made.getMonth() + 1).padStart(2, "0")}-${String(made.getDate()).padStart(2, "0")}`);
  if (withSightings && list.seen.length) {
    const known = new Map([...(list.expected ?? []), ...list.added].map((s) => [s.key, s]));
    // Only what can be named: a sighting this list can't show can't be shared either.
    const seen = list.seen.filter((s) => known.has(s.key));
    p.set("seen", encodeSightings(seen));
    if (seen.length) p.set("add", encodeAdded(seen.map((s) => known.get(s.key)!)));
    if (`${origin}/checklist?${p}`.length > maxLength) {
      const byHand = new Set(list.added.map((s) => s.key));
      const named = seen.filter((s) => byHand.has(s.key)).map((s) => known.get(s.key)!);
      if (named.length) p.set("add", encodeAdded(named));
      else p.delete("add");
    }
  }
  return `${origin}/checklist?${p}`;
}

/**
 * The sightings as plain text, to paste into a message or a notebook: the
 * place, then each species seen, in order, with when, and the link to the
 * list itself last. Only what can be named, as with the link.
 */
export function checklistText(list: Checklist, link: string, when: (at: number, precision?: SightingPrecision) => string): string {
  const known = new Map([...(list.expected ?? []), ...list.added].map((s) => [s.key, s]));
  const seen = list.seen.filter((s) => known.has(s.key));
  const lines = seen.map((x, i) => {
    const s = known.get(x.key)!;
    const name = s.common?.trim() ? `${s.common.trim()} (${s.name})` : s.name;
    return `${i + 1}. ${name} · ${when(x.at, x.precision)}`;
  });
  return [`${list.title}: ${seen.length} species seen`, "", ...lines, "", link].join("\n");
}

/**
 * The address a phone's home-screen copy opens: this checklist, sightings and
 * all, marked as the owner's own (`keep`).
 *
 * On an iPhone the home-screen app has storage of its own, apart from
 * Safari's, so a list kept in Safari isn't there the first time it opens —
 * this carries it across. Where storage is shared (Android), the id finds the
 * list already there and the rest is ignored.
 */
export function homeScreenHref(list: Checklist, maxLength = Infinity): string {
  const p = placeParams(list.place);
  p.set("name", list.title);
  p.set("id", list.id);
  p.set("keep", "1");
  const bare = `/checklist?${p}`;
  const known = new Map([...(list.expected ?? []), ...list.added].map((s) => [s.key, s]));
  const seen = list.seen.filter((s) => known.has(s.key));
  if (seen.length) p.set("seen", encodeSightings(seen));
  // Everything added, ticked or not. Only those: an expected species in it
  // would open as an added one, and be counted twice.
  if (list.added.length) p.set("add", encodeAdded(list.added));
  const full = `/checklist?${p}`;
  // A long list's sightings would make an address too long to fetch the manifest by.
  return full.length <= maxLength ? full : bare;
}

/** Whether a checklist would be lost by not saving it: used, or saved for offline. */
export const isTouched = (list: Checklist) =>
  list.seen.length > 0 || list.added.length > 0 || list.updated > list.created || !!list.offline;

// ── Ticking ─────────────────────────────────────────────────────────────────

/** Seen ↔ not seen. Unticking drops it from the order; ticking puts it last. */
/** Ticks or unticks one. A tick is dated now, last; or `dated` (a past day's, say), in its place. */
export function toggleSeen(list: Checklist, key: string, now: number, dated?: Omit<Sighting, "key">): Checklist {
  const seen = list.seen.some((s) => s.key === key) ? list.seen.filter((s) => s.key !== key) : withSighting(list.seen, key, now, dated);
  return { ...list, seen, updated: now };
}

/**
 * A new sighting in its place in the order. Ticked now, last, whatever times
 * the others carry. Dated, after every one on an earlier day or earlier the
 * same day; one known to the day alone after all of its day's — the one
 * remembered later — so none of theirs are renumbered. Not after today's.
 */
function withSighting(seen: readonly Sighting[], key: string, now: number, dated?: Omit<Sighting, "key">): Sighting[] {
  const s = { key, ...(dated ?? { at: now }) };
  if (!dated) return [...seen, s];
  const order = (x: Pick<Sighting, "at" | "precision">) => [sightingDay(x), x.precision === "day" ? Infinity : x.at] as const;
  const [day, t] = order(s);
  let i = seen.length;
  while (i > 0) {
    const [d, u] = order(seen[i - 1]);
    if (d < day || (d === day && u <= t)) break;
    i--;
  }
  return [...seen.slice(0, i), s, ...seen.slice(i)];
}

/** Puts where it was seen on a sighting just made; one that has a place keeps it. */
export function placeSighting(list: Checklist, key: string, where: Fix): Checklist {
  const round = (v: number) => Math.round(v * 1e5) / 1e5;
  const at = { lat: round(where.lat), lng: round(where.lng), acc: Math.round(where.acc) };
  return { ...list, seen: list.seen.map((s) => (s.key === key && !s.where ? { ...s, where: at } : s)) };
}

/**
 * The place's outline, for a map: its boundary, or its circle. A boundary is
 * the WKT sent to GBIF, a POLYGON or MULTIPOLYGON of "lng lat" pairs.
 */
export function placeShape(place: Pick<ChecklistPlace, "lat" | "lng" | "radiusKm" | "wkt">): GeoJSON.MultiPolygon {
  const wkt = place.wkt?.trim() ?? "";
  const body = wkt.replace(/^[A-Z ]+/i, "").trim();
  const multi = /^MULTIPOLYGON/i.test(wkt);
  // "((ring),(hole))" for a polygon; "(((ring)),((ring)))" for several.
  const polygons = (multi ? body.slice(1, -1).split(/\)\s*\)\s*,\s*\(\s*\(/) : [body])
    .map((polygon) =>
      polygon
        .replace(/^[\s(]+|[\s)]+$/g, "")
        .split(/\)\s*,\s*\(/)
        .map((ring) =>
          ring
            .split(",")
            .map((v) => v.trim().split(/\s+/).map(Number))
            .filter((v) => v.length >= 2 && Number.isFinite(v[0]) && Number.isFinite(v[1]))
            .map((v) => [v[0], v[1]]),
        )
        .filter((ring) => ring.length >= 3),
    )
    .filter((polygon) => polygon.length);
  if (polygons.length) return { type: "MultiPolygon", coordinates: polygons };
  return { type: "MultiPolygon", coordinates: [circleRing(place.lat, place.lng, place.radiusKm * 1000)] };
}

/** A circle on the ground, as a polygon's rings. */
export function circleRing(lat: number, lng: number, metres: number, segments = 96): number[][][] {
  const perLat = 111_320;
  const perLng = perLat * Math.max(Math.cos((lat * Math.PI) / 180), 1e-6);
  const ring: number[][] = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * 2 * Math.PI;
    ring.push([lng + (metres * Math.cos(a)) / perLng, lat + (metres * Math.sin(a)) / perLat]);
  }
  return [ring];
}

/**
 * Moves a sighting one place earlier (-1) or later (+1) in the order — for a
 * tick made in the wrong order. Its time stays its own: the order is what was
 * wrong, not the clock.
 */
export function moveSighting(
  list: Checklist,
  key: string,
  by: -1 | 1,
  now: number,
  /** Which sightings are on screen: a move skips over any that aren't. */
  shown: (key: string) => boolean = () => true
): Checklist {
  const i = list.seen.findIndex((s) => s.key === key);
  if (i < 0) return list;
  let j = i + by;
  while (j >= 0 && j < list.seen.length && !shown(list.seen[j].key)) j += by;
  if (j < 0 || j >= list.seen.length) return list;
  const seen = [...list.seen];
  [seen[i], seen[j]] = [seen[j], seen[i]];
  return { ...list, seen, updated: now };
}

/**
 * Puts the sightings on screen into a new order — a drag in "Edit order". Those
 * not on screen keep their places; the shown ones fill the shown slots in the
 * order given. Times stay their own, as with moveSighting.
 */
export function reorderSightings(list: Checklist, order: string[], now: number): Checklist {
  const shown = new Set(order);
  const byKey = new Map(list.seen.map((s) => [s.key, s]));
  const next = order.filter((k) => byKey.has(k));
  if (next.length !== order.length) return list;
  let i = 0;
  const seen = list.seen.map((s) => (shown.has(s.key) ? byKey.get(next[i++])! : s));
  if (seen.every((s, j) => s === list.seen[j])) return list;
  return { ...list, seen, updated: now };
}

/** A species that wasn't expected, added and ticked in one go. */
export function addSpecies(list: Checklist, species: ChecklistSpecies, now: number, dated?: Omit<Sighting, "key">): Checklist {
  const known = list.added.some((a) => a.key === species.key) || list.expected?.some((e) => e.key === species.key);
  const added = known ? list.added : [...list.added, species];
  const seen = list.seen.some((s) => s.key === species.key) ? list.seen : withSighting(list.seen, species.key, now, dated);
  return { ...list, added, seen, updated: now };
}

// ── Reading the list ────────────────────────────────────────────────────────

export type ChecklistSort = "records" | "name" | "seen";

export const CHECKLIST_SORT_LABELS: Record<ChecklistSort, string> = {
  records: "Most recorded",
  name: "A–Z",
  seen: "Order seen",
};

export const displayName = (s: Pick<ChecklistSpecies, "common" | "name">) => s.common?.trim() || s.name;

/** How the list can be split into headed sections, if at all. */
export type ChecklistGrouping = "none" | "group" | "order" | "family";

export const CHECKLIST_GROUPING_LABELS: Record<ChecklistGrouping, string> = {
  none: "No groups",
  group: "By group",
  order: "By order",
  family: "By family",
};

/**
 * Whether a list kept before order and family (and their English names) were
 * carried needs them fetched to be grouped by them.
 */
export const lacksTaxonomy = (species: readonly ChecklistSpecies[]) =>
  species.length > 0 && species.every((s) => s.family === undefined || s.familyCommon === undefined);

/**
 * The rows in headed sections, each keeping the order the rows came in.
 * Sections by `rank` where given (the broad groups' own order), else
 * alphabetically; what has no section ("Not known") last.
 */
export function inSections(
  rows: readonly ChecklistSpecies[],
  sectionOf: (s: ChecklistSpecies) => string | null | undefined,
  rank?: (section: string) => number,
  /** A section's English name, from any of its rows that has one. */
  commonOf?: (s: ChecklistSpecies) => string | null | undefined,
): { name: string; common: string | null; rows: ChecklistSpecies[] }[] {
  const UNKNOWN = "Not known";
  const sections = new Map<string, ChecklistSpecies[]>();
  for (const s of rows) {
    const name = sectionOf(s) || UNKNOWN;
    const list = sections.get(name);
    if (list) list.push(s);
    else sections.set(name, [s]);
  }
  return [...sections.entries()]
    .sort(([a], [b]) => (a === UNKNOWN ? 1 : 0) - (b === UNKNOWN ? 1 : 0) || (rank ? rank(a) - rank(b) : 0) || a.localeCompare(b))
    .map(([name, rows]) => ({ name, common: (name !== UNKNOWN && commonOf && rows.map(commonOf).find(Boolean)) || null, rows }));
}

/**
 * Recorded here only a few times (1 to 3): shown faded in the list. Most
 * mistakes sit here (a misidentification, a captive animal, a mistyped
 * coordinate), but so do real, little-recorded species, so they're faded and
 * never hidden. A species added by hand (no records) isn't faded.
 */
export const FEW_RECORDS = 3;

export function rarelyRecorded(s: Pick<ChecklistSpecies, "records">): boolean {
  return s.records > 0 && s.records <= FEW_RECORDS;
}

/**
 * Names in the reader's own alphabet. One collator, made once: a list of
 * thousands is sorted again whenever it's filtered, and `localeCompare` sets a
 * new one up for every pair it compares.
 */
const byName = new Intl.Collator();

/**
 * The rows to show: expected and added together, narrowed by a search and a
 * filter, in the order asked for. "Order seen" puts the sightings first, in
 * the order they happened, and the rest after them by records.
 */
export function checklistRows(
  species: readonly ChecklistSpecies[],
  seen: readonly Sighting[],
  opts: { query?: string; show?: "all" | "seen" | "unseen"; sort: ChecklistSort; group?: (s: ChecklistSpecies) => boolean }
): ChecklistSpecies[] {
  const order = new Map(seen.map((s, i) => [s.key, i]));
  const q = opts.query?.trim().toLowerCase();
  const rows = species.filter(
    (s) =>
      (!q || s.name.toLowerCase().includes(q) || (s.common?.toLowerCase().includes(q) ?? false)) &&
      (opts.show !== "seen" || order.has(s.key)) &&
      (opts.show !== "unseen" || !order.has(s.key)) &&
      (!opts.group || opts.group(s))
  );
  const byRecords = (a: ChecklistSpecies, b: ChecklistSpecies) =>
    b.records - a.records || byName.compare(displayName(a), displayName(b));
  if (opts.sort === "name") rows.sort((a, b) => byName.compare(displayName(a), displayName(b)));
  else if (opts.sort === "seen")
    rows.sort((a, b) => (order.get(a.key) ?? Infinity) - (order.get(b.key) ?? Infinity) || byRecords(a, b));
  else rows.sort(byRecords);
  return rows;
}
