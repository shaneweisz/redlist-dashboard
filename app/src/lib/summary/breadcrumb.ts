// taxonomy-utils first: it and dynamic-taxon import each other, and loading
// dynamic-taxon first fails ("Cannot access 'SEP' before initialization").
import { findNode, getAncestors } from "@/lib/taxonomy-utils";
import { dynamicNodeDisplayName, isDynamicNodeId } from "@/lib/dynamic-taxon";
import { findSubgroup } from "./rows";
import { isSscSectionNode } from "./ssc";
import type { SubGroupSummary, TaxonSummary } from "./types";

/**
 * The ancestors drawn between a selected sub-group and its view root, top
 * down. getAncestors returns [immediate parent, ..., root]; this stops at:
 * - the view root (in selectedTaxa), which has a row of its own;
 * - an SSC wrapper node: display-only, kept outside the real tree, so its
 *   groups navigate as if parented by their real taxon (see SSC_SECTIONS);
 * - "all", the true tree root: reached without ever meeting the view root for
 *   a node under one of "invertebrates"/"plantae"/"fungi"'s CSV-group children
 *   (e.g. "mushrooms", "insects"), whose real parent is "all" directly, never
 *   the virtual view-root grouping (VIEW_ROOT_OVERRIDES in taxonomy-utils.ts).
 *   Without the stop the path would end in a spurious "All Species" row.
 */
export function intermediateAncestors(subgroupId: string, selectedTaxa: ReadonlySet<string>): string[] {
  const ids: string[] = [];
  for (const aId of getAncestors(subgroupId)) {
    if (selectedTaxa.has(aId)) break;
    if (isSscSectionNode(aId)) break;
    if (aId === "all") break;
    ids.push(aId);
  }
  return ids.reverse();
}

/** The view root's own row in the path, from its taxon row. */
export function viewRootSummary(taxon: TaxonSummary): SubGroupSummary {
  return {
    id: taxon.id, name: taxon.name,
    estimatedDescribed: taxon.estimatedDescribed,
    totalAssessed: taxon.totalAssessed, outdated: taxon.outdated,
    gbifNeSpeciesCount: taxon.gbifNeSpeciesCount ?? 0,
    byCategory: taxon.byCategory,
    colDescribed: taxon.colDescribed, colNe: taxon.colNe,
  };
}

/**
 * A node's summary for a path row: what was fetched for it, at any depth, or
 * while that loads a stand-in with its name and no counts — from the taxonomy
 * tree, or for a dynamic node (whose data is still on its way) its real name,
 * so the row shows now and the counts fill in. Undefined for an id that is
 * neither: no row.
 */
export function summaryOrPlaceholder(subgroupData: Record<string, SubGroupSummary[]>, id: string): SubGroupSummary | undefined {
  const fetched = findSubgroup(subgroupData, id);
  if (fetched) return fetched;
  const empty = { totalAssessed: 0, outdated: 0, gbifNeSpeciesCount: 0, byCategory: {} };
  const node = findNode(id);
  if (node) return { id: node.id, name: node.name, estimatedDescribed: node.estimatedDescribed ?? 0, ...empty };
  if (isDynamicNodeId(id)) return { id, name: dynamicNodeDisplayName(id), estimatedDescribed: 0, ...empty };
  return undefined;
}

/**
 * Whether a node's own counts are in. A node's summary comes from its PARENT's
 * bucket (the parent's children, one of which is this node), so "has this
 * node's data arrived" is "does the parent's bucket exist": not yet present
 * means the fetch is in flight or not yet dispatched, both of which read the
 * same to the reader (a loading state, not a misleading zero). The immediate
 * parent is the right bucket for static and dynamic ids alike.
 */
export function summaryPending(
  id: string, subgroupData: Record<string, SubGroupSummary[]>, failed: ReadonlySet<string>,
): boolean | "failed" {
  const parentId = getAncestors(id)[0];
  if (parentId == null || parentId in subgroupData) return false;
  return failed.has(parentId) ? "failed" : true;
}

/**
 * What a new sub-group selection opens: the ancestors to expand, and the view
 * root whose children must be fetched (the path's rows read the intermediate
 * ancestors' summaries from it).
 *
 * The view root itself isn't expanded: while a sub-group is selected it has
 * the path's always-shown row, not an ordinary folded one. As a picker
 * (`fullTable`), where the root IS drawn as an ordinary row, it is opened too,
 * so the picker opens on the selection's siblings rather than the top level.
 *
 * The selected node itself is never opened: selecting a node shows its own
 * collapsed row first, and a second click opens it.
 */
export function ancestorsToOpen(
  selectedSubgroups: ReadonlySet<string>, selectedTaxa: ReadonlySet<string>,
  expanded: ReadonlySet<string>, fullTable: boolean,
): { expand: Set<string>; fetchRoots: string[] } {
  const expand = new Set<string>();
  const fetchRoots: string[] = [];
  for (const sgId of selectedSubgroups) {
    for (const ancestorId of getAncestors(sgId)) {
      if (selectedTaxa.has(ancestorId)) {
        fetchRoots.push(ancestorId);
        if (fullTable && !expanded.has(ancestorId)) expand.add(ancestorId);
        break;
      }
      if (!expanded.has(ancestorId)) expand.add(ancestorId);
    }
  }
  return { expand, fetchRoots };
}
