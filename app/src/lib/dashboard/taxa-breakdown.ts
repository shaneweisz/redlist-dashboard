/**
 * The page a set of IUCN taxon groups opens on (people search, #822). Where
 * a list's species are, taxon by taxon, is lib/dashboard/taxa-tree.ts.
 */
import { TAXONOMY_VIEWS } from "@/config/taxonomy-views";
import { findNode } from "@/lib/taxonomy-utils";

/**
 * The page a set of IUCN taxon groups opens on: the group's own when there
 * is one, else the landing page's taxon holding them all (1,117 flowering
 * plants and 3 ferns are Plants), else null, for All species.
 */
export function pageForGroups(groups: ReadonlySet<string>): string | null {
  if (groups.size === 0) return null;
  if (groups.size === 1) return [...groups][0];
  for (const id of TAXONOMY_VIEWS.default.roots) {
    const held = findNode(id)?.filter.taxonGroups;
    if (held && [...groups].every((g) => held.includes(g))) return id;
  }
  return null;
}
