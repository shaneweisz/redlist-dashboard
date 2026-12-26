import { describe, expect, it } from "vitest";
import type { Feature } from "geojson";
import { buildAssessmentMarkers, rangeCoverage, sliderDateBounds, splitAtDate } from "../assessment-split";
import type { OccurrenceFeature } from "../occurrence-types";

const record = (gbifID: number, properties: Partial<OccurrenceFeature["properties"]> = {}, at: [number, number] | null = [0.5, 0.5]): OccurrenceFeature => ({
  type: "Feature",
  properties: { gbifID, ...properties },
  geometry: at ? { type: "Point", coordinates: at } : null,
});

describe("buildAssessmentMarkers", () => {
  it("marks the current assessment and the past ones, oldest first, once per date", () => {
    expect(
      buildAssessmentMarkers({
        assessmentDate: "2020-05-06T00:00:00Z",
        assessmentYear: 2020,
        category: "LR/cd",
        criteria: "A2bd",
        previousAssessments: [
          { year: "2020", date: "2020-05-06", category: "VU" },
          { year: "2008", date: null, category: "LR/lc", criteria: "" },
        ],
      })
    ).toEqual([
      { date: "2008-01-01", category: "LC", criteria: null, isCurrent: false },
      { date: "2020-05-06", category: "NT", criteria: "A2bd", isCurrent: true },
    ]);
  });

  it("falls back to the year, and is empty with neither", () => {
    expect(buildAssessmentMarkers({ assessmentYear: 2011 })).toEqual([{ date: "2011-01-01", category: null, criteria: null, isCurrent: true }]);
    expect(buildAssessmentMarkers({})).toEqual([]);
  });
});

describe("sliderDateBounds", () => {
  it("spans the full dates, ignoring year-only ones", () => {
    const occurrences = [record(1, { eventDate: "2001-02-03T10:00:00" }), record(2, { eventDate: "1999" }), record(3, { eventDate: "2010-12-31" }), record(4)];
    expect(sliderDateBounds(occurrences, "2015-01-01")).toEqual({ sliderMinDate: "2001-02-03", sliderMaxDate: "2010-12-31" });
  });

  it("is the fallback with nothing dated", () => {
    expect(sliderDateBounds([record(1)], "2015-01-01")).toEqual({ sliderMinDate: "2015-01-01", sliderMaxDate: "2015-01-01" });
  });
});

describe("splitAtDate", () => {
  const occurrences = [record(1, { eventDate: "2014-12-31" }), record(2, { eventDate: "2015-06-01" }), record(3, { eventDate: "2015-06-02" }), record(4, { year: 2016 }), record(5)];
  const ids = (list: OccurrenceFeature[]) => list.map((o) => o.properties.gbifID);

  it("puts the date itself and undated records before, and compares a bare year as text", () => {
    const { preAssessmentOccs, postAssessmentOccs } = splitAtDate(occurrences, "2015-06-01");
    expect(ids(preAssessmentOccs)).toEqual([1, 2, 5]);
    expect(ids(postAssessmentOccs)).toEqual([3, 4]);
  });

  it("puts a year-only record of the split's own year before it", () => {
    const { preAssessmentOccs, postAssessmentOccs } = splitAtDate([record(1, { year: 2015 }), record(2, { eventDate: "2015" })], "2015-06-01");
    expect([ids(preAssessmentOccs), ids(postAssessmentOccs)]).toEqual([[1, 2], []]);
  });

  it("is two empty lists with no date to split at", () => {
    expect(splitAtDate(occurrences, "")).toEqual({ preAssessmentOccs: [], postAssessmentOccs: [] });
    expect(splitAtDate(occurrences, null)).toEqual({ preAssessmentOccs: [], postAssessmentOccs: [] });
  });
});

describe("rangeCoverage", () => {
  const square: Feature = { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]] } };
  const inside = record(1);
  const outside = record(2, {}, [5, 5]);
  const unplaced = record(3, {}, null);

  it("counts a record inside any part of a multipolygon", () => {
    const two: Feature = {
      type: "Feature",
      properties: {},
      geometry: { type: "MultiPolygon", coordinates: [[[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]], [[[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]]] },
    };
    expect(rangeCoverage([two], [inside, outside, record(4, {}, [9, 9])], "", [], [])?.total).toEqual({ inRange: 2, outRange: 1, total: 3 });
  });

  it("is null without polygons", () => {
    expect(rangeCoverage(null, [inside], "", [], [])).toBeNull();
    expect(rangeCoverage([], [inside], "", [], [])).toBeNull();
  });

  it("counts positioned records in and out, with before and after only when there is a split date", () => {
    expect(rangeCoverage([square], [inside, outside, unplaced], "", [], [])).toEqual({ total: { inRange: 1, outRange: 1, total: 2 }, before: null, after: null });
    expect(rangeCoverage([square], [inside, outside], "2015-01-01", [inside], [outside])).toEqual({
      total: { inRange: 1, outRange: 1, total: 2 },
      before: { inRange: 1, outRange: 0, total: 1 },
      after: { inRange: 0, outRange: 1, total: 1 },
    });
  });
});
