import { QUALITY_FLAG_LABELS, type QualityFlag } from "@/lib/mapping/quality-flags";
import { formatGbifIssue } from "@/lib/gbif";
import type { OccurrenceFeature } from "@/lib/mapping/occurrence-types";

/** What a column sorts and is searched by; null is a blank. */
export type SortValue = string | number | null;

/**
 * The rest of the Darwin Core a GBIF occurrence carries, available from the
 * column picker and off by default. The default set (record-list-layout.ts) is what an
 * assessor reads first; these are what they reach for when a particular question comes
 * up — a name's type status, an eDNA record's sampling protocol, somebody
 * else's georeferenceRemarks on the same locality.
 */
export const EXTRA_COLUMNS: { key: string; label: string; title: string; numeric?: boolean }[] = [
  // Taxonomy
  { key: "acceptedScientificName", label: "Accepted name", title: "acceptedScientificName" },
  { key: "scientificNameAuthorship", label: "Authorship", title: "scientificNameAuthorship" },
  { key: "verbatimScientificName", label: "Verbatim name", title: "verbatimScientificName — the name as the publisher wrote it" },
  { key: "taxonRank", label: "Rank", title: "taxonRank" },
  { key: "taxonomicStatus", label: "Taxonomic status", title: "taxonomicStatus" },
  { key: "iucnRedListCategory", label: "IUCN category", title: "iucnRedListCategory, as GBIF holds it" },
  { key: "kingdom", label: "Kingdom", title: "kingdom" },
  { key: "phylum", label: "Phylum", title: "phylum" },
  { key: "class", label: "Class", title: "class" },
  { key: "order", label: "Order", title: "order" },
  { key: "family", label: "Family", title: "family" },
  { key: "genus", label: "Genus", title: "genus" },
  // The record
  { key: "occurrenceStatus", label: "Occurrence status", title: "occurrenceStatus — present or absent" },
  { key: "individualCount", label: "Individuals", title: "individualCount", numeric: true },
  { key: "organismQuantity", label: "Quantity", title: "organismQuantity", numeric: true },
  { key: "organismQuantityType", label: "Quantity type", title: "organismQuantityType" },
  { key: "sex", label: "Sex", title: "sex" },
  { key: "lifeStage", label: "Life stage", title: "lifeStage" },
  { key: "behavior", label: "Behaviour", title: "behavior" },
  { key: "degreeOfEstablishment", label: "Degree of establishment", title: "degreeOfEstablishment" },
  { key: "pathway", label: "Pathway", title: "pathway — how it got there, for introductions" },
  { key: "typeStatus", label: "Type status", title: "typeStatus — holotype, paratype, …" },
  { key: "preparations", label: "Preparations", title: "preparations — how the specimen is preserved" },
  { key: "fieldNumber", label: "Field number", title: "fieldNumber" },
  { key: "occurrenceRemarks", label: "Occurrence remarks", title: "occurrenceRemarks" },
  { key: "occurrenceID", label: "Occurrence ID", title: "occurrenceID — the publisher's own identifier" },
  // The event
  { key: "day", label: "Day", title: "day", numeric: true },
  { key: "eventTime", label: "Time", title: "eventTime" },
  { key: "verbatimEventDate", label: "Verbatim date", title: "verbatimEventDate — the date as written on the label" },
  { key: "dateIdentified", label: "Date identified", title: "dateIdentified" },
  { key: "identificationRemarks", label: "Identification remarks", title: "identificationRemarks" },
  { key: "samplingProtocol", label: "Sampling protocol", title: "samplingProtocol" },
  { key: "samplingEffort", label: "Sampling effort", title: "samplingEffort" },
  { key: "habitat", label: "Habitat", title: "habitat" },
  // The place
  { key: "continent", label: "Continent", title: "continent" },
  { key: "county", label: "County", title: "county" },
  { key: "municipality", label: "Municipality", title: "municipality" },
  { key: "waterBody", label: "Water body", title: "waterBody" },
  { key: "island", label: "Island", title: "island" },
  { key: "islandGroup", label: "Island group", title: "islandGroup" },
  { key: "higherGeography", label: "Higher geography", title: "higherGeography" },
  { key: "verbatimLocality", label: "Verbatim locality", title: "verbatimLocality — the locality as written on the label" },
  { key: "locationRemarks", label: "Location remarks", title: "locationRemarks" },
  { key: "coordinatePrecision", label: "Coordinate precision", title: "coordinatePrecision", numeric: true },
  { key: "geodeticDatum", label: "Datum", title: "geodeticDatum" },
  { key: "elevationAccuracy", label: "Elevation accuracy", title: "elevationAccuracy", numeric: true },
  { key: "depth", label: "Depth", title: "depth in metres", numeric: true },
  { key: "depthAccuracy", label: "Depth accuracy", title: "depthAccuracy", numeric: true },
  { key: "georeferencedBy", label: "Georeferenced by", title: "georeferencedBy — who placed the published coordinates" },
  { key: "georeferenceProtocol", label: "Georeference protocol", title: "georeferenceProtocol" },
  { key: "georeferenceSources", label: "Georeference sources", title: "georeferenceSources" },
  { key: "georeferenceRemarks", label: "Georeference remarks", title: "georeferenceRemarks" },
  // Dataset and rights
  { key: "publishingCountry", label: "Publishing country", title: "publishingCountry" },
  { key: "protocol", label: "Protocol", title: "protocol — how GBIF ingested the record" },
  { key: "license", label: "Licence", title: "license" },
  { key: "rightsHolder", label: "Rights holder", title: "rightsHolder" },
  { key: "references", label: "References", title: "references — the publisher's page for this record" },
  { key: "lastInterpreted", label: "Last interpreted", title: "lastInterpreted — when GBIF last processed it" },
  { key: "isSequenced", label: "Sequenced", title: "isSequenced — has associated sequence data" },
  { key: "isInCluster", label: "In cluster", title: "isInCluster — GBIF thinks this duplicates another record" },
];

/** Date part only — GBIF eventDates carry a time component we never show. */
export function recordDateText(p: OccurrenceFeature["properties"]): string {
  if (p.eventDate) return p.eventDate.slice(0, 10);
  if (p.year != null) return p.month != null ? `${p.year}-${String(p.month).padStart(2, "0")}` : String(p.year);
  return "";
}

/** Locality, falling back to verbatimLocality (all iNaturalist records have). */
export function localityOf(p: OccurrenceFeature["properties"]): string {
  return p.locality || p.verbatimLocality || "";
}

const FEET_WORD = String.raw`(?:ft|feet|foot|pies?|pieds?)\b`;
const FEET_MARK = String.raw`['′’ʼ](?![\w\d])`;
const METRES = String.raw`(?:m|mts?|msnm|masl|meters?|metres?|metros?)\b`;
/** Between the two ends of a range: a dash or other mark, or a short joining word. */
const RANGE_JOIN = String.raw`(?:\s*[-–—/~…]+\s*|\s+(?:to|or|and|a|y|bis|à|e|tot)\s+)`;
const METRES_AFTER = new RegExp(String.raw`^\s*${METRES}`, "i");
/** After a number: an optional upper end making it a range, then feet as a word, or as a mark. */
const FEET_AFTER = new RegExp(String.raw`^(?:${RANGE_JOIN}\d[\d.]*)?\s*(?:(${FEET_WORD})|${FEET_MARK})`, "i");
/** Nothing on land is higher, in feet or in metres. */
const HIGHEST = 30000;

/**
 * The number of metres in a transcribed elevation ("1900", "ca. 2200 m",
 * "1 900 msnm", "1.900 m", "5000 ft"), or null when there is no number in it.
 *
 * Deliberately plain, so what it gives is predictable:
 * - It reads the first number. A range gives its lower end, and a tolerance
 *   ("1500 ± 50 m") or a second unit ("1500 m (4921 ft)") is not looked at.
 * - One space, comma, full stop or apostrophe before exactly three digits
 *   groups thousands, where that gives 1,000 to 30,000. So "1.900 m" is 1900,
 *   and so is the rare "1.900" that meant a decimal.
 * - A comma before one or two digits is a decimal point.
 * - Feet are converted and rounded to the metre, since the column says
 *   metres. Other units (km, fathoms) are not recognised.
 * - A minus sign counts only at the very start: elsewhere a dash separates.
 */
export function parseVerbatimElevation(text: string): number | null {
  const plain = text
    .replace(/(?<![\d.,'’ʼ])([1-9]\d{0,2})[ \u00a0\u202f.,'’ʼ](\d{3})(?![\d'’ʼ]|[.,]\d{3})/g, (whole, lead: string, rest: string) =>
      Number(lead + rest) <= HIGHEST ? lead + rest : whole
    )
    .replace(/(\d),(?=\d{1,2}(?!\d))/g, "$1.");
  const first = /\d+(?:\.\d+)?|\.\d+/.exec(plain);
  if (!first) return null;
  const negative = /^\s*[-−]\s*$/.test(plain.slice(0, first.index));
  const value = parseFloat(first[0]) * (negative ? -1 : 1);
  const after = plain.slice(first.index + first[0].length);
  if (METRES_AFTER.test(after)) return value;
  const feet = FEET_AFTER.exec(after);
  // A bare mark is feet only when it is the one such mark and nothing says
  // coordinates: "3°15'S" and a quoted "'1200'" are not heights in feet.
  const isFeet = feet != null && (feet[1] != null || (!plain.includes("°") && (plain.match(/['′’ʼ]/g) ?? []).length === 1));
  return isFeet ? Math.round(value * 0.3048) + 0 : value;
}

/** The transcribed elevation, when that is where the Elevation column's number comes from. */
export function elevationSourceText(p: OccurrenceFeature["properties"]): string | null {
  return p.elevation == null && p.depth == null && p.verbatimElevation ? p.verbatimElevation : null;
}

/** Elevation, or depth shown as a negative when only depth is recorded. */
export function elevationOf(p: OccurrenceFeature["properties"]): number | null {
  if (p.elevation != null) return p.elevation;
  if (p.depth != null) return -p.depth;
  // Herbarium sheets often only have the transcribed string ("1900", "ca. 2200 m"),
  // which is worth showing: elevation is one of the strongest constraints when
  // georeferencing a historical locality by hand.
  if (p.verbatimElevation) return parseVerbatimElevation(p.verbatimElevation);
  return null;
}

/**
 * Everything this dashboard has to say against a record: GBIF's own geospatial
 * issues, the coordinate-cleaning checks it trips, and whether it falls outside
 * the native range. One list, so the flag in the margin and the Flags column
 * can never disagree about whether a record is questioned.
 */
export function flagsOf(
  p: OccurrenceFeature["properties"],
  isOutsideNativeRange: (countryCode: string | null | undefined) => boolean,
  nativeRangeSourceLabel: string
): string[] {
  const flags = (p.gbifIssues ?? []).map((i) => `GBIF: ${formatGbifIssue(i)}`);
  flags.push(...(p.qualityFlags ?? []).map((f) => QUALITY_FLAG_LABELS[f as QualityFlag] ?? f));
  // Named for the source it came from: POWO and the Red List can disagree
  // about where a species is native, and which of them called this record
  // out is the first thing you need to know to judge it.
  if (isOutsideNativeRange(p.countryCode)) flags.push(`Outside ${nativeRangeSourceLabel} native range`);
  return flags;
}

/** institutionCode / collectionCode / catalogNumber, compacted into one cell. */
export function catalogOf(p: OccurrenceFeature["properties"]): string {
  return [p.institutionCode, p.collectionCode, p.catalogNumber].filter(Boolean).join(" · ");
}
