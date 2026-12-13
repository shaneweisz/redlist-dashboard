import { findNode, getTaxonGroupsForNode } from "@/lib/taxonomy-utils";
import { TAXONOMY_VIEWS } from "@/config/taxonomy-views";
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
 * The Realm view's rows under a realm: the Taxa view's tree walked from the
 * top, keeping each node whose % is shown there (REALM_PERCENT_GROUPS) and
 * going down into the rest. Under Freshwater that is Fishes, and Molluscs and
 * Crustaceans out of Invertebrates; under Marine every top taxon but Plants
 * and Fungi & Protists, and Fungi out of that. Terrestrial has none.
 */
export function realmRowIds(realm: Realm): string[] {
  const out: string[] = [];
  const visit = (id: string) => {
    if (realmPercentShownFor([realm], id)) out.push(id);
    else for (const child of findNode(id)?.children ?? []) visit(child.id);
  };
  for (const root of TAXONOMY_VIEWS.default.roots) visit(root);
  return out;
}
