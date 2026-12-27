import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { useSpeciesColumns } from "@/components/dashboard/species-columns";

vi.mock("@/components/dashboard/DashboardContext", () => ({ useDashboard: vi.fn() }));

/** The list's columns for a state of the dashboard, on a window wider than a phone. */
function columnsFor(state: Record<string, unknown>) {
  vi.mocked(useDashboard).mockReturnValue({
    assessmentScope: null, isNewAssessments: false, listWide: false, placeState: { filter: null, answer: null }, selectedSpeciesKey: null, sortField: null, sortField2: null, speciesDetails: {}, ...state,
  } as unknown as ReturnType<typeof useDashboard>);
  let out: ReturnType<typeof useSpeciesColumns> | undefined;
  const Probe = () => { out = useSpeciesColumns(); return null; };
  renderToStaticMarkup(createElement(Probe));
  return out!;
}
const keys = (state: Record<string, unknown>) => columnsFor(state).columns.map((c) => c.key);

describe("the narrow list's columns", () => {
  it("are category, date, and GBIF records in all and New, whichever of them it is sorted by", () => {
    for (const sortField of [null, "category", "year", "totalGbif", "newGbif", "relevance"]) {
      const { columns, grouped } = columnsFor({ sortField });
      expect(columns.map((c) => [c.key, c.heading, c.group])).toEqual([
        ["category", "Cat.", undefined], ["date", "Date", undefined],
        ["gbif", "Total", "GBIF records"], ["gbifNew", "New", "GBIF records"],
      ]);
      expect(grouped).toBe(true);
    }
  });

  it("keep New GBIF beside an open species, and leave it out beside a place's records unless sorted by it", () => {
    const place = { placeState: { filter: {}, answer: { records: new Map() } } };
    expect(keys({ selectedSpeciesKey: 1 })).toEqual(["category", "date", "gbif", "gbifNew"]);
    expect(columnsFor({ ...place, selectedSpeciesKey: 1 })).toMatchObject({ grouped: false, columns: [{ key: "category" }, { key: "date" }, { key: "gbifHere" }, { key: "gbif", heading: "GBIF all" }] });
    expect(keys(place)).toEqual(["category", "date", "gbifHere", "gbif"]);
    // Nor while the place's records are on their way.
    expect(keys({ placeState: { filter: {}, answer: null } })).toEqual(["category", "date", "gbif"]);
    expect(keys({ selectedSpeciesKey: 1, sortField: "newGbif" })).toEqual(["category", "date", "gbif", "gbifNew"]);
    expect(keys({ selectedSpeciesKey: 1, sortField2: "newGbif" })).toEqual(["category", "date", "gbif", "gbifNew"]);
    const sorted = columnsFor({ ...place, sortField: "newGbif" });
    expect(sorted.columns.slice(2).map((c) => [c.heading, c.group])).toEqual([["Here", "GBIF records"], ["Total", "GBIF records"], ["New", "GBIF records"]]);
  });

  it.each([
    ["newOpenalex", "openalexNew", "New OpenAlex"],
    ["newBhl", "bhlNew", "New BHL"],
    ["openalexWorks", "openalex", "OpenAlex"],
    ["bhlWorks", "bhl", "BHL"],
    ["countryCount", "countries", "Countries"],
    ["assessmentCount", "assessments", "Times assessed"],
  ])("have the one it is sorted by too, in New GBIF's place: %s", (sortField, key, heading) => {
    const { columns, grouped } = columnsFor({ sortField });
    expect(columns).toHaveLength(4);
    expect(grouped).toBe(false);
    const added = columns.find((c) => c.key === key);
    // Under no group, whose heading row this list does not have.
    expect(added).toMatchObject({ heading, sort: sortField });
    expect(added?.group).toBeUndefined();
  });

  it("have no New column where there is none to show", () => {
    for (const sortField of ["newGbif", "newOpenalex", "newBhl"]) {
      expect(keys({ sortField, assessmentScope: "Europe" })).toEqual(["category", "date", "gbif"]);
      expect(keys({ sortField, isNewAssessments: true })).toEqual(["date", "gbif", "openalex", "bhl"]);
    }
  });

  it("add a total under a region scope, and countries to the Not Evaluated list", () => {
    expect(keys({ sortField: "bhlWorks", assessmentScope: "Europe" })).toEqual(["category", "date", "gbif", "bhl"]);
    expect(keys({ sortField: "countryCount", isNewAssessments: true })).toEqual(["date", "countries", "gbif", "openalex", "bhl"]);
    expect(keys({ sortField: "assessmentCount", isNewAssessments: true })).toEqual(["date", "gbif", "openalex", "bhl"]);
  });
});

it("the heading is as tall with New GBIF as without it, so opening a species doesn't page the list anew", () => {
  expect(columnsFor({}).tallHead).toBe(true);
  expect(columnsFor({ selectedSpeciesKey: 1 }).tallHead).toBe(true);
  expect(columnsFor({ selectedSpeciesKey: 1, placeState: { filter: {}, answer: null } })).toMatchObject({ grouped: false, tallHead: true });
  expect(columnsFor({ isNewAssessments: true }).tallHead).toBe(false);
});

describe("the wide list's columns", () => {
  const WIDE = ["category", "date", "gbif", "gbifNew", "openalex", "openalexNew", "bhl"];
  const WIDE_PLACE = ["category", "date", "gbifHere", "gbif", "openalex", "openalexNew", "bhl"];
  it("are GBIF and OpenAlex in groups and BHL's total, the same whichever of them it is sorted by", () => {
    for (const sortField of [null, "newGbif", "openalexWorks", "bhlWorks"]) {
      const { columns, grouped } = columnsFor({ listWide: true, sortField });
      expect(grouped).toBe(true);
      expect(columns.map((c) => c.key)).toEqual(WIDE);
      expect(columns.find((c) => c.key === "gbifNew")).toMatchObject({ heading: "New", group: "GBIF records" });
      expect(columns.at(-1)).toMatchObject({ heading: "Total", group: "BHL" });
    }
  });

  it("give New GBIF's room to a place's records or a column only there to be sorted by", () => {
    const place = { listWide: true, placeState: { filter: {}, answer: { records: new Map() } } };
    expect(keys(place)).toEqual(WIDE_PLACE);
    expect(keys({ listWide: true, sortField: "countryCount" })).toEqual(["category", "date", "countries", "gbif", "openalex", "openalexNew", "bhl"]);
    expect(keys({ ...place, sortField: "newGbif" })).toContain("gbifNew");
    expect(keys({ listWide: true, sortField: "newBhl" })).toEqual(["category", "date", "gbif", "openalex", "openalexNew", "bhl", "bhlNew"]);
  });

  it("are the totals alone under a region scope, and the same as the narrow list's when Not Evaluated", () => {
    expect(columnsFor({ listWide: true, assessmentScope: "Europe" })).toMatchObject({ grouped: false });
    expect(keys({ listWide: true, assessmentScope: "Europe" })).toEqual(["category", "date", "gbif", "openalex", "bhl"]);
    expect(keys({ listWide: true, isNewAssessments: true })).toEqual(keys({ isNewAssessments: true }));
  });
});
