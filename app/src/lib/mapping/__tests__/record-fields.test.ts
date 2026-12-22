import { describe, expect, it } from "vitest";
import { QUALITY_FLAG_LABELS, type QualityFlag } from "../quality-flags";
import type { Georeference } from "../georeferences";
import type { PointComparison } from "../iucn-point-file";
import type { OccurrenceFeature } from "../occurrence-types";
import { groupByPosition, positionKey, buildRecordFields, buildRecordMarks, type RecordFieldsContext } from "../record-fields";

const record = (gbifID: number, properties: Partial<OccurrenceFeature["properties"]> = {}, at: [number, number] | null = [10.123456, 20.654321]): OccurrenceFeature => ({
  type: "Feature",
  properties: { gbifID, ...properties },
  geometry: at ? { type: "Point", coordinates: at } : null,
});
const context = (over: Partial<RecordFieldsContext> = {}): RecordFieldsContext => ({
  assessorDates: {},
  assessorNotes: {},
  institutionNames: {},
  pointFileByGbifId: new Map(),
  ...over,
});
const georeference = (over: Partial<Georeference> = {}) =>
  ({ gbifID: 1, decimalLatitude: -1.5, decimalLongitude: 30.25, coordinateUncertaintyInMeters: 2500, georeferenceProtocol: "Typed", georeferenceRemarks: "old remark", ...over }) as Georeference;
const row = (fields: ReturnType<typeof buildRecordFields>["fields"], label: string) => fields.find((f) => f.label === label)?.value;

describe("positionKey and groupByPosition", () => {
  it("rounds to four decimals", () => {
    expect(positionKey([10.123456, 20.654321])).toBe("10.1235,20.6543");
  });

  it("groups by the assessor's position where there is one, and leaves out the unplaced", () => {
    const a = record(1);
    const b = record(2, {}, [10.12346, 20.65432]);
    const moved = record(3, {}, [50, 50]);
    const placed = record(4, {}, null);
    const unplaced = record(5, {}, null);
    const at = { decimalLongitude: 10.12345, decimalLatitude: 20.65431 };
    const groups = groupByPosition([a, b, moved, placed, unplaced], { 3: at, 4: at });
    expect([...groups.keys()]).toEqual(["10.1235,20.6543"]);
    expect(groups.get("10.1235,20.6543")).toEqual([a, b, moved, placed]);
  });
});

describe("buildRecordMarks", () => {
  it("joins the cleaning flags' labels and the native-range call, or is null", () => {
    expect(buildRecordMarks(record(1), ["KE"], "POWO")).toBeNull();
    const marks = buildRecordMarks(record(1, { qualityFlags: ["made_up_flag"], countryCode: "TZ", country: "Tanzania" }), ["KE"], "POWO");
    expect(marks).toBe("made_up_flag · Outside POWO native range (recorded in Tanzania)");
    expect(buildRecordMarks(record(1, { countryCode: "TZ" }), ["KE"], "IUCN")).toBe("Outside IUCN native range");
    const [flag, label] = Object.entries(QUALITY_FLAG_LABELS)[0] as [QualityFlag, string];
    expect(buildRecordMarks(record(1, { qualityFlags: [flag] }), undefined, "POWO")).toBe(label);
  });
});

describe("buildRecordFields", () => {
  it("lists what GBIF publishes, in reading order, skipping blanks", () => {
    const { fields, notes } = buildRecordFields(
      record(7, { species: "Aus bus", colUsageName: "Aus bus var. cus", basisOfRecord: "HUMAN_OBSERVATION", year: 1999, country: "Kenya", coordinateUncertaintyInMeters: 250, identifiedBy: " " }),
      context(),
      undefined,
      { observer: "someone" }
    );
    expect(fields.map((f) => f.label)).toEqual(["Species", "Filed as", "Basis", "Date", "Country", "Coordinates", "GPS uncertainty", "Recorded by", "GBIF id"]);
    expect(row(fields, "Coordinates")).toBe("20.6543, 10.1235");
    expect(row(fields, "GPS uncertainty")).toBe("250 m");
    expect(row(fields, "Date")).toBe("1999");
    expect(row(fields, "Recorded by")).toBe("someone");
    expect(notes).toEqual([]);
  });

  it("puts the assessor's date first and keeps GBIF's beside it", () => {
    const { fields } = buildRecordFields(record(1, { eventDate: "1950-01-01" }), context({ assessorDates: { 1: { eventDate: "1949-12-30" } } }));
    expect(row(fields, "Date")).toBe("1949-12-30 · your date");
    expect(row(fields, "Date on GBIF")).toBe("1950-01-01");
  });

  it("shows the assessor's position, radius and note, unless the editor is below", () => {
    const feature = record(1, { coordinateUncertaintyInMeters: 30 });
    const own = buildRecordFields(feature, context({ assessorNotes: { 1: { text: "see https://example.org" } } }), georeference());
    expect(row(own.fields, "Coordinates")).toBe("-1.5000, 30.2500");
    expect(row(own.fields, "Radius")).toBe("2.5 km");
    expect(row(own.fields, "Coordinates by")).toBe("You");
    expect(own.fields.find((f) => f.label === "Note")).toEqual({ label: "Note", value: "see https://example.org", link: true });
    expect(row(buildRecordFields(feature, context(), georeference()).fields, "Note")).toBe("old remark");

    const below = buildRecordFields(feature, context(), georeference(), undefined, { editorBelow: true });
    expect(row(below.fields, "Coordinates")).toBe("20.6543, 10.1235");
    expect(row(below.fields, "GPS uncertainty")).toBe("30 m");
    expect(below.fields.map((f) => f.label)).not.toContain("Coordinates by");
  });

  it("names a specimen's holder from the registry over its code", () => {
    const sheet = { basisOfRecord: "PRESERVED_SPECIMEN", institutionKey: "no-such-key", institutionCode: "L", collectionCode: "Botany" };
    const named = buildRecordFields(record(1, sheet), context({ institutionNames: { "no-such-key": "Naturalis Biodiversity Center" } })).fields;
    expect([row(named, "Institution"), row(named, "Collection")]).toEqual(["Naturalis Biodiversity Center", "Botany"]);
    expect(row(buildRecordFields(record(1, sheet), context()).fields, "Institution")).toBe("L");
    expect(buildRecordFields(record(1, { ...sheet, basisOfRecord: "HUMAN_OBSERVATION" }), context()).fields.map((f) => f.label)).not.toContain("Institution");
  });

  it("says first that a context record is not counted", () => {
    const { notes } = buildRecordFields(record(1, { context: "split" }), context({ scientificName: "Aus bus" }));
    expect(notes[0].label).toBe("Not counted");
  });

  it("lists only where the imported point disagrees with GBIF", () => {
    const imported = {
      point: { row: 2, latitude: 0, longitude: 0, fields: { event_year: "1998", catalog_no: "K-000 123", recordedby: "J Smith", basisofrec: "PreservedSpecimen" } },
      matched: null,
      fromGbif: 1500,
      fromMine: null,
    } as unknown as PointComparison;
    const feature = record(1, { year: 1999, catalogNumber: "K000123", recordedBy: "J. Smith", basisOfRecord: "PRESERVED_SPECIMEN" });
    expect(buildRecordFields(feature, context({ pointFileByGbifId: new Map([[1, imported]]) })).notes).toEqual([
      { label: "Imported position", value: "1.5 km from GBIF's", flag: true },
      { label: "Imported year", value: "1998 — GBIF: 1999", flag: true },
    ]);
    const close = { ...imported, fromGbif: 99 } as PointComparison;
    expect(buildRecordFields(record(1, { year: 1998 }), context({ pointFileByGbifId: new Map([[1, close]]) })).notes).toEqual([
      { label: "Imported catalogue no.", value: "K-000 123", flag: false },
      { label: "Imported recorded by", value: "J Smith", flag: false },
      { label: "Imported basis", value: "PreservedSpecimen", flag: false },
    ]);
  });
});
