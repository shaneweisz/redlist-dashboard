/**
 * The species list grouped by taxon, for the species pane's Tree view: the
 * page's taxa, then down the same ranks the Taxa table drills through (a
 * landing-page group, its IUCN groups, then class › order › family › genus
 * for the live drill-down roots, dynamic-taxon.ts), and the species at the
 * bottom. Every taxon is a real page (a static node or a live drill-down id),
 * so a row can open it.
 *
 * Built a level at a time, when a branch is opened: grouping a large list
 * (All species, 180,000) down to its genera up front would be wasted work.
 * Two rules keep it short to read:
 * - a level with one taxon in it is passed through (Reptiles' one class,
 *   Cox's reviews all in Squamata), so every level shown is a choice;
 * - a genus with one species is that species, not a branch to open: its
 *   name says the genus. A higher taxon of one (the Tuatara's order, Ginkgo's)
 *   stays a taxon, so a level of orders lists only orders, and opens straight
 *   to the species, the levels below holding one taxon each.
 */
// taxonomy-utils first: it and dynamic-taxon import each other, and entering
// the cycle through dynamic-taxon hits its constants before they're set.
import { findNode, genusOfRow, getViewRootForNode, isSpecialistGroup, speciesMatchesNode } from "@/lib/taxonomy-utils";
import { TAXONOMY_VIEWS } from "@/config/taxonomy-views";
import {
  buildDynamicNodeId, dynamicNodeDisplayName, isLiveDrilldownNode, nextDynamicRank,
  parseDynamicNodeId, type DynamicRank,
} from "@/lib/dynamic-taxon";
import { canonicalClassValue, canonicalOrderValue } from "@/lib/taxonomy-sql";

/** What the tree reads of a species. */
export interface TreeSpecies {
  taxon_group: string;
  class_name: string | null;
  order_name: string | null;
  family?: string | null;
  genus?: string | null;
  scientific_name: string;
  specialist_group?: string | null;
}

export interface TaxonBranch<R> {
  kind: "taxon";
  /** A node id the dashboard can open (taxaSelectionForNode). */
  id: string;
  name: string;
  /** "Order", "Family"…, for a live drill-down level; null for a group. */
  rank: string | null;
  /** The landing-page taxon's colour. */
  color: string;
  rows: R[];
}

export interface SpeciesLeaf<R> {
  kind: "species";
  row: R;
}

export type TreeChild<R> = TaxonBranch<R> | SpeciesLeaf<R>;

const ALL = "all";
const RANK_LABEL: Record<DynamicRank, string> = { class: "Class", order: "Order", family: "Family", genus: "Genus" };
const NEUTRAL = "#71717a";

function colorOf(id: string): string {
  const root = getViewRootForNode(id) ?? id;
  return findNode(root)?.color ?? findNode(id)?.color ?? NEUTRAL;
}

function nameOf(id: string): string {
  return parseDynamicNodeId(id) ? dynamicNodeDisplayName(id) : findNode(id)?.name ?? id;
}

function branch<R>(id: string, rows: R[]): TaxonBranch<R> {
  const parsed = parseDynamicNodeId(id);
  const rank = parsed?.segments.at(-1)?.rank;
  return { kind: "taxon", id, name: nameOf(id), rank: rank ? RANK_LABEL[rank] : null, color: colorOf(id), rows };
}

/** A species' value at a live drill-down rank, as the Taxa table groups it
 *  (live-taxa-children.ts's RANK_COLUMN_SQL): lower case, "" where it has none. */
export function rankValue(row: TreeSpecies, rank: DynamicRank): string {
  switch (rank) {
    case "class": return canonicalClassValue(row.class_name);
    case "order": return canonicalOrderValue(row.order_name, row.scientific_name);
    case "family": return (row.family ?? "").toLowerCase();
    case "genus": return genusOfRow(row);
  }
}

/** Static children a species can be placed in: not the Specialist Group sections. */
function staticChildren(id: string): string[] {
  const ids = id === ALL ? TAXONOMY_VIEWS.default.roots : (findNode(id)?.children ?? []).map((c) => c.id);
  return ids.filter((c) => !isSpecialistGroup(c) && !c.split("-").includes("ssc"));
}

/**
 * The taxa one level below `id`, each with its species (in the order given),
 * or null where the next level is the species themselves. Species no child
 * holds (a group the tree doesn't list) are left in an unnamed branch rather
 * than dropped, so the counts add up.
 */
export function partition<R extends TreeSpecies>(id: string, rows: R[]): TaxonBranch<R>[] | null {
  if (id.includes("#")) return null; // "Other": its species
  if (id !== ALL && !isLiveDrilldownNode(id) && staticChildren(id).length === 0) {
    // A page that isn't a rank of the tree (a Specialist Group: elephants,
    // global trees): its species, grouped as the taxon holding it groups
    // them, or as All species where it spans several.
    const via = getViewRootForNode(id) ?? ALL;
    return via === id ? null : partition(via, rows);
  }
  if (id !== ALL && isLiveDrilldownNode(id)) {
    const rank = nextDynamicRank(id);
    if (!rank) return null;
    const parsed = parseDynamicNodeId(id);
    const root = parsed?.rootId ?? id;
    const segments = parsed?.segments ?? [];
    const by = new Map<string, R[]>();
    for (const r of rows) {
      const v = rankValue(r, rank);
      let list = by.get(v);
      if (!list) by.set(v, (list = []));
      list.push(r);
    }
    return [...by].map(([value, list]) => branch(buildDynamicNodeId(root, [...segments, { rank, value }]), list));
  }
  const kids = staticChildren(id);
  if (kids.length === 0) return null;
  const childOf = new Map<string, number>();
  kids.forEach((k, i) => (findNode(k)?.filter.taxonGroups ?? []).forEach((g) => { if (!childOf.has(g)) childOf.set(g, i); }));
  const lists: R[][] = kids.map(() => []);
  const rest: R[] = [];
  for (const r of rows) {
    const i = childOf.get(r.taxon_group);
    if (i === undefined) rest.push(r);
    else lists[i].push(r);
  }
  const out = kids.map((k, i) => branch(k, lists[i])).filter((b) => b.rows.length > 0);
  if (rest.length > 0) out.push({ kind: "taxon", id: `${id}#other`, name: "Other", rank: null, color: NEUTRAL, rows: rest });
  return out;
}

/** The next level down the tree from a branch, largest first, with the
 *  pass-through rules (see the file's head) applied. */
export function childrenOf<R extends TreeSpecies>(b: { id: string; rows: R[] }): TreeChild<R>[] {
  if (b.id.endsWith("#other")) return b.rows.map((row) => ({ kind: "species", row }));
  let parts = partition(b.id, b.rows);
  while (parts && parts.length === 1) parts = partition(parts[0].id, parts[0].rows);
  if (!parts) return b.rows.map((row) => ({ kind: "species", row }));
  return ordered(parts);
}

/** Largest first; a genus of one species is that species. */
function ordered<R>(parts: TaxonBranch<R>[]): TreeChild<R>[] {
  return parts
    .sort(bySize)
    .map((p) => (p.rows.length === 1 && p.rank === RANK_LABEL.genus ? { kind: "species", row: p.rows[0] } : p));
}

const bySize = <R>(x: TaxonBranch<R>, y: TaxonBranch<R>) => y.rows.length - x.rows.length || x.name.localeCompare(y.name);

/**
 * The first level of a page's species with a choice in it: the taxa its
 * species are in, largest first, and the levels passed through to reach it
 * while they held one taxon ("Squamata", where all of Cox's reptiles are).
 * `parts` is null where there is none, the species all being in one genus.
 * The tree starts here, and the line of taxa over the charts is this level.
 */
export function firstLevel<R extends TreeSpecies>(
  taxa: ReadonlySet<string>,
  subgroups: ReadonlySet<string>,
  rows: R[],
): { passed: string[]; parts: TaxonBranch<R>[] | null } {
  const starts = subgroups.size > 0 ? [...subgroups] : taxa.has(ALL) || taxa.size === 0 ? [ALL] : [...taxa];
  if (starts.length > 1) {
    // Several picked: each is a branch of its own, holding what its filter
    // matches (an order's or a family's too, not only its taxon groups).
    const parts = starts.map((s) => branch(s, rows.filter((r) => speciesMatchesNode(r, s))))
      .filter((b) => b.rows.length > 0);
    return { passed: [], parts: parts.sort(bySize) };
  }
  let id = starts[0];
  let level = rows;
  const passed: string[] = [];
  for (;;) {
    const parts = partition(id, level);
    if (!parts || parts.length !== 1) return { passed, parts: parts?.sort(bySize) ?? null };
    id = parts[0].id;
    level = parts[0].rows;
    passed.push(parts[0].name);
  }
}

/** Where the tree starts for a page: its first level, or its species where they are all in one genus. */
export function treeRoot<R extends TreeSpecies>(
  taxa: ReadonlySet<string>,
  subgroups: ReadonlySet<string>,
  rows: R[],
): { passed: string[]; children: TreeChild<R>[] } {
  const { passed, parts } = firstLevel(taxa, subgroups, rows);
  return { passed, children: parts ? ordered(parts) : rows.map((row) => ({ kind: "species", row })) };
}
