import { describe, it, expect } from "vitest";
import { colSourceLabel, colSourceUrl, nameColSourceShares, type ColSourcesFile } from "@/lib/col-sources";

const file: ColSourcesFile = {
  checklist: "COL26.10",
  sources: {
    "1130": { title: "World Register of Marine Species", alias: "WoRMS Mollusca", version: "2026-10-01", doi: "10.48580/d3cz", url: "https://www.marinespecies.org" },
    "1030": { title: "TicksBase", alias: "TicksBase", version: "Jun 2005", doi: null, url: "https://ticks.example" },
  },
};

describe("col-sources", () => {
  it("adds the alias only where it says more than the title", () => {
    expect(colSourceLabel(file.sources["1130"])).toBe("World Register of Marine Species (WoRMS Mollusca)");
    expect(colSourceLabel(file.sources["1030"])).toBe("TicksBase");
    expect(colSourceLabel({ title: "The Reptile Database", alias: null })).toBe("The Reptile Database");
  });

  it("links the DOI, else the source's own site", () => {
    expect(colSourceUrl(file.sources["1130"])).toBe("https://doi.org/10.48580/d3cz");
    expect(colSourceUrl({ doi: "https://doi.org/10.1/x", url: null })).toBe("https://doi.org/10.1/x");
    expect(colSourceUrl(file.sources["1030"])).toBe("https://ticks.example");
  });

  it("names counts largest first, drops empty ones, and keeps an unknown key as its name", () => {
    const shares = nameColSourceShares([{ key: "1030", n: 2 }, { key: "1130", n: 90 }, { key: "7", n: 5 }, { key: "8", n: 0 }], file);
    expect(shares.map((s) => [s.key, s.n])).toEqual([["1130", 90], ["7", 5], ["1030", 2]]);
    expect(shares[0]).toMatchObject({ label: "World Register of Marine Species (WoRMS Mollusca)", version: "2026-10-01", url: "https://doi.org/10.48580/d3cz" });
    expect(shares[1]).toMatchObject({ label: "CoL source 7", version: null, url: null });
  });
});
