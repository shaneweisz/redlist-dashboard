import { getTaxonGroupsForNode } from "@/lib/taxonomy-utils";
import { dynamicNodeFilter, isDynamicNodeId } from "@/lib/dynamic-taxon";
import { realmPercentShown, type Realm } from "@/lib/realms";

/** The Table 1a groups a node's species are in, for a static node or a live drill-down one. */
function taxonGroupsOf(nodeId: string): string[] {
  return isDynamicNodeId(nodeId) ? dynamicNodeFilter(nodeId)?.taxonGroups ?? [] : getTaxonGroupsForNode(nodeId);
}

/**
 * Whether a taxon (a static node or a live drill-down one) gets a % assessed,
 * and so an Awaiting 1st Assessment list, in these realms (REALM_PERCENT_GROUPS).
 */
export function realmPercentShownFor(realms: readonly Realm[], nodeId: string): boolean {
  return realmPercentShown(realms, taxonGroupsOf(nodeId));
}

/**
 * What a row's % assessed in these realms is counted against: its assessed
 * species there (IUCN's realm) plus its unassessed ones (CoL's), or undefined
 * where no % is shown (REALM_PERCENT_GROUPS) or the count is missing.
 */
export function realmDescribedFor(realms: readonly Realm[], nodeId: string, totalAssessed: number, realmNe: number | undefined): number | undefined {
  if (realmNe == null || !realmPercentShown(realms, taxonGroupsOf(nodeId))) return undefined;
  return totalAssessed + realmNe;
}

/**
 * The Realm view's rows under a realm: the taxa a realm is how their work is
 * split (the Freshwater Fish SG; the Marine Fishes, Marine Invertebrates and
 * Freshwater Invertebrate RLAs), each with its % assessed there
 * (REALM_PERCENT_GROUPS; the tests hold every one to it). A list, as that is:
 * Marine's mammals, birds and reptiles have a % too, nearly 100%, but their
 * work is split by taxon (Specialist Groups); they keep it when reached
 * another way. Terrestrial has none.
 */
export const REALM_VIEW_ROWS: Partial<Record<Realm, readonly string[]>> = {
  Freshwater: ["fishes", "inv-molluscs", "inv-crustaceans"],
  Marine: ["fishes", "invertebrates"],
};

/** The realms the Realm view opens on: those with rows, its main use. */
export const REALM_VIEW_OPEN = Object.keys(REALM_VIEW_ROWS) as Realm[];

export const realmRowIds = (realm: Realm): readonly string[] => REALM_VIEW_ROWS[realm] ?? [];
