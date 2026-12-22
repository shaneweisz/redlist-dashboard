import { describe, expect, it } from "vitest";
import type { OccurrenceFeature } from "@/lib/mapping/occurrence-types";
import { sortRecords } from "@/lib/mapping/record-list-rows";
import { buildRecordColumns } from "../columns";
import type { RecordColumnsContext } from "../types";

type Props = OccurrenceFeature["properties"];
const record = (gbifID: number, properties: Partial<Props> = {}): OccurrenceFeature => ({
  type: "Feature",
  properties: { gbifID, ...properties } as Props,
  geometry: null,
});
const ids = (rows: OccurrenceFeature[]) => rows.map((f) => f.properties.gbifID);

// Only what the columns' values read; nothing here draws a cell.
const context = (over: Partial<RecordColumnsContext> = {}) =>
  ({ isOutsideNativeRange: () => false, nativeRangeSourceLabel: "POWO", variant: "records", unfolded: new Set(), ...over }) as RecordColumnsContext;

describe("the record list's columns", () => {
  const rows = [
    record(1, { eventDate: "2001-05-02T00:00:00" }),
    record(2),
    record(3, { year: 1990 }),
    record(4),
  ];

  it("sorts undated records last in both directions", () => {
    const columns = buildRecordColumns(context());
    expect(ids(sortRecords(rows, columns, "date", true))).toEqual([3, 1, 2, 4]);
    expect(ids(sortRecords(rows, columns, "date", false))).toEqual([1, 3, 2, 4]);
  });

  it("sorts by the assessor's date where there is one", () => {
    const dates = { 2: { eventDate: "1951" } } as unknown as RecordColumnsContext["dates"];
    const columns = buildRecordColumns(context({ dates }));
    expect(ids(sortRecords(rows, columns, "date", true))).toEqual([2, 3, 1, 4]);
  });

  it("shows a transcribed elevation as written, and GBIF's own in metres", () => {
    const elevation = buildRecordColumns(context()).find((c) => c.key === "elevation")!;
    const cell = (properties: Partial<Props>) => { const f = record(1, properties); return elevation.render!(f.properties, f, 0); };
    expect(cell({ verbatimElevation: "ca. 2200 m" })).toBe("ca. 2200 m");
    expect(cell({ verbatimElevation: "5000 ft" })).toBe("5000 ft");
    expect(cell({ elevation: 1200, verbatimElevation: "ca. 2200 m" })).toBe("1200 m");
    expect(cell({ depth: 30 })).toBe("-30 m");
    expect(cell({})).toBeNull();
  });

  it("gives every column a key of its own", () => {
    const keys = buildRecordColumns(context({ variant: "excluded", duplicates: new Map([[1, [record(9)]]]) })).map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
