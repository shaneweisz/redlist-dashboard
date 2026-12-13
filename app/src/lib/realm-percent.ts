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
