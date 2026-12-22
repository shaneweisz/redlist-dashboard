import { describe, it, expect } from "vitest";
import {
  BASIS_LABELS,
  BASIS_OF_RECORD,
  GBIF_BASIS_OF_RECORD,
  classifyOccurrence,
  defaultAppliedChecks,
  defaultCheckedTypes,
  filterRowCounts,
  formatBasis,
  passesRecordFilters,
  type FilterableRecord,
  type RecordFilters,
} from "../record-filter";

const filters = (over: Partial<RecordFilters> = {}): RecordFilters => ({
  checkedTypes: defaultCheckedTypes(),
  maxUncertainty: null,
  appliedChecks: defaultAppliedChecks(),
  hideGbifFlagged: false,
  nativeRangeOnly: false,
  nativeCountries: undefined,
  dateFrom: null,
  dateTo: null,
  ...over,
});

const record = (over: FilterableRecord["properties"] = {}): FilterableRecord => ({
  properties: { basisOfRecord: "HUMAN_OBSERVATION", coordinateStatus: "mapped", ...over },
});

describe("the basis-of-record table", () => {
  it("round-trips every GBIF constant through its checkbox key", () => {
    for (const { key, gbif, label } of BASIS_OF_RECORD) {
      expect(classifyOccurrence({ properties: { basisOfRecord: gbif } })).toBe(key);
      expect(GBIF_BASIS_OF_RECORD[key]).toBe(gbif);
      expect(BASIS_LABELS[gbif]).toBe(label);
    }
  });

  it("gives every key a default, so no record type opens unticked", () => {
    expect(Object.keys(defaultCheckedTypes()).sort()).toEqual(BASIS_OF_RECORD.map((b) => b.key).sort());
  });

  it("files an unknown or absent basis under observation, and words it as itself", () => {
    expect(classifyOccurrence({ properties: { basisOfRecord: "SOMETHING_NEW" } })).toBe("observation");
    expect(classifyOccurrence({ properties: {} })).toBe("observation");
    expect(formatBasis("SOMETHING_NEW")).toBe("something new");
    expect(formatBasis(undefined)).toBe("");
  });
});

describe("passesRecordFilters", () => {
  it("lets everything through with the defaults", () => {
    expect(passesRecordFilters(record({ qualityFlags: ["OCEAN"], coordinateStatus: "issue" }), filters())).toBe(true);
  });

  it("applies each filter", () => {
    const f = filters;
    expect(passesRecordFilters(record(), f({ checkedTypes: { ...defaultCheckedTypes(), humanObservation: false } }))).toBe(false);
    expect(passesRecordFilters(record({ coordinateUncertaintyInMeters: 500 }), f({ maxUncertainty: 100 }))).toBe(false);
    // No stated uncertainty fails a limit: it hasn't been shown to be within it.
    expect(passesRecordFilters(record(), f({ maxUncertainty: 100 }))).toBe(false);
    expect(passesRecordFilters(record({ qualityFlags: ["OCEAN"] }), f({ appliedChecks: { ...defaultAppliedChecks(), OCEAN: true } }))).toBe(false);
    expect(passesRecordFilters(record({ coordinateStatus: "issue" }), f({ hideGbifFlagged: true }))).toBe(false);
    expect(passesRecordFilters(record({ countryCode: "FR" }), f({ nativeRangeOnly: true, nativeCountries: ["DE"] }))).toBe(false);
    expect(passesRecordFilters(record({ eventDate: "2010-05-01" }), f({ dateFrom: "2015-01-01" }))).toBe(false);
    expect(passesRecordFilters(record({ year: 2020 }), f({ dateFrom: "2015-01-01", dateTo: "2020-01-01" }))).toBe(true);
    // Undated records can't be placed in a window.
    expect(passesRecordFilters(record(), f({ dateTo: "2020-01-01" }))).toBe(false);
  });

  it("leaves out the filters it is told to ignore, and only those", () => {
    const f = filters({ hideGbifFlagged: true, dateFrom: "2015-01-01" });
    const flaggedAndOld = record({ coordinateStatus: "issue", eventDate: "2010-05-01" });
    expect(passesRecordFilters(flaggedAndOld, f, { ignore: ["gbifFlagged"] })).toBe(false);
    expect(passesRecordFilters(flaggedAndOld, f, { ignore: ["gbifFlagged", "dateRange"] })).toBe(true);
  });

  it("ignores one cleaning check while the others still apply", () => {
    const f = filters({ appliedChecks: { ...defaultAppliedChecks(), OCEAN: true, URBAN_AREA: true } });
    expect(passesRecordFilters(record({ qualityFlags: ["OCEAN"] }), f, { ignoreCheck: "OCEAN" })).toBe(true);
    expect(passesRecordFilters(record({ qualityFlags: ["OCEAN", "URBAN_AREA"] }), f, { ignoreCheck: "OCEAN" })).toBe(false);
  });
});

describe("filterRowCounts", () => {
  // Three records GBIF flags, in three situations; one clean one.
  const records = [
    record({ coordinateStatus: "issue", qualityFlags: ["OCEAN"], countryCode: "FR", eventDate: "2020-06-01" }),
    record({ coordinateStatus: "issue", countryCode: "FR", eventDate: "2001-06-01", basisOfRecord: "PRESERVED_SPECIMEN" }),
    record({ coordinateStatus: "issue", countryCode: "DE", eventDate: "2020-06-01" }),
    record({ coordinateStatus: "mapped", qualityFlags: ["OCEAN"], countryCode: "FR", eventDate: "2020-06-01" }),
  ];

  it("with GBIF-flagged records hidden, the other rows stop counting them", () => {
    // The counts that used to ignore this check: each claimed the three
    // flagged records were on the map when the map had taken them off.
    const counts = filterRowCounts(records, filters({ hideGbifFlagged: true, nativeCountries: ["DE"] }));
    expect(counts.basis.humanObservation).toEqual({ loaded: 1, shown: 1 });
    expect(counts.flagLoaded.OCEAN).toBe(2);
    expect(counts.flagShown.OCEAN).toBe(1);
    // Outside the native range, among what the other filters leave: only the clean French record.
    expect(counts.nativeRangeHidden).toBe(1);
  });

  it("counts a record type's mapped records only, like the GBIF total beside it", () => {
    const specimen = (coordinateStatus: "mapped" | "issue" | "missing") => record({ coordinateStatus, basisOfRecord: "PRESERVED_SPECIMEN" });
    const counts = filterRowCounts([specimen("missing"), specimen("missing"), specimen("issue"), specimen("mapped")], filters());
    expect(counts.basis.preservedSpecimen).toEqual({ loaded: 1, shown: 1 });
  });

  it("the GBIF-flagged row honours the date window whether or not it is ticked", () => {
    // Ticked, it used to count flagged records the date filter had already
    // removed; unticked it didn't. Both now say two.
    for (const hideGbifFlagged of [false, true]) {
      const counts = filterRowCounts(records, filters({ hideGbifFlagged, dateFrom: "2015-01-01" }));
      expect(counts.gbifFlagged).toEqual({ loaded: 3, shown: 2 });
    }
  });

  it("a check's own count ignores that check and no other", () => {
    const applied = { ...defaultAppliedChecks(), OCEAN: true, URBAN_AREA: true };
    const counts = filterRowCounts(
      [record({ qualityFlags: ["OCEAN"] }), record({ qualityFlags: ["OCEAN", "URBAN_AREA"] })],
      filters({ appliedChecks: applied })
    );
    expect(counts.flagLoaded.OCEAN).toBe(2);
    // The second is held back by the urban check whatever the ocean one does.
    expect(counts.flagShown.OCEAN).toBe(1);
    expect(counts.flagShown.URBAN_AREA).toBeUndefined();
  });

  it("counts nothing as hidden by the native range when there is no range", () => {
    expect(filterRowCounts(records, filters()).nativeRangeHidden).toBe(0);
  });
});
