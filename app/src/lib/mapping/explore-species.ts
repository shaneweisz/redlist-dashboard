/**
 * The /mapping explore panel's reading of a nearby-species answer, for someone
 * asking "what could I see here?" rather than an assessor comparing threats.
 */
import { CATEGORY_NAMES, normalizeCategory } from "@/config/taxa";
import type { NearbySpecies } from "./nearby-species";
import { TAXONOMY_TREE } from "@/config/taxonomy-tree";

/** The name a non-specialist knows it by, falling back to the binomial. */
export const displayName = (s: Pick<NearbySpecies, "common_name" | "scientific_name">) =>
  s.common_name?.trim() || s.scientific_name;

export function categoryLabel(category: string): string {
  const c = normalizeCategory(category);
  if (c === "NE") return "Not Evaluated";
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
