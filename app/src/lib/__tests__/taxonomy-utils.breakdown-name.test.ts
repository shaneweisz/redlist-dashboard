import { describe, it, expect } from "vitest";
import { matchesBreakdownName } from "../taxonomy-utils";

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
