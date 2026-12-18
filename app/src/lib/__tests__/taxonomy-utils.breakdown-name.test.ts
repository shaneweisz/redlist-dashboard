import { describe, it, expect } from "vitest";
import { alsoSpeciesText, findNode, matchesBreakdownName } from "../taxonomy-utils";

const row = (o: Partial<{ class_name: string; order_name: string; family: string; scientific_name: string }>) =>
  ({ class_name: null, order_name: null, family: null, scientific_name: null, ...o });

describe("matchesBreakdownName", () => {
  it("matches a row by its own name at the rank, whatever its case", () => {
    expect(matchesBreakdownName(row({ family: "FELIDAE" }), "family", "felidae")).toBe(true);
    expect(matchesBreakdownName(row({ family: "Canidae" }), "family", "felidae")).toBe(false);
    expect(matchesBreakdownName(row({ scientific_name: "Panthera leo" }), "genus", "panthera")).toBe(true);
    expect(matchesBreakdownName(row({ scientific_name: "Pantherophis guttatus" }), "genus", "panthera")).toBe(false);
  });

  it("holds the classes and orders CoL names differently under the Red List's name", () => {
    // As the breakdown counts them (canonicalClassColumnSql, canonicalOrderColumnSql).
    expect(matchesBreakdownName(row({ class_name: "Elasmobranchii" }), "class", "chondrichthyes")).toBe(true);
    expect(matchesBreakdownName(row({ order_name: "Cetacea" }), "order", "artiodactyla")).toBe(true);
  });

  it("puts a species pulled in by name under its own family, not every row", () => {
    // The Pronghorn is in the Antelope SG by name: its row is Antilocapridae, not Bovidae.
    expect(matchesBreakdownName(row({ family: "Antilocapridae", scientific_name: "Antilocapra americana" }), "family", "bovidae")).toBe(false);
  });
});

describe("alsoSpeciesText", () => {
  it("names the species a remit holds by name, where they are few", () => {
    // The Antelope SG is Bovidae, and three species of other families by name.
    expect(alsoSpeciesText(findNode("ssc-antelope")!.filter)).toMatch(/^; also .*Antilocapra americana/);
  });

  it("counts them where they are many, and says nothing where there are none", () => {
    expect(alsoSpeciesText(findNode("ssc-freshwater-crustacean")!.filter)).toMatch(/^; also \d+ species by name$/);
    expect(alsoSpeciesText(findNode("ssc-cat")!.filter)).toBe("");
  });
});
