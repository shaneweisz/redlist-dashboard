/**
 * Overrides layered on top of a node's own SpeciesFilter when computing its
 * Catalogue-of-Life-derived "described species" count (colDescribed) — used by
 * scripts/sync/precomputed/summaries.ts (which needs the raw name lists to build SQL) and by
 * the frontend (which needs human-readable notes to explain a number that would
 * otherwise look unexplained, e.g. "why does Bison SG show a number at all when its
 * filter is genus: bison and Catalogue of Life has no genus Bison?").
 *
 * Kept in one place so the two stay in sync — a name added here for the SQL exclusion
 * automatically shows up in the tooltip note too, instead of two lists silently drifting.
 */

import { SPECIALIST_GROUP_ONLY_NAMES } from "./specialist-groups";

// Domestic forms and humans aren't here: they are left out of the described
// species once, in the sync (scripts/sync/seeds/domesticated-and-humans.tsv, which
// sets species/'s `described`), so every count and list agrees.

// CoL lumps genus Bison into Bos, so the Bison SG's genus rule matches no CoL
// species. Its `only` rules (scripts/sync/dbt/seeds/specialist_group_rules.csv)
// name CoL's species instead, held by that group and kept out of every other
// node (COL_EXCLUDE_ALL_NODES), so the Asian Wild Cattle SG's genus Bos doesn't
// count them too.
export const COL_SPECIES_NAME_OVERRIDES: Record<string, string[]> = SPECIALIST_GROUP_ONLY_NAMES;

export const COL_EXCLUDE_ALL_NODES = Object.values(COL_SPECIES_NAME_OVERRIDES).flat();

// Short, human-readable explanations for the "# Described Species" hover tooltip —
// only needed for nodes where the CoL-derived count involves one of the overrides
// above (a plain filter description, generated separately, covers everything else).
export const COL_NODE_TOOLTIP_NOTES: Record<string, string> = {
  "ssc-bison": "Catalogue of Life classifies Bison within genus Bos, so this count matches by species name (Bos bison, Bos bonasus) instead of genus.",
  "ssc-afro-asian-wild-cattle": "Excludes the domestic cow (Bos taurus), gayal (Bos frontalis), and domestic water buffalo (Bubalus bubalis), and Bison (Bos bison, Bos bonasus — counted separately under Bison SG).",
  "ssc-canid": "Excludes the domestic dog (Canis familiaris).",
  "ssc-cat": "Excludes the domestic cat (Felis catus).",
  "ssc-equid": "Excludes the domestic horse (Equus caballus) and donkey (Equus asinus).",
  "ssc-wild-camelid": "Excludes the domestic llama (Lama glama) and alpaca (Vicugna pacos).",
  "ssc-wild-pig": "Excludes the domestic pig (Sus domesticus).",
};

// A handful of nodes have a filter too broad/exclusion-heavy to summarize
// automatically in a readable sentence — a custom base description instead of the
// auto-generated one from their SpeciesFilter fields.
export const NODE_DESCRIPTION_OVERRIDES: Record<string, string> = {
  "ssc-other-mammals": "Mammal orders, families, and genera not claimed by any of the 35 named SSC pilot groups above.",
};
