/**
 * FAO major fishing areas: the ocean zones a Red List assessment records for a
 * marine species, as it records countries for a terrestrial one
 * (assessment_faos in the Red List database; the sync's fao_areas column).
 *
 * In the app an area is a place code beside the two-letter country codes:
 * "FAO" + its number (FAO27). That keeps one selection (the `countries=` URL
 * param) and one stats object for both, and a code can never collide with a
 * country's. The map shows either countries or FAO areas, never both at once.
 *
 * Names are IUCN's (fao_lookup). Shapes: public/maps/fao-areas.json, simplified
 * from Marine Regions' FAO major fishing areas (marineregions.org, CC BY 4.0).
 */

export const FAO_PREFIX = "FAO";

/** IUCN's 19 FAO major fishing areas, by number. */
export const FAO_AREA_NAMES: Record<string, string> = {
  "18": "Arctic Sea",
  "21": "Atlantic – northwest",
  "27": "Atlantic – northeast",
  "31": "Atlantic – western central",
  "34": "Atlantic – eastern central",
  "37": "Mediterranean and Black Sea",
  "41": "Atlantic – southwest",
  "47": "Atlantic – southeast",
  "48": "Atlantic – Antarctic",
  "51": "Indian Ocean – western",
  "57": "Indian Ocean – eastern",
  "58": "Indian Ocean – Antarctic",
  "61": "Pacific – northwest",
  "67": "Pacific – northeast",
  "71": "Pacific – western central",
  "77": "Pacific – eastern central",
  "81": "Pacific – southwest",
  "87": "Pacific – southeast",
  "88": "Pacific – Antarctic",
};

/** Every FAO area's place code (FAO18 … FAO88). */
export const FAO_AREA_CODES = Object.keys(FAO_AREA_NAMES).map((n) => FAO_PREFIX + n);

/** The place code for an FAO area number: "27" → "FAO27". */
export const faoPlaceCode = (n: string): string => FAO_PREFIX + n;

/** The area number of an FAO place code ("FAO27" → "27"), or null for anything else. */
export function faoAreaNumber(code: string): string | null {
  if (!code.startsWith(FAO_PREFIX)) return null;
  const n = code.slice(FAO_PREFIX.length);
  return n in FAO_AREA_NAMES ? n : null;
}

export const isFaoCode = (code: string): boolean => faoAreaNumber(code) != null;

/** An FAO code's area name ("Atlantic – northeast"), else null. */
export function faoAreaLabel(code: string): string | null {
  const n = faoAreaNumber(code);
  return n ? FAO_AREA_NAMES[n] : null;
}

/** Which of the two kinds of place a selection holds (an empty one reads as countries). */
export type PlaceKind = "countries" | "ocean";
export function placeKindOf(codes: Iterable<string>): PlaceKind {
  for (const c of codes) if (isFaoCode(c)) return "ocean";
  return "countries";
}

/**
 * Whether a species is recorded in any of the selected places: its countries,
 * or its FAO areas (already place codes on the row, see toSpeciesRow).
 */
export function inPlaces(s: { countries: string[]; fao_areas?: string[] }, places: ReadonlySet<string>): boolean {
  if (s.countries.some((c) => places.has(c))) return true;
  return !!s.fao_areas?.some((c) => places.has(c));
}

/** Every place a species is recorded in: its countries, then its FAO areas. */
export function placesOf(s: { countries: string[]; fao_areas?: string[] }): string[] {
  return s.fao_areas?.length ? [...s.countries, ...s.fao_areas] : s.countries;
}

/**
 * A map click on a place, applied to the selection: a plain click selects just
 * it (or clears it, if it was the only one); a ctrl/cmd-click toggles it in the
 * set. A selection holds one kind of place, so a ctrl-click on the other kind
 * starts afresh rather than mixing countries with FAO areas.
 */
export function pickPlace(prev: ReadonlySet<string>, code: string, multi: boolean): Set<string> {
  if (multi && (prev.size === 0 || placeKindOf(prev) === placeKindOf([code]))) {
    const next = new Set(prev);
    if (next.has(code)) next.delete(code);
    else next.add(code);
    return next;
  }
  if (prev.size === 1 && prev.has(code)) return new Set();
  return new Set([code]);
}

/** A place code's display name: the country's, or the FAO area's. */
export function placeName(code: string, countryNames: Record<string, string>): string {
  return faoAreaLabel(code) ?? countryNames[code] ?? code;
}
