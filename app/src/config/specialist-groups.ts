/**
 * The SSC Specialist Groups, in the eight sections of the "By SSC Specialist Group"
 * layout. The groups and their remits are seeds of the sync's dbt project
 * (scripts/sync/dbt/seeds/specialist_groups.csv and specialist_group_rules.csv),
 * each with the reason behind it; this file reads the same rows
 * (specialist-groups.seeds.json, written by `npm run seeds:json`) and turns each
 * remit into the filter the app describes and drills down by.
 *
 * Which group a species is in is decided once, by the sync
 * (scripts/sync/dbt/models/lists/specialist_group_species.sql), and carried as
 * `specialist_group`; the app reads that rather than applying the rules itself.
 *
 * To change a remit: edit the seeds, run `npm run seeds:json`, and resync. The
 * build refuses a sync made from other rules than the repo's, so the app's
 * descriptions and the counts always come from the same remits.
 */
import type { SpeciesFilter, TaxonomyNode } from "./taxonomy-tree";
import { ALL_INVERTEBRATE_GROUPS, ALL_PLANT_GROUPS } from "./taxonomy-groups";
import SEEDS from "./specialist-groups.seeds.json";

type Rule = { group: string; rule: string; rank: string; name: string };
const RULES = SEEDS.rules as Rule[];

/** The species names an `only` rule gives its group alone (CoL's names for the bison). */
export const SPECIALIST_GROUP_ONLY_NAMES: Record<string, string[]> = {};
for (const r of RULES) if (r.rule === "only") (SPECIALIST_GROUP_ONLY_NAMES[r.group] ??= []).push(r.name);

const FIELDS: Record<string, { in: keyof SpeciesFilter; out: keyof SpeciesFilter }> = {
  class: { in: "classNames", out: "excludeClasses" },
  order: { in: "orderNames", out: "excludeOrders" },
  family: { in: "families", out: "excludeFamilies" },
  genus: { in: "genera", out: "excludeGenera" },
  species: { in: "speciesNames", out: "excludeSpeciesNames" },
};

/** A group's remit as a filter. A catch-all's exclusions are what its section's
 *  other groups include, then its own out rules (the sync's
 *  specialist_group_remits derives them the same way). */
function remit(group: (typeof SEEDS.groups)[number]): SpeciesFilter {
  const filter: SpeciesFilter = { taxonGroups: group.taxonGroups };
  const add = (field: keyof SpeciesFilter, name: string) => {
    const list = ((filter[field] as string[] | undefined) ??= []) as string[];
    if (!list.includes(name)) list.push(name);
  };
  if (group.catchAll) {
    const siblings = new Set(SEEDS.groups.filter((g) => g.section === group.section && g.id !== group.id).map((g) => g.id));
    for (const r of RULES) {
      if (!siblings.has(r.group)) continue;
      if (r.rule === "in") add(FIELDS[r.rank].out, r.name);
      else if (r.rule === "also") add(r.rank === "genus" ? "excludeGenera" : "excludeSpeciesNames", r.name);
    }
  }
  for (const r of RULES) {
    if (r.group !== group.id) continue;
    if (r.rule === "in") add(FIELDS[r.rank].in, r.name);
    else if (r.rule === "out") add(FIELDS[r.rank].out, r.name);
    else if (r.rule === "also") add(r.rank === "genus" ? "extraGenera" : "extraSpeciesNames", r.name);
  }
  return filter;
}

function section(id: string, taxonGroups: string[]): TaxonomyNode {
  const children = SEEDS.groups.filter((g) => g.section === id).map((g): TaxonomyNode => ({
    id: g.id, name: g.name, filter: remit(g), ...(g.catchAll ? { catchAll: true } : {}), ...(g.sourceUrl ? { sourceUrl: g.sourceUrl } : {}),
  }));
  if (children.length === 0) throw new Error(`specialist-groups.seeds.json: no groups in section ${id}`);
  return { id, name: "SSC Specialist Groups", filter: { taxonGroups }, children };
}

// Each section is a second lens over its IUCN groups, beside the taxonomic one.
// A section's "No / Other SSC Group" holds what no named group does. It is not a
// claim for the groups left unbuilt: those whose remit is a habitat (the
// Freshwater Fish SG, the Marine Fishes, Marine Invertebrates and Terrestrial and
// Freshwater Invertebrate RLAs, the Cave Invertebrate, Freshwater Plant, Alpine
// Plant and Aquatic Fungi SGs), a use or a growth form (Crop Wild
// Relative, Medicinal Plant, Global Trees, Mangrove), a threat status or a trade
// (Threatened Waterfowl, Asian Songbird Trade), or a region (the regional Plant
// RLAs, the country Species SGs, the regional invertebrate and fungal SGs, Large
// Carnivore Initiative for Europe). Our data can't draw those boundaries across
// unassessed species. The cross-cutting groups (Conservation Genetics, Invasive
// Species, Wildlife Health and the like) have no species remit at all.

export const MAMMAL_SPECIALIST_GROUPS = section("ssc-groups", ["mammals"]);
export const BIRD_SPECIALIST_GROUPS = section("ssc-bird-groups", ["birds"]);
export const REPTILE_SPECIALIST_GROUPS = section("ssc-reptile-groups", ["reptiles"]);
export const AMPHIBIAN_SPECIALIST_GROUPS = section("ssc-amphibian-groups", ["amphibians"]);
export const FISH_SPECIALIST_GROUPS = section("ssc-fish-groups", ["fishes"]);
export const INVERTEBRATE_SPECIALIST_GROUPS = section("ssc-invertebrate-groups", ALL_INVERTEBRATE_GROUPS);
// The Seaweed SG, listed with the plants, holds the brown algae too (the Red List's Fungi & Protists): a group's
// species load from its own taxon groups (lib/dashboard/species-sources.ts), so the section names them as well.
export const PLANT_SPECIALIST_GROUPS = section("ssc-plant-groups", [...ALL_PLANT_GROUPS, "brown_algae"]);
export const FUNGI_SPECIALIST_GROUPS = section("ssc-fungi-groups", ["mushrooms", "slime_moulds"]);

/**
 * Family names in the reptile remits that aren't the GRA master list's own:
 * the Red List's or CoL's name for a GRA family. The breakdown labels each with
 * its GRA counterpart ("Trogonophidae (Trogonophiidae in the GRA list)"), and
 * the correction email gives the GRA's name instead, so what a GRA reader sees
 * matches their list. "within": a CoL family the GRA doesn't separate out.
 */
export const GRA_NAME_EQUIVALENTS: Record<string, { graName: string; relation: "spelling" | "within" }> = {
  "family:atractaspididae": { graName: "Atractaspidae", relation: "spelling" },
  "family:xenophidiidae": { graName: "Xenophiidae", relation: "spelling" },
  "family:bolyeriidae": { graName: "Bolyeridae", relation: "spelling" },
  "family:trogonophidae": { graName: "Trogonophiidae", relation: "spelling" },
  "family:leiocephalidae": { graName: "Tropiduridae", relation: "within" },
};
