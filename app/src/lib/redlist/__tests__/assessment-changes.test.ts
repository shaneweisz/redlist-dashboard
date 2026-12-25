import { describe, expect, it } from "vitest";
import { assessmentChanges, sameAssessmentDate } from "@/lib/redlist/assessment-changes";
import { formatValue, populationChange } from "@/lib/redlist/assessment-fields";

const country = (code: string, name: string, presence = "Extant") => ({ code, name, presence, origin: "Native", seasonality: null });

describe("assessmentChanges", () => {
  it("separates a value that differs from one only one assessment records", () => {
    const changes = assessmentChanges(
      { population_trend: { code: "2", description: "Stable" }, supplementary_info: { population_size: "156", number_of_locations: "3" } },
      { population_trend: { code: "1", description: "Decreasing" }, supplementary_info: { population_size: "648", generational_length: "6" } },
    );
    expect(changes.values).toEqual([
      { label: "Population trend", older: "Stable", newer: "Decreasing" },
      { label: "Mature individuals", older: "156", newer: "648" },
    ]);
    expect(changes.newlyRecorded).toEqual([{ label: "Generation length", value: "6 years" }]);
    expect(changes.noLongerRecorded).toEqual([{ label: "Number of locations", value: "3" }]);
  });

  it("doesn't call the same bases in another order a change", () => {
    const basis = (v: string) => ({ supplementary_info: { past_population_reduction_basis: v } });
    expect(assessmentChanges(basis("b) an index; a) observation"), basis("a) observation; b) an index")).values).toEqual([]);
  });

  it("reports a country that went from extant to extinct, as well as those added and dropped", () => {
    const [list] = assessmentChanges(
      { locations: [country("SZ", "Eswatini"), country("KE", "Kenya"), country("ML", "Mali")] },
      { locations: [country("SZ", "Eswatini", "Extinct Post-1500"), country("KE", "Kenya"), country("TD", "Chad")] },
    ).lists;
    expect(list).toEqual({
      label: "Countries and areas",
      added: ["Chad"],
      removed: ["Mali"],
      changed: [{ name: "Eswatini", older: "Extant", newer: "Extinct Post-1500" }],
    });
  });

  it("counts a list only one assessment has, rather than calling it all added", () => {
    const [list] = assessmentChanges({ locations: [] }, { locations: [country("KE", "Kenya"), country("ML", "Mali")] }).lists;
    expect(list).toMatchObject({ only: { side: "newer", count: 2 }, added: [] });
  });

  it("finds nothing between an assessment and itself", () => {
    const a = { supplementary_info: { population_size: "10" }, locations: [country("KE", "Kenya"), country("KE", "Kenya", "Possibly Extinct")] };
    expect(assessmentChanges(a, a)).toEqual({ values: [], newlyRecorded: [], noLongerRecorded: [], lists: [] });
  });
});

it("sameAssessmentDate compares days, and is false without both", () => {
  expect(sameAssessmentDate("2023-02-01T00:00:00.000+00:00", "2023-02-01")).toBe(true);
  expect(sameAssessmentDate("2023-02-01", "2023-02-02")).toBe(false);
  expect(sameAssessmentDate(null, null)).toBe(false);
});

it("formats values: areas to the whole km², small ones and ranges as given", () => {
  expect(formatValue("28768746.18", "km²")).toBe("28,768,746 km²");
  expect(formatValue("0.25", "km²")).toBe("0.25 km²");
  expect(formatValue("4000-6000")).toBe("4000-6000");
  expect(formatValue("6.98", "years")).toBe("6.98 years");
  expect(formatValue("")).toBeNull();
});

it("gives a population change its direction", () => {
  expect(populationChange({ past_percent_change: "771", past_reduction_or_increase: "Increase" }, "past")).toBe("Increase of 771%");
  expect(populationChange({}, "past")).toBeNull();
});
