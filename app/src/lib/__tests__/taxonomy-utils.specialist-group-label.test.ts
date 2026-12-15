import { describe, it, expect } from "vitest";
import { SECTION_NOUN, SPECIALIST_GROUP_IDS, SPECIALIST_GROUP_SECTIONS, specialistGroupLabel } from "../taxonomy-utils";
import { parseParams } from "../filter-params";

describe("specialistGroupLabel", () => {
  it("names a group by its own name", () => {
    expect(specialistGroupLabel("ssc-cat")).toBe("Cat Specialist Group");
  });

  it("tells each section's catch-all apart by its species", () => {
    expect(specialistGroupLabel("ssc-other-mammals")).toBe("No / Other SSC Group (mammals)");
    expect(specialistGroupLabel("ssc-other-plants")).toBe("No / Other SSC Group (plants)");
  });

  it("gives back an id that isn't a group", () => {
    expect(specialistGroupLabel("ssc-groups")).toBe("ssc-groups");
    expect(specialistGroupLabel("mammals")).toBe("mammals");
    expect(specialistGroupLabel("ssc-nope")).toBe("ssc-nope");
  });

  // A new section needs its noun, or its catch-all reads like every other one.
  it("has a noun for every section", () => {
    expect(Object.keys(SECTION_NOUN).sort()).toEqual([...SPECIALIST_GROUP_SECTIONS].sort());
  });
});

describe("specialistGroups= in the URL", () => {
  it("takes every group's id, catch-alls included, and no section's", () => {
    expect(SPECIALIST_GROUP_IDS).toContain("ssc-cat");
    expect(SPECIALIST_GROUP_IDS).toContain("ssc-other-plants");
    expect(SPECIALIST_GROUP_IDS).not.toContain("ssc-groups");
  });

  it("drops an id that isn't a group, and keeps the ones that are", () => {
    expect([...parseParams("?specialistGroups=ssc-cats,ssc-cat,mammals").specialistGroups]).toEqual(["ssc-cat"]);
  });
});
