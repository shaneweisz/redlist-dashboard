import { describe, it, expect } from "vitest";
import { loadsBySubgroup, speciesSourceIds, uniqueSpecies } from "../species-sources";
import { groupsForTaxon } from "@/lib/species-lists/loader";
import { ALL_TAXON_GROUPS } from "@/config/taxonomy-groups";
import type { SpeciesListManifest } from "@/lib/species-lists/format";

const set = (...ids: string[]) => new Set(ids);

describe("which lists a selection loads", () => {
  it("a taxon alone loads the taxon's", () => {
    expect(speciesSourceIds(set("plantae"), set(), false)).toEqual(["plantae"]);
    expect(loadsBySubgroup(set(), true)).toBe(false);
  });

  it("a Specialist Group loads its own, in either view", () => {
    expect(speciesSourceIds(set("plantae"), set("ssc-seaweed"), false)).toEqual(["ssc-seaweed"]);
    expect(speciesSourceIds(set("plantae"), set("ssc-seaweed"), true)).toEqual(["ssc-seaweed"]);
  });

  it("any other sub-group loads its taxon's when assessed, its own when awaiting", () => {
    expect(speciesSourceIds(set("invertebrates"), set("corals"), false)).toEqual(["invertebrates"]);
    expect(speciesSourceIds(set("invertebrates"), set("corals"), true)).toEqual(["corals"]);
  });

  it("a Specialist Group picked with another kind of sub-group loads its own lists and the taxon's", () => {
    // The taxon's alone would miss the Seaweed SG's brown algae.
    expect(speciesSourceIds(set("plantae"), set("ssc-seaweed", "green_algae"), false)).toEqual(["plantae", "ssc-seaweed"]);
    expect(loadsBySubgroup(set("ssc-seaweed", "green_algae"), false)).toBe(true);
  });

  it("two groups load their own, and a species both sources hold is kept once", () => {
    expect(speciesSourceIds(set("mammals"), set("ssc-cat", "ssc-canid"), false)).toEqual(["ssc-cat", "ssc-canid"]);
    const lion = { species_key: 1 }, wolf = { species_key: 2 };
    expect(uniqueSpecies([lion, wolf, { ...lion }, { ...wolf }])).toEqual([lion, wolf]);
  });

  it("a group's own lists reach past its section's taxon: the Seaweed SG's brown algae are Fungi & Protists", () => {
    const manifest = { groups: Object.fromEntries(ALL_TAXON_GROUPS.map((g) => [g, {}])) } as unknown as SpeciesListManifest;
    expect(groupsForTaxon("ssc-seaweed", manifest)).toEqual(expect.arrayContaining(["brown_algae", "red_algae", "green_algae"]));
    expect(groupsForTaxon("plantae", manifest)).not.toContain("brown_algae");
  });
});
