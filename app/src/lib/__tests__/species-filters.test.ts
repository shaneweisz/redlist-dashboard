import { describe, it, expect } from "vitest";
import { nameSearchPredicate, yearRangeOf, YEAR_RANGES } from "../species-filters";

const lion = { scientific_name: "Panthera leo", common_name: "Lion" };

describe("nameSearchPredicate", () => {
  it("matches the scientific name whatever the query's casing", () => {
    // `search=Panthera leo` is what the header search bar writes to the URL.
    expect(nameSearchPredicate("Panthera leo")(lion)).toBe(true);
    expect(nameSearchPredicate("panthera leo")(lion)).toBe(true);
    expect(nameSearchPredicate("PANTHERA")(lion)).toBe(true);
  });

  it("matches the common name, case-insensitively", () => {
    expect(nameSearchPredicate("LION")(lion)).toBe(true);
    expect(nameSearchPredicate("lio")(lion)).toBe(true);
  });

  it("matches a substring, not only a prefix", () => {
    expect(nameSearchPredicate("thera")(lion)).toBe(true);
  });

  it("rejects a name that contains neither", () => {
    expect(nameSearchPredicate("tigris")(lion)).toBe(false);
  });

  it("matches everything for an empty query", () => {
    expect(nameSearchPredicate("")(lion)).toBe(true);
  });

  it("copes with a species that has no common name", () => {
    expect(nameSearchPredicate("lion")({ scientific_name: "Panthera leo", common_name: null })).toBe(false);
    expect(nameSearchPredicate("leo")({ scientific_name: "Panthera leo" })).toBe(true);
  });
});

describe("yearRangeOf", () => {
  it("puts each boundary in the bar that starts there", () => {
    expect(yearRangeOf(0)).toBe("<1 year");
    expect(yearRangeOf(0.99)).toBe("<1 year");
    expect(yearRangeOf(1)).toBe("1-5 years");
    expect(yearRangeOf(4.99)).toBe("1-5 years");
    expect(yearRangeOf(5)).toBe("5-10 years");
    expect(yearRangeOf(10)).toBe("10-20 years");
    expect(yearRangeOf(19.99)).toBe("10-20 years");
    expect(yearRangeOf(20)).toBe("20+ years");
    expect(yearRangeOf(150)).toBe("20+ years");
  });

  it("counts an assessment dated after the data as under a year old", () => {
    expect(yearRangeOf(-0.2)).toBe("<1 year");
  });

  it("has no bar for an unparseable date", () => {
    expect(yearRangeOf(NaN)).toBe(null);
  });

  it("only ever answers with one of the chart's bars", () => {
    const bars = YEAR_RANGES.map((r) => r.range);
    for (const y of [0, 0.5, 1, 3, 5, 7, 10, 15, 20, 40]) expect(bars).toContain(yearRangeOf(y));
  });
});
