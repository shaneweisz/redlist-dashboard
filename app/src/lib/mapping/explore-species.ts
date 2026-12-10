/**
 * The /mapping explore panel's reading of a nearby-species answer, for someone
 * asking "what could I see here?" rather than an assessor comparing threats.
 */
import { CATEGORY_NAMES, CATEGORY_ORDER, normalizeCategory } from "@/config/taxa";
import type { NearbySpecies } from "./nearby-species";
import { TAXONOMY_TREE } from "@/config/taxonomy-tree";

/**
 * How often a species turns up here, as 1–4, against the most-recorded species
 * in the same answer.
 *
 * On a log scale, because record counts are: the commonest bird in a city park
 * has tens of thousands, a resident orchid a handful, and on a linear scale
 * everything but the top three would read as "rare". Relative to this answer
 * rather than to a fixed number, so a 1 km radius and a 100 km radius both use
 * the whole scale. It is a statement about records, which follow observers as
 * much as animals — the label says "recorded", not "seen".
 */
export function recordedLevel(records: number, maxRecords: number): 1 | 2 | 3 | 4 {
  if (records <= 0 || maxRecords <= 0) return 1;
  const ratio = Math.log1p(records) / Math.log1p(maxRecords);
  if (ratio >= 0.85) return 4;
  if (ratio >= 0.65) return 3;
  if (ratio >= 0.4) return 2;
  return 1;
}

export type ExploreSort = "recorded" | "threatened" | "name";

export const EXPLORE_SORT_LABELS: Record<ExploreSort, string> = {
  recorded: "Most recorded",
  threatened: "Most threatened",
  name: "A–Z",
};

/** The name a non-specialist knows it by, falling back to the binomial. */
export const displayName = (s: Pick<NearbySpecies, "common_name" | "scientific_name">) =>
  s.common_name?.trim() || s.scientific_name;

const rank = (category: string) => CATEGORY_ORDER[normalizeCategory(category)] ?? 99;

export function sortSpecies(species: readonly NearbySpecies[], by: ExploreSort): NearbySpecies[] {
  const out = [...species];
  if (by === "recorded") out.sort((a, b) => b.records - a.records);
  else if (by === "threatened") out.sort((a, b) => rank(a.category) - rank(b.category) || b.records - a.records);
  else out.sort((a, b) => displayName(a).localeCompare(displayName(b)));
  return out;
}

/** "Endangered", "Least Concern" — and "Not assessed" for NE, which is what it means here. */
export function categoryLabel(category: string): string {
  const c = normalizeCategory(category);
  if (c === "NE") return "Not assessed";
  return CATEGORY_NAMES[c] ?? category;
}

/** "16,042" → "16k": a card has room for the order of magnitude, not the digits. */
export function compactCount(n: number): string {
  if (n < 1000) return String(n);
  if (n < 10_000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  if (n < 1_000_000) return `${Math.round(n / 1000)}k`;
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
}

/**
 * The eight groups the dashboard's taxonomy opens on — Mammals, Birds,
 * Reptiles, Amphibians, Fishes, Invertebrates, Plants, Fungi & Protists — which
 * are the distinctions a visitor makes. The finer Red List groups (flowering
 * plants vs. gymnosperms, eight insect orders) are an assessor's, and as chips
 * they were a row of near-empty choices.
 */
const TOP_LEVEL_IDS = ["mammals", "birds", "reptiles", "amphibians", "fishes", "invertebrates", "plantae", "fungi"];
export const TOP_LEVEL_GROUPS: { id: string; name: string; taxonGroups: readonly string[] }[] = TOP_LEVEL_IDS.flatMap((id) => {
  const node = (TAXONOMY_TREE.children ?? []).find((n) => n.id === id);
  return node ? [{ id, name: node.name, taxonGroups: node.filter.taxonGroups ?? [] }] : [];
});

export function topLevelGroupOf(taxonGroup: string): string {
  return TOP_LEVEL_GROUPS.find((g) => g.taxonGroups.includes(taxonGroup))?.id ?? "other";
}

export function topLevelGroupName(id: string): string {
  return TOP_LEVEL_GROUPS.find((g) => g.id === id)?.name ?? "Other";
}

/**
 * How many of each top-level group a list holds, in the dashboard's own order
 * (so Birds is always where it was last time), anything else last.
 */
export function topLevelGroupCounts(taxonGroups: readonly string[]): [id: string, count: number][] {
  const counts = new Map<string, number>();
  for (const g of taxonGroups) {
    const top = topLevelGroupOf(g);
    counts.set(top, (counts.get(top) ?? 0) + 1);
  }
  const position = (id: string) => {
    const i = TOP_LEVEL_GROUPS.findIndex((g) => g.id === id);
    return i === -1 ? TOP_LEVEL_GROUPS.length : i;
  };
  return [...counts.entries()].sort((a, b) => position(a[0]) - position(b[0]));
}
