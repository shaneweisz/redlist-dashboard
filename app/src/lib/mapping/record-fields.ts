/**
 * What a record's panel says: its fields as GBIF published them, this
 * dashboard's notes about it, the one-line hover text for its flag, and which
 * records share its position.
 *
 * Pure, so the map component can stay a component and these can be tested
 * without loading it.
 */
import type { Georeference } from "./georeferences";
import { knownInstitutionName } from "./grscicoll";
import type { PointComparison } from "./iucn-point-file";
import { contextNote } from "./occurrence-taxa-groups";
import type { OccurrenceFeature } from "./occurrence-types";
import { type QualityFlag, QUALITY_FLAG_LABELS } from "./quality-flags";
import { formatBasis, isOutsideNativeRange } from "./record-filter";

/** The key records at one spot share: coordinates to four decimals (about 11 m). */
export function positionKey(position: readonly [number, number] | readonly number[]): string {
  return `${position[0].toFixed(4)},${position[1].toFixed(4)}`;
}

/**
 * Records sharing a position, keyed by rounded coordinates: the assessor's own
 * where they've supplied any, otherwise GBIF's. Records with neither are left out.
 */
export function groupByPosition(
  includedOccurrences: OccurrenceFeature[],
  georeferences: Record<number, { decimalLongitude: number; decimalLatitude: number }>
): Map<string, OccurrenceFeature[]> {
  const groups = new Map<string, OccurrenceFeature[]>();
  for (const o of includedOccurrences) {
    const position = georeferences[o.properties.gbifID]
      ? [georeferences[o.properties.gbifID].decimalLongitude, georeferences[o.properties.gbifID].decimalLatitude]
      : o.geometry?.coordinates;
    if (!position) continue;
    const key = positionKey(position);
    const group = groups.get(key);
    if (group) group.push(o);
    else groups.set(key, [o]);
  }
  return groups;
}

/**
 * What this dashboard has to say about a record, as one line of hover text
 * for the flag in the corner of its panel.
 *
 * A mark rather than rows of prose: that a record is questioned is worth
 * seeing at a glance, and six cleaning tests spelled out cost more of the
 * panel than the record's own fields.
 */
export function buildRecordMarks(
  feature: OccurrenceFeature,
  effectiveNativeCountries: string[] | undefined,
  nativeRangeSourceLabel: string
): string | null {
  const p = feature.properties;
  const marks = (p.qualityFlags ?? []).map((f) => QUALITY_FLAG_LABELS[f as QualityFlag] || f);
  if (isOutsideNativeRange(p.countryCode, effectiveNativeCountries)) {
    // Named for the source, as in the table: POWO and the Red List can
    // disagree about where a species is native.
    marks.push(
      `Outside ${nativeRangeSourceLabel} native range${p.country ? ` (recorded in ${p.country})` : ""}`
    );
  }
  return marks.length ? marks.join(" · ") : null;
}

/** What a record's fields are read against. */
export interface RecordFieldsContext {
  /** The species the map is of, for saying whose record a context record isn't. */
  scientificName?: string;
  assessorDates: Record<number, { eventDate: string }>;
  assessorNotes: Record<number, { text: string }>;
  /** Institution names fetched from GrSciColl so far, by institution key. */
  institutionNames: Record<string, string>;
  /** The imported point file's rows, by the GBIF record each matched. */
  pointFileByGbifId: ReadonlyMap<number, PointComparison>;
}

/**
 * A record's fields as label/value pairs, in the order an assessor reads
 * them: what it is, where and when, who says so, then the caveats.
 *
 * What GBIF publishes, and nothing else: the cleaning flags and the
 * native-range check are marks on the map beside the point they concern,
 * where they can be seen without opening anything.
 */
export function buildRecordFields(
  feature: OccurrenceFeature,
  { scientificName, assessorDates, assessorNotes, institutionNames, pointFileByGbifId }: RecordFieldsContext,
  mine?: Georeference,
  inat?: { observer: string | null },
  // Set where the georeference editor is drawn under these fields: what
  // the assessor supplied is in the boxes there, and repeating it in the
  // table above them made the panel say everything twice.
  opts: { editorBelow?: boolean } = {}
) {
  const p = feature.properties;
  const position = mine
    ? [mine.decimalLongitude, mine.decimalLatitude]
    : feature.geometry?.coordinates;
  const uncertainty = mine?.coordinateUncertaintyInMeters ?? p.coordinateUncertaintyInMeters;
  // What GBIF publishes about the record, and what this dashboard says
  // about it, kept apart. Mixed together, "Outside native range" read as
  // another field off the record rather than a call we made about it.
  const rows: { label: string; value: string; link?: boolean }[] = [];
  const notes: { label: string; value: string; flag?: boolean }[] = [];
  const text = (value: unknown) =>
    (Array.isArray(value) ? value.join(", ") : value == null ? "" : String(value)).trim();
  const add = (label: string, value: unknown, link = false) => {
    const t = text(value);
    if (t) rows.push({ label, value: t, link });
  };

  add("Species", p.species);
  // The CoL name it is filed under, where that isn't the species itself: a
  // synonym or a subspecies, which the map's shapes tell apart.
  if (p.colUsageName && p.colUsageName !== p.species) add("Filed as", p.colUsageName);
  // First among the notes: everything else about the record is read
  // differently once you know it isn't this species'.
  if (p.context) notes.push({ label: "Not counted", value: contextNote(p.context, scientificName) });
  add("Basis", formatBasis(p.basisOfRecord));
  // The assessor's own reading of the label wins over GBIF's transcription,
  // and says so — the same bargain as their coordinates.
  const myDate = assessorDates[p.gbifID];
  add("Date", myDate ? `${myDate.eventDate} · your date` : (p.eventDate ?? p.year));
  if (myDate && (p.eventDate ?? p.year)) add("Date on GBIF", p.eventDate ?? p.year);
  add("Type", p.typeStatus);
  add("Locality", p.locality || p.verbatimLocality);
  add("Country", p.country);
  // With the editor below, this table goes back to being what GBIF
  // published: its coordinates where it has any, its uncertainty, and
  // nothing about the position you supplied.
  const ownFields = opts.editorBelow && mine;
  const shownPosition = ownFields ? feature.geometry?.coordinates : position;
  const shownUncertainty = ownFields ? p.coordinateUncertaintyInMeters : uncertainty;
  if (shownPosition) {
    add("Coordinates", `${shownPosition[1].toFixed(4)}, ${shownPosition[0].toFixed(4)}`);
  }
  add(
    mine && !ownFields ? "Radius" : "GPS uncertainty",
    shownUncertainty == null
      ? null
      : shownUncertainty >= 1000
        ? `${(shownUncertainty / 1000).toFixed(1)} km`
        : `${shownUncertainty} m`
  );
  if (mine && !ownFields) {
    add("Coordinates by", "You");
    add("Method", mine.georeferenceProtocol);
    // The reasoning is where an address gets written down — the GEOLocate
    // result, the herbarium's page for the sheet — so it is the one field
    // whose links are worth following from here.
    add("Note", assessorNotes[p.gbifID]?.text ?? mine.georeferenceRemarks, true);
  }
  if (p.basisOfRecord === "PRESERVED_SPECIMEN") {
    // Two fields, not one joined pair. A record can carry a collection
    // without an institution code — GBIF names the holder through its
    // GrSciColl key instead — and joining them labelled the collection as
    // the institution: Naturalis's sheets read "Institution: Botany".
    //
    // The registry's name for the holder beats the code where we have it:
    // "Naturalis Biodiversity Center" says who has the sheet, and "K"
    // only says so to someone who already knows.
    const holder = p.institutionKey
      ? institutionNames[p.institutionKey] ?? knownInstitutionName(p.institutionKey) ?? undefined
      : undefined;
    add("Institution", holder ?? p.institutionCode);
    add("Collection", p.collectionCode);
  }
  add("Catalogue no.", p.catalogNumber);
  add("Recorded by", p.recordedBy ?? inat?.observer);
  add("Identified by", p.identifiedBy);
  add("Elevation", p.elevation ?? p.verbatimElevation);
  add("Dataset", p.datasetName);
  add("GBIF id", p.gbifID);

  /*
   * The imported point for this record, folded in rather than given a
   * panel of its own.
   *
   * Two tooltips for one specimen — GBIF's and the assessment's — made you
   * hold both in your head and diff them by eye, which is the whole task.
   * Only what differs is listed, and nothing is said at all where the two
   * agree: agreement is the expected case, and a row announcing it on
   * every matched record buries the one line that matters.
   */
  const imported = pointFileByGbifId.get(p.gbifID);
  if (imported) {
    const point = imported.point;
    const drift = imported.fromGbif;
    if (drift != null && drift >= 100) {
      notes.push({
        label: "Imported position",
        value: `${drift >= 1000 ? `${(drift / 1000).toFixed(1)} km` : `${Math.round(drift)} m`} from GBIF's`,
        flag: true,
      });
    }
    // Only a real disagreement is worth a row. The two sides spell the
    // same value differently — "PreservedSpecimen" against GBIF's
    // "PRESERVED_SPECIMEN", "J. Smith" against "J Smith" — so they're
    // compared with case, spacing and punctuation taken out.
    const same = (x: string, y: string) =>
      x.toLowerCase().replace(/[^a-z0-9]/g, "") === y.toLowerCase().replace(/[^a-z0-9]/g, "");
    const differs = (label: string, csv: unknown, gbif: unknown) => {
      const a = String(csv ?? "").trim();
      const b = String(gbif ?? "").trim();
      if (!a || same(a, b)) return;
      notes.push({ label: `Imported ${label}`, value: b ? `${a} — GBIF: ${b}` : a, flag: !!b });
    };
    differs("year", point.fields.event_year, p.year);
    differs("catalogue no.", point.fields.catalog_no, p.catalogNumber);
    differs("recorded by", point.fields.recordedby, p.recordedBy);
    differs("basis", point.fields.basisofrec, p.basisOfRecord);
  }
  return { fields: rows, notes };
}

/** A record's panel fields, with the viewer's own context already bound: see buildRecordFields. */
export type RecordFieldsOf = (
  feature: OccurrenceFeature,
  mine?: Georeference,
  inat?: { observer: string | null },
  opts?: { editorBelow?: boolean }
) => ReturnType<typeof buildRecordFields>;
