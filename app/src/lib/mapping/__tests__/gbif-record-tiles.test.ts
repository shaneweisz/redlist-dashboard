import { describe, expect, it } from "vitest";
import { gbifRecordTiles, groupingZoom } from "../gbif-record-tiles";
import { defaultCheckedTypes } from "../record-filter";

const params = (url: string | null) => new URL(url!).searchParams;

describe("gbifRecordTiles", () => {
  it("asks for every counted taxon, without the records GBIF flags", () => {
    const url = gbifRecordTiles(["A", "B"], defaultCheckedTypes());
    expect(url).toContain("/adhoc/{z}/{x}/{y}.mvt?");
    expect(params(url).getAll("taxonKey")).toEqual(["A", "B"]);
    expect(params(url).get("hasGeospatialIssue")).toBe("false");
    expect(params(url).get("mode")).toBe("GEO_CENTROID");
    // Every type ticked is no filter, so a type GBIF adds later still draws.
    expect(params(url).has("basisOfRecord")).toBe(false);
  });

  it("follows the record types ticked", () => {
    const url = gbifRecordTiles(["A"], { ...defaultCheckedTypes(), preservedSpecimen: false, fossilSpecimen: false });
    expect(params(url).getAll("basisOfRecord")).toHaveLength(7);
    expect(params(url).getAll("basisOfRecord")).not.toContain("PRESERVED_SPECIMEN");
  });

  it("follows the dates, open at either end", () => {
    const dated = (from: string | null, to: string | null) =>
      params(gbifRecordTiles(["A"], defaultCheckedTypes(), { dates: { from, to } })).get("eventDate");
    expect(dated("2020-01-01", "2021-06-30")).toBe("2020-01-01,2021-06-30");
    expect(dated("2020-01-01", null)).toBe("2020-01-01,*");
    expect(dated(null, "2021-06-30")).toBe("*,2021-06-30");
    expect(dated(null, null)).toBeNull();
  });

  it("asks for nothing with no taxon or no type ticked", () => {
    expect(gbifRecordTiles([], defaultCheckedTypes())).toBeNull();
    const none = Object.fromEntries(Object.keys(defaultCheckedTypes()).map((k) => [k, false])) as ReturnType<typeof defaultCheckedTypes>;
    expect(gbifRecordTiles(["A"], none)).toBeNull();
  });
});

describe("groupingZoom", () => {
  it("keeps one grouping until GBIF's next", () => {
    expect([0, 1, 1.5, 3.9, 4.2, 4.4, 7.3, 7.5, 12, 19].map(groupingZoom)).toEqual([0, 0, 1, 1, 1, 4, 4, 7, 10, 13]);
  });
});
