import { describe, it, expect } from "vitest";
import { pageForGroups } from "../taxa-breakdown";

const set = (...x: string[]) => new Set(x);

describe("pageForGroups", () => {
  it("is the one group's page, else the landing page's taxon holding them all", () => {
    expect(pageForGroups(set("reptiles"))).toBe("reptiles");
    expect(pageForGroups(set("flowering_plants", "ferns_and_allies"))).toBe("plantae");
    expect(pageForGroups(set("molluscs", "beetles"))).toBe("invertebrates");
    expect(pageForGroups(set("mushrooms", "brown_algae"))).toBe("fungi");
  });

  it("is All species (null) across taxa, or with nothing", () => {
    expect(pageForGroups(set("reptiles", "fishes"))).toBeNull();
    expect(pageForGroups(set())).toBeNull();
  });
});
