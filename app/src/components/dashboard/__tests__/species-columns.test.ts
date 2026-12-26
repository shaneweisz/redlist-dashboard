import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { useSpeciesColumns } from "@/components/dashboard/species-columns";

vi.mock("@/components/dashboard/DashboardContext", () => ({ useDashboard: vi.fn() }));

/** The list's columns for a state of the dashboard, on a window wider than a phone. */
function columnsFor(state: Record<string, unknown>) {
  vi.mocked(useDashboard).mockReturnValue({
    assessmentScope: null, isNewAssessments: false, listWide: false, placeState: { answer: null }, sortField: null, speciesDetails: {}, ...state,
  } as unknown as ReturnType<typeof useDashboard>);
  let out: ReturnType<typeof useSpeciesColumns> | undefined;
  const Probe = () => { out = useSpeciesColumns(); return null; };
  renderToStaticMarkup(createElement(Probe));
  return out!;
}
const keys = (state: Record<string, unknown>) => columnsFor(state).columns.map((c) => c.key);

describe("the narrow list's columns", () => {
  it("are category, date and GBIF, whichever of them it is sorted by", () => {
    for (const sortField of [null, "category", "year", "totalGbif", "relevance"]) {
      expect(keys({ sortField })).toEqual(["category", "date", "gbif"]);
    }
  });

  it.each([
    ["newGbif", "gbifNew", "New GBIF"],
    ["newOpenalex", "openalexNew", "New OpenAlex"],
    ["newBhl", "bhlNew", "New BHL"],
    ["openalexWorks", "openalex", "OpenAlex"],
    ["bhlWorks", "bhl", "BHL"],
    ["countryCount", "countries", "Countries"],
    ["assessmentCount", "assessments", "Times assessed"],
  ])("have the one it is sorted by too: %s", (sortField, key, heading) => {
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

  it("swap the worldwide GBIF total for it in a place, which has a GBIF column of its own", () => {
    const placeState = { answer: { records: new Map() } };
    expect(keys({ placeState })).toEqual(["category", "date", "gbifHere", "gbif"]);
    expect(keys({ placeState, sortField: "totalGbif" })).toEqual(["category", "date", "gbifHere", "gbif"]);
    expect(keys({ placeState, sortField: "newOpenalex" })).toEqual(["category", "date", "gbifHere", "openalexNew"]);
    // Nothing is added here, so nothing gives way.
    expect(keys({ placeState, sortField: "newGbif", assessmentScope: "Europe" })).toEqual(["category", "date", "gbifHere", "gbif"]);
    expect(keys({ placeState, sortField: "bhlWorks", isNewAssessments: true })).toEqual(["date", "gbifHere", "gbif", "openalex", "bhl"]);
  });
});

describe("the wide list's columns", () => {
  it("are the same whichever it is sorted by, the New ones in their groups", () => {
    const { columns, grouped } = columnsFor({ listWide: true, sortField: "newGbif" });
    expect(grouped).toBe(true);
    expect(columns.map((c) => c.key)).toEqual(keys({ listWide: true }));
    expect(columns.find((c) => c.key === "gbifNew")).toMatchObject({ heading: "New", group: "GBIF records" });
  });
});
