/**
 * Which species lists a selection loads (useDashboardSpecies): its sub-groups'
 * own, its taxa's, or both.
 *
 * A Specialist Group loads its own taxon groups' lists, whichever top-level
 * taxon they sit under: the sync puts a species in a group only through the
 * group's taxon groups, so those lists hold all of it, where its section's
 * taxon may not (the Seaweed SG's brown algae are Fungi & Protists, its
 * section the plants'). Any other sub-group is part of its taxon, whose lists
 * it loads; in the Awaiting view it loads its own, since the taxon above it
 * can be too large to load at all.
 *
 * Two sources can hold the same list (two mammal groups, or a group and its
 * taxon), so the rows merged from them are made unique (uniqueSpecies).
 */
import { isSpecialistGroup } from "@/lib/taxonomy-utils";

/**
 * Whether the selection's rows may sit outside its taxa, so the sub-groups
 * alone decide membership: any sub-group in the Awaiting view, or a
 * Specialist Group in either.
 */
export function loadsBySubgroup(subgroups: ReadonlySet<string>, awaiting: boolean): boolean {
  if (subgroups.size === 0) return false;
  return awaiting || [...subgroups].some(isSpecialistGroup);
}

/** The ids whose lists the selection loads. */
export function speciesSourceIds(taxa: ReadonlySet<string>, subgroups: ReadonlySet<string>, awaiting: boolean): string[] {
  if (subgroups.size === 0) return [...taxa];
  if (awaiting) return [...subgroups];
  const groups = [...subgroups].filter(isSpecialistGroup);
  // Sub-groups of another kind are read from the taxon's lists.
  return groups.length < subgroups.size ? [...taxa, ...groups] : groups;
}

/** Rows merged from several sources, each species once. */
export function uniqueSpecies<T extends { species_key: unknown }>(rows: T[]): T[] {
  const seen = new Set<unknown>();
  return rows.filter((s) => !seen.has(s.species_key) && seen.add(s.species_key));
}
