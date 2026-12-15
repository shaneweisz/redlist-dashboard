import { describe, expect, it } from "vitest";
import { RESOURCES, RESOURCE_SECTIONS, hasResources } from "../assessment-resources";

describe("species searches", () => {
  it("puts the name in each site's own query form", () => {
    expect(RESOURCES.powo.search("Poa annua")).toBe("https://powo.science.kew.org/results?q=Poa%20annua");
    expect(RESOURCES.gbif.search("Dioscorea biplicata")).toBe("https://www.gbif.org/search?q=Dioscorea+biplicata");
    expect(RESOURCES.ipni.search("Poa annua")).toBe("https://www.ipni.org/search?q=Poa%20annua");
    expect(RESOURCES.bhl.search("Poa annua")).toBe("https://www.biodiversitylibrary.org/search?searchTerm=Poa%20annua");
    // Quoted, so Scholar looks for the binomial and not the two words anywhere.
    expect(RESOURCES.scholar.search("Poa annua")).toBe("https://scholar.google.com/scholar?q=%22Poa%20annua%22");
  });
  it("gives BGCI the genus and epithet apart, and leaves out an infraspecific part", () => {
    expect(RESOURCES.bgciThreat.search("Poa annua subsp. annua")).toBe("https://tools.bgci.org/threat_search.php?action=Find&ftrGenus=Poa&ftrSpecies=annua");
    expect(RESOURCES.bgciPlant.search("Poa annua")).toBe("https://tools.bgci.org/plant_search.php?action=Find&ftrGenus=Poa&ftrSpecies=annua");
  });
  it("joins the binomial with + for Useful Tropical Plants, which keys its pages by it", () => {
    expect(RESOURCES.usefulTropical.search("Arapatiella psilophylla")).toBe("https://tropical.theferns.info/viewtropical.php?id=Arapatiella+psilophylla");
  });
});

describe("sections", () => {
  it("are the list's seven, each with at least one site", () => {
    expect(RESOURCE_SECTIONS.map((s) => s.title)).toEqual(["Taxonomy", "Distribution", "Habitat and ecology", "Threats", "Population", "Uses", "Conservation"]);
    for (const s of RESOURCE_SECTIONS) expect(s.resources.length).toBeGreaterThan(0);
  });
  it("list every site at least once", () => {
    const listed = new Set(RESOURCE_SECTIONS.flatMap((s) => s.resources));
    expect(Object.keys(RESOURCES).filter((id) => !listed.has(id as keyof typeof RESOURCES))).toEqual([]);
  });
});

describe("hasResources", () => {
  it("is for vascular plants only", () => {
    expect(["flowering_plants", "gymnosperms", "ferns_and_allies"].every(hasResources)).toBe(true);
    expect(["mosses", "red_algae", "mammals", "mushrooms"].some(hasResources)).toBe(false);
    expect(hasResources(null)).toBe(false);
  });
});
