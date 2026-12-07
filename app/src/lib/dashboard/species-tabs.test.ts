import { describe, expect, it } from "vitest";
import { fullscreenHref, speciesTabs } from "./species-tabs";

const ids = (t: ReturnType<typeof speciesTabs>) => t.map((x) => x.id);

describe("speciesTabs", () => {
  it("gives an assessed species its literature and assessments", () => {
    expect(ids(speciesTabs({ gbif: true, assessed: true, dated: true }))).toEqual(["gbif", "literature", "redlist", "cites", "col"]);
  });

  it("has no literature tab for an assessment without a date", () => {
    expect(ids(speciesTabs({ gbif: true, assessed: true, dated: false }))).toEqual(["gbif", "redlist", "cites", "col"]);
  });

  it("gives a species awaiting assessment suggested experts in place of assessments", () => {
    expect(ids(speciesTabs({ gbif: true, assessed: false, dated: false }))).toEqual(["gbif", "literature", "cites", "col", "candidates"]);
  });

  it("names the first tab iNaturalist without a GBIF key", () => {
    expect(speciesTabs({ gbif: false, assessed: true, dated: true })[0]).toEqual({ id: "gbif", label: "iNaturalist" });
  });
});

describe("fullscreenHref", () => {
  it("is the bare page on the GBIF tab", () => {
    expect(fullscreenHref("6CX6F")).toBe("/mapping/6CX6F");
    expect(fullscreenHref("6CX6F", { tab: "gbif" })).toBe("/mapping/6CX6F");
  });

  it("carries the tab, nearby searches and the panes layout", () => {
    expect(fullscreenHref("6CX6F", { tab: "literature", near: "a b", panes: true })).toBe("/mapping/6CX6F?tab=literature&near=a+b&ui=panes");
  });
});
