import { describe, expect, it } from "vitest";
import { pageTitle } from "./page-title";

const page = (over: Partial<Parameters<typeof pageTitle>[0]> = {}) => pageTitle({
  onTaxonPage: true, taxa: new Set(["mammals"]), subgroups: new Set(), speciesKey: null, speciesName: undefined, ...over,
});

describe("pageTitle", () => {
  it("is the site's name on the landing pages", () => {
    expect(page({ onTaxonPage: false, taxa: new Set() })).toBe("Dash for Life");
  });

  it("names the taxon", () => {
    expect(page()).toBe("Mammals · Dash for Life");
    expect(page({ taxa: new Set(["all"]) })).toBe("All Species · Dash for Life");
    expect(page({ taxa: new Set(["turdidae"]) })).toBe("Turdidae · Dash for Life");
    expect(page({ subgroups: new Set(["mammals~order:rodentia~family:muridae"]) })).toBe("Muridae · Dash for Life");
  });

  it("counts several taxa or groups, as the breadcrumb does", () => {
    expect(page({ taxa: new Set(["mammals", "birds"]) })).toBe("2 groups · Dash for Life");
    expect(page({ subgroups: new Set(["a", "b", "c"]) })).toBe("3 groups · Dash for Life");
  });

  it("names the open species, and nothing until its name is known", () => {
    expect(page({ speciesKey: "sis-1", speciesName: "Panthera leo" })).toBe("Panthera leo · Dash for Life");
    expect(page({ speciesKey: "sis-1" })).toBe("Dash for Life");
  });
});
