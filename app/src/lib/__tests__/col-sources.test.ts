import { describe, it, expect } from "vitest";
import { checklistOf, colSourceLabel, colSourceUrl, NO_CHECKLIST, type ColSourcesFile } from "@/lib/col-sources";
import { checklistLabel } from "@/hooks/useColSourceNames";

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

  it("gives a species linked to no CoL species the checklist \"none\", named as such", () => {
    expect(checklistOf({ col_source: "1130" })).toBe("1130");
    expect(checklistOf({ col_source: null })).toBe(NO_CHECKLIST);
    expect(checklistOf({})).toBe(NO_CHECKLIST);
    expect(checklistLabel(NO_CHECKLIST, file)).toBe("No CoL match");
    expect(checklistLabel("1130", file)).toBe("World Register of Marine Species (WoRMS Mollusca)");
    expect(checklistLabel("7", null)).toBe("CoL checklist 7");
  });
});
