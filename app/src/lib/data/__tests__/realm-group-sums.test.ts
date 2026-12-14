import { describe, it, expect } from "vitest";
import { realmGroupSums, type RealmSummary } from "@/lib/data/realm-stats";

// Keyed by each species' exact realm combination, which don't overlap though realms do.
const file: RealmSummary = {
  assessed: {
    "Marine": { fishes: { n: 10, outdated: 4, by_category: { LC: 8, VU: 2 } } },
    "Freshwater;Marine": { fishes: { n: 3, outdated: 1, by_category: { LC: 3 } } },
    "Freshwater": { fishes: { n: 5, outdated: 0, by_category: { EN: 5 } }, molluscs: { n: 2, outdated: 2, by_category: { DD: 2 } } },
  },
  unassessed: {
    "Marine": { fishes: 100 },
    "Terrestrial;Freshwater;Marine": { fishes: 1 },
    "Terrestrial": { molluscs: 7 },
  },
};

describe("realmGroupSums", () => {
  it("sums every combination that includes the realm", () => {
    const { assessed, unassessed } = realmGroupSums(file, ["Marine"]);
    expect(assessed.get("fishes")).toEqual({ n: 13, outdated: 5, by_category: { LC: 11, VU: 2 } });
    expect(assessed.has("molluscs")).toBe(false);
    expect(unassessed.get("fishes")).toBe(101);
  });

  it("counts a species in two picked realms once", () => {
    const { assessed } = realmGroupSums(file, ["Freshwater", "Marine"]);
    expect(assessed.get("fishes")?.n).toBe(18); // 10 + 3 + 5, the Freshwater;Marine 3 once
  });

  it("leaves the file untouched", () => {
    realmGroupSums(file, ["Marine"]);
    expect(file.assessed.Marine.fishes.n).toBe(10);
  });
});
