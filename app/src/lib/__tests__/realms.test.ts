import { describe, it, expect } from "vitest";
import { parseRealms, realmPercentShown, realmsQs } from "@/lib/realms";
import { getTaxonGroupsForNode } from "@/lib/taxonomy-utils";

describe("parseRealms", () => {
  it("keeps known realms in a fixed order and drops the rest", () => {
    expect(parseRealms("Marine, Terrestrial,Lava")).toEqual(["Terrestrial", "Marine"]);
  });

  it("is empty for nothing", () => {
    expect(parseRealms(null)).toEqual([]);
    expect(parseRealms("")).toEqual([]);
  });
});

describe("realmsQs", () => {
  it("builds the systems= parameter the routes read", () => {
    expect(realmsQs(new Set(["Marine", "Freshwater"]))).toBe("systems=Freshwater%2CMarine");
  });

  it("is empty when nothing known is picked", () => {
    expect(realmsQs([])).toBe("");
    expect(realmsQs(["Lava"])).toBe("");
  });
});

describe("realm % assessed (issue #634)", () => {
  it("shows Marine for every group but plants and algae", () => {
    expect(realmPercentShown(["Marine"], getTaxonGroupsForNode("fishes"))).toBe(true);
    expect(realmPercentShown(["Marine"], getTaxonGroupsForNode("invertebrates"))).toBe(true);
    expect(realmPercentShown(["Marine"], ["mushrooms"])).toBe(true);
    expect(realmPercentShown(["Marine"], getTaxonGroupsForNode("plantae"))).toBe(false);
    // Fungi & Protists holds the brown algae, which CoL places nowhere.
    expect(realmPercentShown(["Marine"], getTaxonGroupsForNode("fungi"))).toBe(false);
  });

  it("shows Freshwater only for fishes, molluscs and crustaceans", () => {
    expect(realmPercentShown(["Freshwater"], ["fishes"])).toBe(true);
    expect(realmPercentShown(["Freshwater"], ["molluscs"])).toBe(true);
    expect(realmPercentShown(["Freshwater"], ["crustaceans"])).toBe(true);
    expect(realmPercentShown(["Freshwater"], getTaxonGroupsForNode("invertebrates"))).toBe(false);
    expect(realmPercentShown(["Freshwater"], getTaxonGroupsForNode("mammals"))).toBe(false);
  });

  it("needs every picked realm to have one, and never shows Terrestrial", () => {
    expect(realmPercentShown(["Terrestrial"], ["fishes"])).toBe(false);
    expect(realmPercentShown(["Freshwater", "Marine"], ["fishes"])).toBe(true);
    expect(realmPercentShown(["Freshwater", "Marine"], ["corals"])).toBe(false);
    expect(realmPercentShown([], ["fishes"])).toBe(false);
  });
});

describe("realmPercentShownFor (a realm's Awaiting list, issue #634)", () => {
  it("answers for static and live drill-down nodes alike", async () => {
    const { realmPercentShownFor } = await import("@/lib/realm-percent");
    expect(realmPercentShownFor(["Marine"], "fishes")).toBe(true);
    expect(realmPercentShownFor(["Marine"], "fishes~class:actinopterygii")).toBe(true);
    expect(realmPercentShownFor(["Marine"], "plantae")).toBe(false);
    expect(realmPercentShownFor(["Freshwater"], "inv-molluscs")).toBe(true);
    expect(realmPercentShownFor(["Freshwater"], "invertebrates")).toBe(false);
    expect(realmPercentShownFor(["Terrestrial"], "mammals")).toBe(false);
  });
});

describe("realmRowIds (the Realm view's rows under a realm)", () => {
  it("keeps the nodes with a % and goes down into the rest", async () => {
    const { realmRowIds } = await import("@/lib/realm-percent");
    expect(realmRowIds("Freshwater")).toEqual(["fishes", "inv-molluscs", "inv-crustaceans"]);
    expect(realmRowIds("Marine")).toEqual(["mammals", "birds", "reptiles", "amphibians", "fishes", "invertebrates", "fu-mushrooms"]);
    expect(realmRowIds("Terrestrial")).toEqual([]);
  });
});
