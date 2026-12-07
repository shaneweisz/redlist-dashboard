import { describe, expect, it } from "vitest";
import { tallyGrowthForms, tallyRealms, tallyValue } from "./tallies";

type S = { id: number; systems?: string[] | null; trend?: string | null; growth_forms?: string[] | null };
const all = () => true;

describe("tallyRealms", () => {
  it("always reports the three realms, counting a species in each realm it lives in", () => {
    const species: S[] = [{ id: 1, systems: ["Terrestrial", "Freshwater"] }, { id: 2, systems: ["Terrestrial"] }, { id: 3, systems: null }, { id: 4 }];
    expect(tallyRealms(species, all)).toEqual({ Terrestrial: 2, Freshwater: 1, Marine: 0 });
  });
  it("ignores a realm it does not offer, and species the other filters drop", () => {
    const species: S[] = [{ id: 1, systems: ["Marine", "Subterranean"] }, { id: 2, systems: ["Marine"] }];
    expect(tallyRealms(species, (s) => s.id !== 2)).toEqual({ Terrestrial: 0, Freshwater: 0, Marine: 1 });
  });
});

describe("tallyValue", () => {
  const species: S[] = [{ id: 1, trend: "Decreasing" }, { id: 2, trend: "Decreasing" }, { id: 3, trend: "Stable" }, { id: 4, trend: null }, { id: 5 }, { id: 6, trend: "" }];
  it("counts species per value, leaving out those with none", () => {
    expect(tallyValue(species, (s) => s.trend, all)).toEqual({ Decreasing: 2, Stable: 1 });
  });
  it("counts only what the other filters keep", () => {
    expect(tallyValue(species, (s) => s.trend, (s) => s.id > 1)).toEqual({ Decreasing: 1, Stable: 1 });
    expect(tallyValue(species, (s) => s.trend, () => false)).toEqual({});
  });
});

describe("tallyGrowthForms", () => {
  const species: S[] = [{ id: 1, growth_forms: ["Tree"] }, { id: 2, growth_forms: ["Shrub", "Tree"] }, { id: 3, growth_forms: ["Shrub"] }, { id: 4, growth_forms: ["Tree"] }, { id: 5, growth_forms: [] }, { id: 6 }];
  it("lists forms most common first, a species counting under each of its forms", () => {
    expect(tallyGrowthForms(species, all)).toEqual([["Tree", 3], ["Shrub", 2]]);
  });
  it("counts only what the other filters keep, and is empty for none", () => {
    expect(tallyGrowthForms(species, (s) => s.id >= 3)).toEqual([["Shrub", 1], ["Tree", 1]]);
    expect(tallyGrowthForms([], all)).toEqual([]);
  });
});
