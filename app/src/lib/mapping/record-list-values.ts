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

const FEET = String.raw`(?:ft|feet|foot|pies?)\b|['′’ʼ]`;
const METRES = String.raw`(?:m|mts?|msnm|masl|meters?|metres?|metros?)\b`;
/** After a number: an optional second number making it a range, then the unit. */
const UNIT_AFTER = new RegExp(
  String.raw`^\s*(?:(?:[-–—]|to|or|and|a|y|bis)\s*\d[\d.]*\s*)?(?:(${FEET})|${METRES})`,
  "i"
);
/** Nothing on land is higher, so a larger reading means the separators were misread. */
const HIGHEST_FEET = 30000;

/**
 * The number of metres in a transcribed elevation ("1900", "ca. 2200 m",
 * "1 900 msnm", "1.900 m", "5000 ft"), or null when there is no number in it.
 *
 * - The number read is the first one with a unit after it, else the first.
 * - A range gives its lower end.
 * - Feet are converted and rounded to the metre, since the column says
 *   metres. Other units (km, fathoms) are not recognised.
 * - A space, comma or full stop before exactly three digits groups thousands.
 * - A minus sign counts only at the very start: elsewhere a dash separates.
 */
export function parseVerbatimElevation(text: string): number | null {
  const plain = text
    .replace(/(?<![\d.,])(\d{1,3})[ \u00a0\u202f](?=\d{3}(?!\d))/g, "$1")
    .replace(/(?<![\d.,])([1-9]\d{0,2})((?:\.\d{3})+)(?![\d.])/g, (whole, lead: string, groups: string) => {
      const joined = lead + groups.replace(/\./g, "");
      return Number(joined) <= HIGHEST_FEET ? joined : whole;
    })
    .replace(/(\d),(?=\d{3}(?!\d))/g, "$1")
    .replace(/(\d),(?=\d{1,2}(?!\d))/g, "$1.");
  const numbers = [...plain.matchAll(/\d+(?:\.\d+)?/g)];
  if (numbers.length === 0) return null;
  const after = (m: RegExpMatchArray) => UNIT_AFTER.exec(plain.slice(m.index! + m[0].length));
  const chosen = numbers.find((m) => after(m)) ?? numbers[0];
  const negative = /^\s*[-−]\s*$/.test(plain.slice(0, chosen.index!));
  const value = parseFloat(chosen[0]) * (negative ? -1 : 1);
  return after(chosen)?.[1] ? Math.round(value * 0.3048) : value;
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
