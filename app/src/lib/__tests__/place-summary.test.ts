import { describe, expect, it } from "vitest";
import { leftOutRecords, placeBreakdown, placeCounts, placeCountsOf, type PlaceSummary } from "../place-summary";

const summary: PlaceSummary = { groups: { mammals: [143, 13, 4], birds: [641, 29, 0], beetles: [12, 0, 900] }, listed: 1_700 };

describe("placeCounts", () => {
  it("adds every group, or the ones named", () => {
    expect(placeCounts(summary)).toEqual({ assessed: 796, threatened: 42, awaiting: 904 });
    expect(placeCounts(summary, ["mammals", "beetles"])).toEqual({ assessed: 155, threatened: 13, awaiting: 904 });
    expect(placeCounts(summary, ["corals"])).toEqual({ assessed: 0, threatened: 0, awaiting: 0 });
  });
});

describe("placeBreakdown", () => {
  it("names what the lists do not hold only when there is some", () => {
    expect(placeBreakdown(summary, 1_750)).toBe("796 assessed (42 threatened), 904 awaiting a first assessment, 50 not in the lists");
    expect(placeBreakdown(summary, 1_700)).toBe("796 assessed (42 threatened), 904 awaiting a first assessment");
  });
});

describe("placeCountsOf", () => {
  const withLoose: PlaceSummary = { groups: { ...summary.groups, null: [0, 0, 7] }, listed: 1_707 };
  it("counts a taxon that is whole groups", () => {
    expect(placeCountsOf(withLoose, "mammals")).toEqual({ assessed: 143, threatened: 13, awaiting: 4 });
  });
  it("counts everything for All species, the species under no group included", () => {
    expect(placeCountsOf(withLoose, "all")?.awaiting).toBe(911);
  });
  it("has none for a taxon cut within a group, or unknown", () => {
    expect(placeCountsOf(withLoose, "mammals-carnivora")).toBeNull();
    expect(placeCountsOf(withLoose, "no-such-taxon")).toBeNull();
  });
});

describe("leftOutRecords", () => {
  it("says a single record where the 10,000th has one", () => {
    expect(leftOutRecords(1)).toBe("a single GBIF record");
    expect(leftOutRecords(21)).toBe("21 or fewer GBIF records");
  });
});
