import { describe, expect, it } from "vitest";
import { dateExtent, dateToColor, dateToNumeric, styleOccurrences, type OccurrenceStyling } from "../occurrence-style";
import type { OccurrenceFeature } from "../occurrence-types";

const record = (gbifID: number, properties: Partial<OccurrenceFeature["properties"]> = {}, positioned = true): OccurrenceFeature => ({
  type: "Feature",
  properties: { gbifID, ...properties },
  geometry: positioned ? { type: "Point", coordinates: [10, 20] } : null,
});

const styling = (over: Partial<OccurrenceStyling> = {}): OccurrenceStyling => ({
  colorByDate: true,
  assessmentDate: "2015-06-01",
  assessmentYear: 2015,
  exclusions: {},
  showTaxonGroups: false,
  hiddenTaxonGroups: new Set(),
  shapeByGroup: new Map(),
  ...over,
});

const styled = (occurrences: OccurrenceFeature[], over: Partial<OccurrenceStyling> = {}) =>
  styleOccurrences(occurrences, styling(over)).features.map((f) => f.properties!);

describe("styleOccurrences", () => {
  it("drops records with no position and keeps each record's own fields", () => {
    const out = styled([record(1, { species: "A b" }), record(2, {}, false)]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ gbifID: 1, species: "A b", _radius: 5, _strokeWidth: 2, _hoverRadius: 6, _hoverStrokeWidth: 3, _fillOpacity: 1, _strokeOpacity: 1, _shape: "circle" });
  });

  it("colours by date, grey where there is none", () => {
    const [dated, undated] = styled([record(1, { eventDate: "2020-03-04" }), record(2)]);
    const colors = dateToColor(dateToNumeric("2020-03-04", null)!);
    expect([dated._fillColor, dated._strokeColor]).toEqual([colors.fill, colors.stroke]);
    expect([undated._fillColor, undated._strokeColor]).toEqual(["#9ca3af", "#6b7280"]);
  });

  it("colours by before and after the assessment when not by date", () => {
    const [before, after] = styled([record(1, { eventDate: "2010-01-01" }), record(2, { eventDate: "2020-01-01" })], { colorByDate: false });
    expect([before._fillColor, before._strokeColor]).toEqual(["#9ca3af", "#6b7280"]);
    expect([after._fillColor, after._strokeColor]).toEqual(["#4ade80", "#16a34a"]);
  });

  it("draws a flagged record amber whatever the colour mode", () => {
    for (const colorByDate of [true, false]) {
      const [flagged] = styled([record(1, { eventDate: "2020-01-01", coordinateStatus: "issue" })], { colorByDate });
      expect([flagged._fillColor, flagged._strokeColor]).toEqual(["#fbbf24", "#b45309"]);
    }
  });

  it("draws a struck-out record as a hollow grey ring that does not grow, ahead of a flag", () => {
    const [struck] = styled([record(1, { eventDate: "2020-01-01", coordinateStatus: "issue" })], { exclusions: { 1: {} } });
    expect(struck).toMatchObject({ _fillColor: "#d1d5db", _strokeColor: "#6b7280", _radius: 4.5, _hoverRadius: 4.5, _strokeWidth: 1.75, _hoverStrokeWidth: 1.75, _fillOpacity: 0, _strokeOpacity: 0.85 });
  });

  it("gives each CoL name its shape, hides the unticked names, and keeps struck-out records circles", () => {
    const a = { colUsageKey: "A", colSpeciesKey: "A", colStatus: "accepted" };
    const b = { colUsageKey: "B", colSpeciesKey: "A", colStatus: "synonym" };
    const groups = { showTaxonGroups: true, shapeByGroup: new Map([["species:A", "circle"], ["name:B", "square"]]) as OccurrenceStyling["shapeByGroup"] };
    expect(styled([record(1, a), record(2, b), record(3, b)], { ...groups, exclusions: { 3: {} } }).map((p) => p._shape)).toEqual(["circle", "square", "circle"]);
    expect(styled([record(1, a), record(2, b)], { ...groups, hiddenTaxonGroups: new Set(["name:B"]) }).map((p) => p.gbifID)).toEqual([1]);
    // With one name there are no shapes, and nothing is hidden by a stale tick.
    expect(styled([record(2, b)], { hiddenTaxonGroups: new Set(["name:B"]) }).map((p) => p._shape)).toEqual(["circle"]);
  });
});

describe("dateExtent", () => {
  it("is zeros and empty labels with no dated record", () => {
    expect(dateExtent([record(1)])).toEqual({ minDateNum: 0, maxDateNum: 0, minDateLabel: "", maxDateLabel: "" });
  });

  it("labels by year over a long span, by month over a short one", () => {
    const long = dateExtent([record(1, { eventDate: "1990-05-01" }), record(2, { year: 2020 })]);
    expect([long.minDateLabel, long.maxDateLabel]).toEqual(["1990", "2020"]);
    expect(long.minDateNum).toBe(dateToNumeric("1990-05-01", null));
    const short = dateExtent([record(1, { eventDate: "2020-03-15" }), record(2, { eventDate: "2021-07-15" })]);
    expect([short.minDateLabel, short.maxDateLabel]).toEqual(["Mar 2020", "Jul 2021"]);
  });
});
