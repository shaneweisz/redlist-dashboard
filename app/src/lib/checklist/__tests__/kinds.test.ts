import { describe, expect, it } from "vitest";
import type { ChecklistSpecies } from "../checklist";
import { kindById, kindCounts, lacksGrowthForm } from "../kinds";

const sp = (over: Partial<ChecklistSpecies>): ChecklistSpecies => ({
  key: Math.random().toString(36).slice(2),
  name: "X y",
  common: null,
  taxonGroup: "reptiles",
  category: "LC",
  records: 1,
  ...over,
});
const is = (id: string, s: ChecklistSpecies) => kindById(id)!.test(s);

describe("checklist kinds", () => {
  it("tells snakes from lizards inside Squamata, and leaves worm lizards out of both", () => {
    const viper = sp({ order: "Squamata", family: "Viperidae" });
    const skink = sp({ order: "Squamata", family: "Scincidae" });
    const worm = sp({ order: "Squamata", family: "Amphisbaenidae" });
    expect([is("snakes", viper), is("lizards", viper)]).toEqual([true, false]);
    expect([is("snakes", skink), is("lizards", skink)]).toEqual([false, true]);
    expect([is("snakes", worm), is("lizards", worm)]).toEqual([false, false]);
  });

  it("keeps whales out of the hoofed mammals they share an order with", () => {
    const dolphin = sp({ taxonGroup: "mammals", order: "Artiodactyla", family: "Delphinidae" });
    const deer = sp({ taxonGroup: "mammals", order: "Artiodactyla", family: "Cervidae" });
    expect([is("whales", dolphin), is("hoofed", dolphin)]).toEqual([true, false]);
    expect([is("whales", deer), is("hoofed", deer)]).toEqual([false, true]);
  });

  it("splits butterflies from moths, and calls nothing a moth without its family", () => {
    const g = "butterflies_and_moths";
    expect(is("butterflies", sp({ taxonGroup: g, family: "Nymphalidae" }))).toBe(true);
    expect(is("moths", sp({ taxonGroup: g, family: "Noctuidae" }))).toBe(true);
    expect(is("moths", sp({ taxonGroup: g, family: null }))).toBe(false);
  });

  it("reads trees from the growth form, not the family", () => {
    expect(is("trees", sp({ taxonGroup: "flowering_plants", family: "Fagaceae", tree: true }))).toBe(true);
    expect(is("trees", sp({ taxonGroup: "flowering_plants", family: "Fagaceae", tree: null }))).toBe(false);
  });

  it("offers only kinds that narrow the group, commonest first", () => {
    const reptiles = [
      sp({ order: "Squamata", family: "Colubridae" }),
      sp({ order: "Squamata", family: "Elapidae" }),
      sp({ order: "Squamata", family: "Lacertidae" }),
    ];
    expect(kindCounts("reptiles", reptiles).map(([k, n]) => [k.id, n])).toEqual([
      ["snakes", 2],
      ["lizards", 1],
    ]);
    // All snakes: a Snakes chip would leave the list as it was.
    expect(kindCounts("reptiles", reptiles.slice(0, 2))).toEqual([]);
  });

  it("knows a list kept before trees were marked", () => {
    const isPlant = (s: ChecklistSpecies) => s.taxonGroup === "flowering_plants";
    const oak = sp({ taxonGroup: "flowering_plants" });
    expect(lacksGrowthForm([oak], isPlant)).toBe(true);
    expect(lacksGrowthForm([{ ...oak, tree: null }], isPlant)).toBe(false);
    expect(lacksGrowthForm([sp({})], isPlant)).toBe(false);
  });
});
