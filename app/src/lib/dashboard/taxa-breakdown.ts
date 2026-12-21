/**
 * Where a filter's species are, taxon by taxon: the header's bar on All species and
 * on the pages made of several groups (Invertebrates, Plants, Fungi & Protists)
 * that says "5,422 species in Reptiles 3,056 · Fishes 1,114 …", each a way
 * onto that group's own page with the filters kept (#822).
 *
 * A page's parts are the rows its taxa table shows: on All species the
 * landing page's taxa, inside a wrapper its groups. Each part is a list of
 * IUCN taxon groups (a node's filter), and a species' part is the one holding
 * its taxon_group, so counting needs nothing the list doesn't already carry.
 */
import { TAXONOMY_VIEWS } from "@/config/taxonomy-views";
import { TAXA_BY_ID } from "@/config/taxa";
import { findNode } from "@/lib/taxonomy-utils";

export interface TaxaPart {
  /** The node a chip opens (taxaSelectionForNode). */
  id: string;
  name: string;
  /** The landing page's colour of the taxon it is in; inside a wrapper,
   *  one shade of the wrapper's colour per group, darkest the largest. */
  color: string;
  count: number;
}

/** A node whose filter is only a list of taxon groups, so taxon_group alone places a species in it. */
function groupsOnly(id: string): string[] | null {
  const node = findNode(id);
  if (!node) return null;
  const { taxonGroups, ...rest } = node.filter;
  return Object.values(rest).some((v) => v !== undefined) ? null : taxonGroups;
}

/**
 * The parts of the page showing `taxa` (and no sub-group), with the colour each
 * is drawn in, or null where the page is one group (Birds) or splits by more
 * than taxon group (Mammals' orders).
 */
export function pageParts(taxa: ReadonlySet<string>, subgroups: ReadonlySet<string>): { id: string; color: string; groups: string[] }[] | null {
  if (taxa.size !== 1 || subgroups.size > 0) return null;
  const [page] = taxa;
  const ids = page === "all"
    ? TAXONOMY_VIEWS.default.roots
    // A wrapper's own groups; its SSC Specialist Groups section is another way
    // of cutting the same species, not a part.
    : (findNode(page)?.children ?? []).map((c) => c.id).filter((id) => !id.startsWith("ssc-"));
  if (ids.length < 2) return null;
  const parts = [];
  for (const id of ids) {
    const groups = groupsOnly(id);
    if (!groups) return null;
    parts.push({ id, color: TAXA_BY_ID[page === "all" ? id : page]?.color ?? "#71717a", groups });
  }
  return parts;
}

/** How many of `rows` each part holds, largest first, leaving out the empty. */
export function taxaBreakdown(
  taxa: ReadonlySet<string>,
  subgroups: ReadonlySet<string>,
  rows: readonly { taxon_group?: string | null }[],
): TaxaPart[] | null {
  const parts = pageParts(taxa, subgroups);
  if (!parts) return null;
  const partOf = new Map<string, number>();
  parts.forEach((p, i) => p.groups.forEach((g) => partOf.set(g, i)));
  const counts = parts.map(() => 0);
  for (const r of rows) {
    const i = r.taxon_group ? partOf.get(r.taxon_group) : undefined;
    if (i !== undefined) counts[i]++;
  }
  const found = parts
    .map((p, i) => ({ id: p.id, name: findNode(p.id)?.name ?? p.id, color: p.color, count: counts[i] }))
    .filter((p) => p.count > 0)
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  // A wrapper's groups share its colour, which would draw the bar as one
  // block: each gets a step of it instead, so the segments can be told apart.
  const [page] = taxa;
  return page === "all" ? found : found.map((p, i) => ({ ...p, color: shade(p.color, i, found.length) }));
}

/** Step `i` of `n` from `color` darkened to `color` lightened, as CSS. */
export function shade(color: string, i: number, n: number): string {
  if (n < 2) return color;
  const t = i / (n - 1); // 0 darkest … 1 lightest
  return t < 0.4
    ? `color-mix(in srgb, ${color} ${Math.round(100 - (0.4 - t) * 75)}%, black)`
    : `color-mix(in srgb, ${color} ${Math.round(100 - (t - 0.4) * 100)}%, white)`;
}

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
