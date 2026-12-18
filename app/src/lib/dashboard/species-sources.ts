/**
 * Which species lists a selection loads (useDashboardSpecies): its sub-groups'
 * own, or its taxa's.
 *
 * A Specialist Group loads its own taxon groups' lists, whichever top-level
 * taxon they sit under: the sync puts a species in a group only through the
 * group's taxon groups, so those lists hold all of it, where its section's
 * taxon may not (the Seaweed SG's brown algae are Fungi & Protists, its
 * section the plants'). The Awaiting view loads any sub-group's own, since
 * the taxon above it can be too large to load at all.
 */
import { isSpecialistGroup } from "@/lib/taxonomy-utils";

/** Whether the selection's rows come from its sub-groups' lists, not its taxa's: then the sub-groups alone decide membership. */
export function loadsBySubgroup(subgroups: ReadonlySet<string>, awaiting: boolean): boolean {
  if (subgroups.size === 0) return false;
  return awaiting || [...subgroups].every(isSpecialistGroup);
}

/** The ids whose lists the selection loads. */
export function speciesSourceIds(taxa: ReadonlySet<string>, subgroups: ReadonlySet<string>, awaiting: boolean): string[] {
  return loadsBySubgroup(subgroups, awaiting) ? [...subgroups] : [...taxa];
}
