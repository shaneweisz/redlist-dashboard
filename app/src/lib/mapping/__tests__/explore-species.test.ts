import { describe, expect, it } from "vitest";
import { categoryLabel, compactCount } from "../explore-species";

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
