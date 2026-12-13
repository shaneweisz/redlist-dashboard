import { describe, it, expect } from "vitest";
import { realmStatsFromRow, realmStatsSql } from "@/lib/data/realm-stats";

describe("realm stats SQL", () => {
  it("counts every realm and all species, each with its outdated count", () => {
    const sql = realmStatsSql("assessed", "OLD");
    for (const k of ["all", "Terrestrial", "Freshwater", "Marine"]) {
      expect(sql).toContain(`AS "${k}"`);
      expect(sql).toContain(`AS "${k}_outdated"`);
    }
    expect(sql).toContain("FROM assessed");
    expect(sql).toContain("AND OLD");
  });

  it("shapes the row, missing counts as 0", () => {
    expect(realmStatsFromRow({ all: 10, all_outdated: 4, Marine: 3, Marine_outdated: 1 })).toEqual({
      all: { species: 10, outdated: 4 },
      Terrestrial: { species: 0, outdated: 0 },
      Freshwater: { species: 0, outdated: 0 },
      Marine: { species: 3, outdated: 1 },
    });
  });
});
