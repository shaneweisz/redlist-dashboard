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

  it("needs every picked realm to have one, and Terrestrial only for molluscs and crustaceans", () => {
    expect(realmPercentShown(["Terrestrial"], ["fishes"])).toBe(false);
    expect(realmPercentShown(["Terrestrial"], ["molluscs"])).toBe(true);
    expect(realmPercentShown(["Terrestrial"], ["crustaceans"])).toBe(true);
    expect(realmPercentShown(["Terrestrial"], getTaxonGroupsForNode("invertebrates"))).toBe(false);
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

describe("REALM_VIEW_ROWS (the Realm view's rows under a realm)", () => {
  it("lists only real nodes that have a % in their realm", async () => {
    const { REALM_VIEW_ROWS, realmPercentShownFor } = await import("@/lib/realm-percent");
    const { findNode } = await import("@/lib/taxonomy-utils");
    for (const [realm, ids] of Object.entries(REALM_VIEW_ROWS)) {
      for (const id of ids ?? []) {
        expect(findNode(id), id).toBeDefined();
        expect(realmPercentShownFor([realm as "Freshwater" | "Marine"], id), `${realm} ${id}`).toBe(true);
      }
    }
    expect(REALM_VIEW_ROWS.Terrestrial).toBeUndefined();
  });
});

describe("neRealms (an unassessed species' realms, where its group is listed)", () => {
  it("keeps listed realms and drops the rest", async () => {
    const { neRealms } = await import("@/lib/realms");
    expect(neRealms("Freshwater;Marine", "fishes")).toEqual(["Freshwater", "Marine"]);
    expect(neRealms("Terrestrial;Freshwater", "insects")).toBeNull();
    expect(neRealms("Freshwater;Marine", "insects")).toEqual(["Marine"]);
    expect(neRealms("Marine", "flowering_plants")).toBeNull();
    expect(neRealms(null, "fishes")).toBeNull();
    expect(neRealms("Terrestrial", "molluscs")).toEqual(["Terrestrial"]);
    expect(neRealms("Terrestrial;Freshwater", "fishes")).toEqual(["Freshwater"]);
  });
});

describe("awaitingRealms (the Awaiting 1st Assessment Realm card, issue #759)", () => {
  it("offers each realm every group in scope is listed for", async () => {
    const { awaitingRealms } = await import("@/lib/realms");
    expect(awaitingRealms(["fishes"])).toEqual(["Freshwater", "Marine"]);
    expect(awaitingRealms(["molluscs"])).toEqual(["Terrestrial", "Freshwater", "Marine"]);
    expect(awaitingRealms(["crustaceans"])).toEqual(["Terrestrial", "Freshwater", "Marine"]);
    expect(awaitingRealms(["corals"])).toEqual(["Marine"]);
    // Insects are Marine-listed but not Freshwater: a mixed scope keeps Marine alone.
    expect(awaitingRealms(["molluscs", "beetles"])).toEqual(["Marine"]);
    expect(awaitingRealms(getTaxonGroupsForNode("plantae"))).toEqual([]);
    expect(awaitingRealms([])).toEqual([]);
  });
});

describe("inRealms (the realm selection, NO_REALM for none)", () => {
  it("matches any picked realm, or no realm for NO_REALM", async () => {
    const { inRealms, NO_REALM } = await import("@/lib/realms");
    const pick = (...v: string[]) => new Set(v);
    expect(inRealms(["Marine"], pick())).toBe(true);
    expect(inRealms(null, pick())).toBe(true);
    expect(inRealms(["Marine", "Freshwater"], pick("Freshwater"))).toBe(true);
    expect(inRealms(["Marine"], pick("Freshwater"))).toBe(false);
    expect(inRealms(null, pick("Freshwater"))).toBe(false);
    expect(inRealms(null, pick(NO_REALM))).toBe(true);
    expect(inRealms([], pick(NO_REALM))).toBe(true);
    expect(inRealms(["Marine"], pick(NO_REALM))).toBe(false);
    expect(inRealms(["Marine"], pick(NO_REALM, "Marine"))).toBe(true);
  });
});
