import { describe, it, expect } from "vitest";
import { pageForGroups, pageParts, taxaBreakdown } from "../taxa-breakdown";

const set = (...x: string[]) => new Set(x);
const rows = (counts: Record<string, number>) =>
  Object.entries(counts).flatMap(([g, n]) => Array.from({ length: n }, () => ({ taxon_group: g })));

describe("taxaBreakdown", () => {
  it("counts All species by the landing page's taxa, largest first", () => {
    const parts = taxaBreakdown(set("all"), set(), rows({ reptiles: 3, fishes: 2, flowering_plants: 1, gymnosperms: 1, amphibians: 1 }));
    expect(parts?.map((p) => [p.id, p.count])).toEqual([["reptiles", 3], ["fishes", 2], ["plantae", 2], ["amphibians", 1]]);
    expect(parts?.[2].name).toBe("Plants");
  });

  it("puts brown algae with Fungi & Protists, as the landing page does", () => {
    expect(taxaBreakdown(set("all"), set(), rows({ brown_algae: 1 }))?.map((p) => p.id)).toEqual(["fungi"]);
  });

  it("counts a wrapper's own groups, in shades of its colour", () => {
    const parts = taxaBreakdown(set("invertebrates"), set(), rows({ beetles: 1, dragonflies_and_damselflies: 2, molluscs: 4 }));
    expect(parts?.map((p) => [p.id, p.count])).toEqual([["inv-molluscs", 4], ["inv-insects", 3]]);
    const colors = parts?.map((p) => p.color) ?? [];
    expect(new Set(colors).size).toBe(2);
    expect(colors[0]).toContain("black");
    expect(colors[1]).toContain("white");
  });

  it("has nothing to say on a one-group page or a sub-group", () => {
    expect(pageParts(set("birds"), set())).toBeNull();
    expect(pageParts(set("invertebrates"), set("inv-molluscs"))).toBeNull();
    expect(pageParts(set("mammals"), set())).toBeNull();
  });

  it("has no parts when nothing matches (the header then says nothing)", () => {
    expect(taxaBreakdown(set("invertebrates"), set(), [])).toEqual([]);
  });

  it("leaves out empty taxa and rows without a group", () => {
    expect(taxaBreakdown(set("all"), set(), [{ taxon_group: null }, { taxon_group: "birds" }])?.map((p) => p.id)).toEqual(["birds"]);
  });
});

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
