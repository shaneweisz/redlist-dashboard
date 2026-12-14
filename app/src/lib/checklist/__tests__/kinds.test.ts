import { describe, expect, it } from "vitest";
import type { ChecklistSpecies } from "../checklist";
import { kindById, kindCounts, lacksKindFields } from "../kinds";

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
    expect([is("marine-mammals", dolphin), is("hoofed", dolphin)]).toEqual([true, false]);
    expect([is("marine-mammals", deer), is("hoofed", deer)]).toEqual([false, true]);
  });

  it("splits butterflies from moths, and calls nothing a moth without its family", () => {
    const g = "butterflies_and_moths";
    expect(is("butterflies", sp({ taxonGroup: g, family: "Nymphalidae" }))).toBe(true);
    expect(is("moths", sp({ taxonGroup: g, family: "Noctuidae" }))).toBe(true);
    expect(is("moths", sp({ taxonGroup: g, family: null }))).toBe(false);
  });

  it("reads trees and shrubs from how they grow, not the family", () => {
    const plant = (form: ChecklistSpecies["form"]) => sp({ taxonGroup: "flowering_plants", family: "Proteaceae", form });
    expect([is("trees", plant("tree")), is("shrubs", plant("tree"))]).toEqual([true, false]);
    expect([is("trees", plant("shrub")), is("shrubs", plant("shrub"))]).toEqual([false, true]);
    expect([is("trees", plant(null)), is("shrubs", plant(null))]).toEqual([false, false]);
  });

  it("splits the carnivores the way people do: a mongoose is no cat", () => {
    const m = (family: string) => sp({ taxonGroup: "mammals", order: "Carnivora", family });
    expect(is("cats", m("Felidae"))).toBe(true);
    expect(is("dogs", m("Hyaenidae"))).toBe(true);
    expect([is("cats", m("Herpestidae")), is("small-carnivores", m("Herpestidae"))]).toEqual([false, true]);
    expect(is("marine-mammals", m("Otariidae"))).toBe(true);
  });

  it("names every bird a chip takes: an ibis is under herons, storks & ibises; a cormorant is no seabird", () => {
    const b = (order: string, family: string) => sp({ taxonGroup: "birds", order, family });
    expect(is("herons", b("Pelecaniformes", "Threskiornithidae"))).toBe(true);
    expect(is("seabirds", b("Suliformes", "Phalacrocoracidae"))).toBe(false);
    expect(is("seabirds", b("Suliformes", "Sulidae"))).toBe(true);
    expect([is("waders", b("Charadriiformes", "Scolopacidae")), is("gulls", b("Charadriiformes", "Scolopacidae"))]).toEqual([true, false]);
  });

  it("finds snails by class, since many have no order", () => {
    expect(is("snails", sp({ taxonGroup: "molluscs", className: "gastropoda", order: null }))).toBe(true);
    expect(is("snails", sp({ taxonGroup: "molluscs", className: "bivalvia" }))).toBe(false);
  });

  it("offers kinds with a few species that narrow the group, in their own order", () => {
    const r = (family: string) => sp({ order: "Squamata", family });
    const reptiles = [r("Colubridae"), r("Elapidae"), r("Viperidae"), r("Lacertidae"), r("Lacertidae"), r("Gekkonidae"), r("Scincidae")];
    // Lizards outnumber snakes, and Snakes still comes first.
    expect(kindCounts("reptiles", reptiles).map(([k, n]) => [k.id, n])).toEqual([
      ["snakes", 3],
      ["lizards", 4],
    ]);
    // Two snakes aren't worth a chip; all snakes would narrow nothing.
    expect(kindCounts("reptiles", reptiles.slice(1)).map(([k]) => k.id)).toEqual(["lizards"]);
    expect(kindCounts("reptiles", reptiles.slice(0, 3))).toEqual([]);
  });

  it("knows a list kept before class and growth were carried", () => {
    expect(lacksKindFields([sp({})])).toBe(true);
    expect(lacksKindFields([sp({ className: null })])).toBe(false);
    expect(lacksKindFields([])).toBe(false);
  });
});
