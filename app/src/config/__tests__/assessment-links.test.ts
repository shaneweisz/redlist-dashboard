import { describe, expect, it } from "vitest";
import { LINKS, LINK_SECTIONS, hasLinks } from "../assessment-links";

describe("species searches", () => {
  it("puts the name in each site's own query form", () => {
    expect(LINKS.powo.search("Poa annua")).toBe("https://powo.science.kew.org/results?q=Poa%20annua");
    expect(LINKS.gbif.search("Dioscorea biplicata")).toBe("https://www.gbif.org/search?q=Dioscorea+biplicata");
    expect(LINKS.ipni.search("Poa annua")).toBe("https://www.ipni.org/search?q=Poa%20annua");
    expect(LINKS.bhl.search("Poa annua")).toBe("https://www.biodiversitylibrary.org/search?searchTerm=Poa%20annua");
    // Quoted, so Scholar looks for the binomial and not the two words anywhere.
    expect(LINKS.scholar.search("Poa annua")).toBe("https://scholar.google.com/scholar?q=%22Poa%20annua%22");
  });
  it("gives BGCI the genus and epithet apart, and leaves out an infraspecific part", () => {
    expect(LINKS.bgciThreat.search("Poa annua subsp. annua")).toBe("https://tools.bgci.org/threat_search.php?action=Find&ftrGenus=Poa&ftrSpecies=annua");
    expect(LINKS.bgciPlant.search("Poa annua")).toBe("https://tools.bgci.org/plant_search.php?action=Find&ftrGenus=Poa&ftrSpecies=annua");
  });
  it("joins the binomial with + for Useful Tropical Plants, which keys its pages by it", () => {
    expect(LINKS.usefulTropical.search("Arapatiella psilophylla")).toBe("https://tropical.theferns.info/viewtropical.php?id=Arapatiella+psilophylla");
  });
});

describe("sections", () => {
  it("are the list's seven, each with at least one site", () => {
    expect(LINK_SECTIONS.map((s) => s.title)).toEqual(["Taxonomy", "Distribution", "Habitat and ecology", "Threats", "Population", "Uses", "Conservation"]);
    for (const s of LINK_SECTIONS) expect(s.links.length).toBeGreaterThan(0);
  });
  it("list every site at least once", () => {
    const listed = new Set(LINK_SECTIONS.flatMap((s) => s.links));
    expect(Object.keys(LINKS).filter((id) => !listed.has(id as keyof typeof LINKS))).toEqual([]);
  });
});

describe("hasLinks", () => {
  it("is for vascular plants only", () => {
    expect(["flowering_plants", "gymnosperms", "ferns_and_allies"].every(hasLinks)).toBe(true);
    expect(["mosses", "red_algae", "mammals", "mushrooms"].some(hasLinks)).toBe(false);
    expect(hasLinks(null)).toBe(false);
  });
});
