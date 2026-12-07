/**
 * The 29 Table 1a group ids are written in several places, each for a reason
 * (IUCN's lineage rule, CoL's lineage rule, the tree, the display groups, the
 * GBIF keys). Nothing derives one from another, so this asserts they name the
 * same groups: a group added to or renamed in one place fails here until the
 * others follow.
 */
import { describe, it, expect } from "vitest";
import * as fs from "fs";
import * as path from "path";
import { TAXA_DEFINITIONS } from "../../../scripts/lib/taxa";
import { TAXON_GROUP_CASE } from "../../../scripts/sync/sources/taxon-groups";
import { ALL_TAXON_GROUPS, ALL_INSECT_GROUPS, ALL_INVERTEBRATE_GROUPS, ALL_PLANT_GROUPS, TAXON_GROUP_NAMES } from "../taxonomy-groups";
import { TAXONOMY_TREE, type TaxonomyNode } from "../taxonomy-tree";
import { TAXA } from "../taxa";
import { DB_GROUP_TO_TAXON_ID, mapTaxonId } from "../../lib/data/taxonomy-constants";
import GBIF_TAXON_KEYS from "../gbif-taxon-keys.json";

const sorted = (ids: Iterable<string>) => [...new Set(ids)].sort();
const quoted = (sql: string) => [...sql.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);

/** The definition the sync assigns assessed species by: IUCN's own lineage (scripts/lib/taxa.ts). */
const GROUPS = sorted(TAXA_DEFINITIONS.map((t) => t.id));

describe("the Table 1a group ids", () => {
  it("are 28, each defined once", () => {
    expect(TAXA_DEFINITIONS).toHaveLength(29);
    expect(GROUPS).toHaveLength(29);
  });

  it("are the groups the CoL lineage rule assigns unassessed species to, plus 'other'", () => {
    // sources/taxon-groups.ts: every THEN/ELSE value of the CASE.
    const assigned = sorted([...TAXON_GROUP_CASE.matchAll(/(?:THEN|ELSE) '([a-z_]+)'/g)].map((m) => m[1]));
    expect(assigned).toEqual(sorted([...GROUPS, "other"]));
  });

  it("are the taxonomy tree's taxon groups", () => {
    expect(sorted(ALL_TAXON_GROUPS)).toEqual(GROUPS);
    expect(ALL_TAXON_GROUPS).toHaveLength(29);
    // Every node's filter draws from them, and between them the nodes use them all.
    const used = new Set<string>();
    const walk = (n: TaxonomyNode) => { for (const g of n.filter.taxonGroups) used.add(g); n.children?.forEach(walk); };
    walk(TAXONOMY_TREE);
    expect(sorted(used)).toEqual(GROUPS);
    for (const list of [ALL_INSECT_GROUPS, ALL_INVERTEBRATE_GROUPS, ALL_PLANT_GROUPS]) {
      for (const g of list) expect(GROUPS, g).toContain(g);
    }
  });

  it("are the only groups given a display name", () => {
    for (const g of Object.keys(TAXON_GROUP_NAMES)) expect(GROUPS, `TAXON_GROUP_NAMES names ${g}`).toContain(g);
  });

  it("are the keys of the generated GBIF taxon keys", () => {
    expect(sorted(Object.keys(GBIF_TAXON_KEYS))).toEqual(GROUPS);
  });

  it("each map to one of the display groups", () => {
    const display = new Set(TAXA.map((t) => t.id).filter((id) => id !== "all"));
    for (const g of Object.keys(DB_GROUP_TO_TAXON_ID)) expect(GROUPS, `DB_GROUP_TO_TAXON_ID lists ${g}`).toContain(g);
    for (const g of GROUPS) expect(display.has(mapTaxonId(g)), `${g} maps to ${mapTaxonId(g)}, which is not a display group`).toBe(true);
    // And every display group has at least one Table 1a group behind it.
    expect(sorted(GROUPS.map(mapTaxonId))).toEqual(sorted(display));
  });

  it("are the only groups the iNaturalist kingdom mapping names", () => {
    const macro = fs.readFileSync(path.join(__dirname, "../../../scripts/sync/dbt/macros/inat_kingdom.sql"), "utf-8");
    const named = quoted(macro.slice(macro.indexOf("CASE")));
    expect(named.length).toBeGreaterThan(0);
    for (const g of named) expect(GROUPS, `inat_kingdom.sql names ${g}`).toContain(g);
  });
});
