import { describe, expect, it } from "vitest";
import { categoryLabel, compactCount, recordedLevel, sortSpecies } from "../explore-species";
import type { NearbySpecies } from "../nearby-species";

const sp = (scientific_name: string, category: string, records: number, common_name: string | null = null) =>
  ({ scientific_name, common_name, category, records }) as NearbySpecies;

describe("recordedLevel", () => {
  it("uses the whole scale relative to the answer's most-recorded species", () => {
    expect(recordedLevel(16000, 16000)).toBe(4);
    expect(recordedLevel(1000, 16000)).toBe(3);
    expect(recordedLevel(100, 16000)).toBe(2);
    expect(recordedLevel(3, 16000)).toBe(1);
    expect(recordedLevel(0, 0)).toBe(1);
  });
});

describe("sortSpecies", () => {
  const list = [sp("Bb", "LC", 500, "Zebra"), sp("Aa", "CR", 2), sp("Cc", "EN", 40, "Apple"), sp("Dd", "LR/nt", 9)];
  it("sorts by records, by threat then records, or by the name people know", () => {
    expect(sortSpecies(list, "recorded").map((s) => s.scientific_name)).toEqual(["Bb", "Cc", "Dd", "Aa"]);
    expect(sortSpecies(list, "threatened").map((s) => s.scientific_name)).toEqual(["Aa", "Cc", "Dd", "Bb"]);
    expect(sortSpecies(list, "name").map((s) => s.scientific_name)).toEqual(["Aa", "Cc", "Dd", "Bb"]);
  });
});

describe("labels", () => {
  it("names categories in words and counts compactly", () => {
    expect(categoryLabel("EN")).toBe("Endangered");
    expect(categoryLabel("NE")).toBe("Not Evaluated");
    expect(categoryLabel("LR/lc")).toBe("Least Concern");
    expect([compactCount(950), compactCount(1432), compactCount(16042), compactCount(717562), compactCount(2_400_000)]).toEqual([
      "950", "1.4k", "16k", "718k", "2.4M",
    ]);
  });
});

import { TOP_LEVEL_GROUPS, topLevelGroupCounts, topLevelGroupOf } from "../explore-species";

describe("topLevelGroupOf", () => {
  it("rolls the Red List groups up to the dashboard's eight", () => {
    expect(TOP_LEVEL_GROUPS.map((g) => g.name)).toEqual([
      "Mammals", "Birds", "Reptiles", "Amphibians", "Fishes", "Invertebrates", "Plants", "Fungi & Protists",
    ]);
    expect(topLevelGroupOf("flowering_plants")).toBe("plantae");
    expect(topLevelGroupOf("gymnosperms")).toBe("plantae");
    expect(topLevelGroupOf("butterflies_and_moths")).toBe("invertebrates");
    expect(topLevelGroupOf("birds")).toBe("birds");
    expect(topLevelGroupOf("something_new")).toBe("other");
  });
});

describe("topLevelGroupCounts", () => {
  it("counts by top-level group, in the dashboard's order, anything else last", () => {
    expect(topLevelGroupCounts(["flowering_plants", "something_new", "birds", "gymnosperms", "birds", "mammals"])).toEqual([
      ["mammals", 1],
      ["birds", 2],
      ["plantae", 2],
      ["other", 1],
    ]);
  });
});
