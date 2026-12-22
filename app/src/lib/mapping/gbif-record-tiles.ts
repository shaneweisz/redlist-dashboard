/**
 * All of a species' mapped GBIF records, as map tiles: a count for each small cell of
 * the map, made by GBIF. Behind the sample's dots they show the range the sample misses
 * (the cheetah's newest 300 records reach 8 of its 29 countries, and not Iran).
 *
 * GBIF's `adhoc` tiles rather than its faster `density` ones: these take
 * several taxonKeys and any search filter, so they cover every name the species
 * counts and follow the date filter. Fetched by the browser straight from GBIF,
 * which allows it and has them cached for 20 minutes.
 *
 * Each cell comes as the centre of its records (`GEO_CENTROID`), to draw at a
 * size of our choosing. The default is the box around them, which for a lone
 * locality is too small to see. Squares of a set size (`bin=square`) don't line
 * up with GBIF's cells, which leaves false gaps in stripes, and a tile with no
 * records in it answers 400 rather than "empty".
 *
 * https://techdocs.gbif.org/en/openapi/v2/maps
 */
import { GBIF_CHECKLIST_KEY } from "@/lib/gbif";
import { BASIS_OF_RECORD, type RecordTypeKey } from "./record-filter";

/** The one layer inside each tile. */
export const GBIF_TILE_LAYER = "occurrence";

/**
 * The zooms GBIF regroups the records at. Between them its tiles hold the same
 * dots in the same places (checked zoom by zoom on the cheetah, December 2026),
 * so each of these is drawn on until the next: asking for every zoom's own
 * tiles only swapped the dots for themselves, with a blink.
 */
export const GROUPING_ZOOMS = [0, 1, 4, 7, 10, 13] as const;

/** How many geohash characters name a group's box, at each of those. */
export const GEOHASH_LENGTH: Record<number, number> = { 0: 2, 1: 3, 4: 4, 7: 5, 10: 6, 13: 7 };

/** One of GBIF's groups of records, as its tiles give it. */
export interface RecordCell {
  geohash: string;
  total: number;
  /** The middle of its records, where the dot is. */
  lng: number;
  lat: number;
}

/** How far past a grouping's zoom it takes over, so that on the way out its dots are still there to fade. */
const TAKEOVER = 0.4;

/** The grouping to draw at a map zoom. */
export function groupingZoom(zoom: number): number {
  return GROUPING_ZOOMS.findLast((z) => zoom >= z + TAKEOVER) ?? 0;
}

/** The dates as GBIF's eventDate range, or null for every date. */
export const eventDateRange = (dates?: { from: string | null; to: string | null }) =>
  dates?.from || dates?.to ? `${dates.from ?? "*"},${dates.to ?? "*"}` : null;

/** The tile URL template for these taxa, record types and dates, or null where there is nothing to ask for. */
export function gbifRecordTiles(
  taxonKeys: readonly string[],
  checkedTypes: Record<RecordTypeKey, boolean>,
  { country, dates }: { country?: string | null; dates?: { from: string | null; to: string | null } } = {},
): string | null {
  const bases = BASIS_OF_RECORD.filter((b) => checkedTypes[b.key]).map((b) => b.gbif);
  if (taxonKeys.length === 0 || bases.length === 0) return null;
  const params = new URLSearchParams({
    srs: "EPSG:3857",
    checklistKey: GBIF_CHECKLIST_KEY,
    hasCoordinate: "true",
    hasGeospatialIssue: "false",
    mode: "GEO_CENTROID",
  });
  for (const key of taxonKeys) params.append("taxonKey", key);
  if (bases.length < BASIS_OF_RECORD.length) for (const b of bases) params.append("basisOfRecord", b);
  if (country) params.set("country", country.toUpperCase());
  const eventDate = eventDateRange(dates);
  if (eventDate) params.set("eventDate", eventDate);
  return `https://api.gbif.org/v2/map/occurrence/adhoc/{z}/{x}/{y}.mvt?${params}`;
}
