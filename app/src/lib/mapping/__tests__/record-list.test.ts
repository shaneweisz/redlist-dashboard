import { describe, expect, it } from "vitest";
import type { OccurrenceFeature } from "../occurrence-types";
import { isGeoreferenceable } from "../georeferences";
import {
  clampColumnWidth,
  layoutWithColumnMoved,
  layoutWithVisible,
  MAX_COLUMN_WIDTH,
  MIN_COLUMN_WIDTH,
  orderColumns,
} from "../record-list-layout";
import { parseColumnPrefs, parseSortPrefs } from "../record-list-prefs";
import {
  findMatchingIds,
  firstSortAscending,
  sortRecords,
  withUnfoldedDuplicates,
  type SortableColumn,
} from "../record-list-rows";
import { catalogOf, elevationOf, elevationSourceText, flagsOf, localityOf, parseVerbatimElevation, recordDateText } from "../record-list-values";

type Props = OccurrenceFeature["properties"];
const record = (gbifID: number, properties: Partial<Props> = {}): OccurrenceFeature => ({
  type: "Feature",
  properties: { gbifID, ...properties } as Props,
  geometry: null,
});
const ids = (rows: OccurrenceFeature[]) => rows.map((f) => f.properties.gbifID);

const COLUMNS: SortableColumn[] = [
  { key: "date", value: (p) => recordDateText(p) || null },
  { key: "elevation", value: (p) => elevationOf(p) },
  { key: "country", value: (p) => p.country ?? null },
];

describe("saved preferences", () => {
  it("reads a stored sort, and nothing from what isn't one", () => {
    expect(parseSortPrefs('{"key":"country","asc":true}')).toEqual({ key: "country", asc: true });
    expect(parseSortPrefs(null)).toBeNull();
    expect(parseSortPrefs("")).toBeNull();
    expect(parseSortPrefs('{"key":"country"}')).toBeNull();
    expect(parseSortPrefs('{"key":3,"asc":true}')).toBeNull();
    expect(parseSortPrefs("null")).toBeNull();
  });

  it("reads a stored layout, with or without widths", () => {
    expect(parseColumnPrefs('{"order":["a","b"],"visible":["a"]}')).toEqual({ order: ["a", "b"], visible: ["a"] });
    expect(parseColumnPrefs('{"order":["a"],"visible":["a"],"widths":{"a":120}}')?.widths).toEqual({ a: 120 });
    expect(parseColumnPrefs('{"order":["a"]}')).toBeNull();
    expect(parseColumnPrefs('{"order":"a","visible":[]}')).toBeNull();
    expect(parseColumnPrefs(null)).toBeNull();
  });

  it("leaves text that isn't JSON to the caller", () => {
    expect(() => parseSortPrefs("{")).toThrow();
    expect(() => parseColumnPrefs("{")).toThrow();
  });
});

describe("column layout", () => {
  const cols = ["date", "marks", "country", "rowNumber", "locality"].map((key) => ({ key }));
  const keys = (list: { key: string }[]) => list.map((c) => c.key);

  it("puts the pinned columns first and leaves the rest as they come", () => {
    expect(keys(orderColumns(cols, null))).toEqual(["marks", "rowNumber", "date", "country", "locality"]);
  });

  it("applies a saved order, ignoring unknown keys and appending new columns", () => {
    expect(keys(orderColumns(cols, ["locality", "gone", "date"]))).toEqual([
      "marks", "rowNumber", "locality", "date", "country",
    ]);
  });

  it("keeps pinned columns first even when a saved order names them", () => {
    expect(keys(orderColumns(cols, ["country", "marks", "date"]))).toEqual([
      "marks", "rowNumber", "country", "date", "locality",
    ]);
  });

  it("stores the shown columns in the columns' own order", () => {
    expect(layoutWithVisible(["a", "b", "c"], ["c", "a", "zzz"], { a: 80 })).toEqual({
      order: ["a", "b", "c"],
      visible: ["a", "c"],
      widths: { a: 80 },
    });
  });

  it("moves a dragged column to where it was dropped", () => {
    const shown = new Set(["a", "c", "d"]);
    expect(layoutWithColumnMoved(["a", "b", "c", "d"], shown, {}, "d", "b")).toEqual({
      order: ["a", "d", "b", "c"],
      visible: ["a", "d", "c"],
      widths: {},
    });
    expect(layoutWithColumnMoved(["a", "b", "c", "d"], shown, {}, "a", "c")?.order).toEqual(["b", "c", "a", "d"]);
  });

  it("moves nothing for a drop that isn't one", () => {
    const shown = new Set(["a"]);
    expect(layoutWithColumnMoved(["a", "b"], shown, {}, null, "b")).toBeNull();
    expect(layoutWithColumnMoved(["a", "b"], shown, {}, "a", "a")).toBeNull();
    expect(layoutWithColumnMoved(["a", "b"], shown, {}, "x", "b")).toBeNull();
    expect(layoutWithColumnMoved(["a", "b"], shown, {}, "a", "x")).toBeNull();
  });

  it("keeps a dragged width within bounds", () => {
    expect(clampColumnWidth(10)).toBe(MIN_COLUMN_WIDTH);
    expect(clampColumnWidth(5000)).toBe(MAX_COLUMN_WIDTH);
    expect(clampColumnWidth(200)).toBe(200);
  });
});

describe("sorting", () => {
  const rows = [
    record(1, { eventDate: "2001-05-02T00:00:00", elevation: 300, country: "Peru" }),
    record(2, { eventDate: "1990-01-01", country: "Chile" }),
    record(3, { year: 2010, month: 3, elevation: 100 }),
    record(4, { elevation: 200, country: "Brazil" }),
  ];

  it("sorts numbers both ways with blanks last either way", () => {
    expect(ids(sortRecords(rows, COLUMNS, "elevation", true))).toEqual([3, 4, 1, 2]);
    expect(ids(sortRecords(rows, COLUMNS, "elevation", false))).toEqual([1, 4, 3, 2]);
  });

  it("sorts text both ways with blanks last either way", () => {
    expect(ids(sortRecords(rows, COLUMNS, "country", true))).toEqual([4, 2, 1, 3]);
    expect(ids(sortRecords(rows, COLUMNS, "country", false))).toEqual([1, 2, 4, 3]);
  });

  it("keeps the order of records that tie", () => {
    const tied = [record(7, { country: "Peru" }), record(5, { country: "Peru" }), record(6, { country: "Peru" })];
    expect(ids(sortRecords(tied, COLUMNS, "country", true))).toEqual([7, 5, 6]);
    expect(ids(sortRecords(tied, COLUMNS, "country", false))).toEqual([7, 5, 6]);
  });

  it("returns the same array for a column the table doesn't have, and a new one otherwise", () => {
    expect(sortRecords(rows, COLUMNS, "nope", true)).toBe(rows);
    expect(sortRecords(rows, COLUMNS, "country", true)).not.toBe(rows);
    expect(ids(rows)).toEqual([1, 2, 3, 4]);
  });

  it("starts dates and measures largest first, text A to Z", () => {
    for (const key of ["date", "uncertainty", "elevation", "gbifID", "coordinates"]) {
      expect(firstSortAscending(key)).toBe(false);
    }
    for (const key of ["country", "locality", "recordedBy", "marks"]) {
      expect(firstSortAscending(key)).toBe(true);
    }
  });
});

describe("find in table", () => {
  const rows = [
    record(1, { country: "Peru", eventDate: "2001-05-02" }),
    record(2, { country: "Chile", elevation: 2001 }),
    record(3, { country: "peruvian Amazon" }),
  ];

  it("matches text in any column, whatever its case, in row order", () => {
    expect(findMatchingIds(rows, COLUMNS, " PERU ")).toEqual([1, 3]);
    expect(findMatchingIds(rows, COLUMNS, "2001")).toEqual([1, 2]);
  });

  it("matches nothing for an empty search, and only in the columns given", () => {
    expect(findMatchingIds(rows, COLUMNS, "   ")).toEqual([]);
    expect(findMatchingIds(rows, [COLUMNS[2]], "2001")).toEqual([]);
  });
});

describe("unfolded duplicates", () => {
  const rows = [record(1), record(2)];
  const duplicates = new Map([[1, [record(10), record(11)]], [2, [record(20)]]]);

  it("draws a primary's duplicates beneath it only when unfolded", () => {
    expect(ids(withUnfoldedDuplicates(rows, duplicates, new Set([1])))).toEqual([1, 10, 11, 2]);
    expect(ids(withUnfoldedDuplicates(rows, duplicates, new Set()))).toEqual([1, 2]);
    expect(ids(withUnfoldedDuplicates(rows, duplicates, new Set([2, 99])))).toEqual([1, 2, 20]);
  });

  it("returns the same rows when there are no duplicates", () => {
    expect(withUnfoldedDuplicates(rows, undefined, new Set([1]))).toBe(rows);
    expect(withUnfoldedDuplicates(rows, new Map(), new Set([1]))).toBe(rows);
  });
});

describe("cell values", () => {
  it("shows the date part of a date, or as much as is recorded", () => {
    expect(recordDateText(record(1, { eventDate: "2001-05-02T10:00:00Z" }).properties)).toBe("2001-05-02");
    expect(recordDateText(record(1, { year: 1987, month: 4 }).properties)).toBe("1987-04");
    expect(recordDateText(record(1, { year: 1987 }).properties)).toBe("1987");
    expect(recordDateText(record(1).properties)).toBe("");
  });

  it("falls back to the verbatim locality", () => {
    expect(localityOf(record(1, { locality: "Cusco", verbatimLocality: "x" }).properties)).toBe("Cusco");
    expect(localityOf(record(1, { verbatimLocality: "near Cusco" }).properties)).toBe("near Cusco");
    expect(localityOf(record(1).properties)).toBe("");
  });

  it("reads elevation, then depth as a negative, then the transcribed text", () => {
    expect(elevationOf(record(1, { elevation: 0, depth: 5 }).properties)).toBe(0);
    expect(elevationOf(record(1, { depth: 12 }).properties)).toBe(-12);
    expect(elevationOf(record(1, { verbatimElevation: "2200 m" }).properties)).toBe(2200);
    expect(elevationOf(record(1, { verbatimElevation: "ca. 2200 m" }).properties)).toBe(2200);
    expect(elevationOf(record(1, { verbatimElevation: "unknown" }).properties)).toBeNull();
    expect(elevationOf(record(1).properties)).toBeNull();
  });

  it("reads the metres out of a transcribed elevation", () => {
const cases: [string, number | null][] = [
      ["1900", 1900],
      ["1900 m", 1900],
      ["ca. 2200 msnm", 2200],
      ["c. 850m.", 850],
      ["alt. 432.5 m", 432.5],
      [".5 m", 0.5],
      ["200 m.a.s.l.", 200],
      ["0", 0],
      ["sea level", null],
      ["s.n.", null],
      ["", null],
      // Thousands and decimals, however the label wrote them.
      ["1,900 m", 1900],
      ["1 900 m", 1900],
      ["1\u00a0900 m", 1900],
      ["1.900 m", 1900],
      ["1'200 m", 1200],
      ["1\u2019200 m", 1200],
      ["1.900,5 m", 1900.5],
      ["1,900.5 m", 1900.5],
      ["12,5 m", 12.5],
      ["432.500 m", 432.5],
      ["12,500 ft", 3810],
      // Not thousands: the result would be higher than anywhere on land.
      ["200 300 m", 200],
      ["500,600 m", 500],
      ["100 000", 100],
      // The first number: the lower end of a range, never the tolerance.
      ["1900-2000 m", 1900],
      ["1900 \u2013 2000", 1900],
      ["1 200 \u2013 1 500 m", 1200],
      ["between 300 and 400 m", 300],
      ["1200/1500 m", 1200],
      ["1200, 1500 m", 1200],
      ["1200,1500 m", 1200],
      ["1200 \u00e0 1500 m", 1200],
      ["2000 3000 m", 2000],
      ["(1200-)1500 m", 1200],
      ["0-50", 0],
      ["1500 \u00b1 50 m", 1500],
      ["1500 +/- 50 m", 1500],
      ["1500 m (4921 ft)", 1500],
      // Feet are converted, alone and in a range.
      ["5000 ft", 1524],
      ["5000 feet", 1524],
      ["5,000ft.", 1524],
      ["4500 pieds", 1372],
      ["3000'", 914],
      ["3000\u2019", 914],
      ["5000-6000 ft", 1524],
      ["5000 to 6000 feet", 1524],
      ["Elev. 7,000-8,000 ft.", 2134],
      ["2000 ft (600 m)", 610],
      ["-1 ft", 0],
      // A mark that isn't feet.
      ["3\u00b015'S 1200 m", 3],
      ["'1200'", 1200],
      // A minus sign only at the very start; elsewhere a dash separates.
      ["-12 m", -12],
      ["\u22125 m", -5],
      ["Alt - 500 m", 500],
      ["alt. -2000 m", 2000],
      // Known limits: other units are read as metres.
      ["1.5 km", 1.5],
    ];
    for (const [text, metres] of cases) expect([text, parseVerbatimElevation(text)]).toEqual([text, metres]);
  });

  it("names the transcribed text only when the number comes from it", () => {
    expect(elevationSourceText(record(1, { verbatimElevation: "ca. 2200 m" }).properties)).toBe("ca. 2200 m");
    expect(elevationSourceText(record(1, { elevation: 2200, verbatimElevation: "ca. 2200 m" }).properties)).toBeNull();
    expect(elevationSourceText(record(1, { depth: 3, verbatimElevation: "x" }).properties)).toBeNull();
    expect(elevationSourceText(record(1).properties)).toBeNull();
  });

  it("joins the catalogue codes that exist", () => {
    expect(catalogOf(record(1, { institutionCode: "K", catalogNumber: "K000123" }).properties)).toBe("K · K000123");
    expect(catalogOf(record(1).properties)).toBe("");
  });

  it("adds the native range flag after the record's own, named for its source", () => {
    const outside = (code: string | null | undefined) => code === "FR";
    expect(flagsOf(record(1, { countryCode: "FR" }).properties, outside, "POWO")).toEqual(["Outside POWO native range"]);
    expect(flagsOf(record(1, { countryCode: "PE" }).properties, outside, "POWO")).toEqual([]);
    const flagged = flagsOf(record(1, { countryCode: "FR", gbifIssues: ["ZERO_COORDINATE"] }).properties, outside, "Red List");
    expect(flagged).toHaveLength(2);
    expect(flagged[0].startsWith("GBIF: ")).toBe(true);
    expect(flagged[1]).toBe("Outside Red List native range");
  });

  it("offers a georeference where GBIF has no coordinates or flags them", () => {
    expect(isGeoreferenceable(record(1, { coordinateStatus: "missing" }).properties)).toBe(true);
    expect(isGeoreferenceable(record(1, { coordinateStatus: "issue" }).properties)).toBe(true);
    expect(isGeoreferenceable(record(1, { coordinateStatus: "mapped" }).properties)).toBe(false);
    expect(isGeoreferenceable(record(1).properties)).toBe(false);
  });
});
