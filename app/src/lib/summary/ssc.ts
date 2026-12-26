import { TAXONOMY_VIEWS } from "@/config/taxonomy-views";
import { findNode } from "@/lib/taxonomy-utils";
import type { FlatRow, FlatSection, SubGroupSummary } from "./types";

// SSC groups mode — one section per taxon that has an SSC pilot built out.
// Add an entry here (nodeId, parentTaxon, title, catch-all id) when a new
// taxon's SSC groups are added.
// catchAllId: the section's residual "everything else" group, pinned last.
// Reptiles has none: every reptile group, the Lizard and Tuatara RLA included,
// is defined by its own families or genera.
export const SSC_SECTIONS: { nodeId: string; parentTaxon: string; title: string; catchAllId?: string }[] = [
  { nodeId: "ssc-groups", parentTaxon: "mammals", title: "MAMMAL SPECIALIST GROUPS", catchAllId: "ssc-other-mammals" },
  { nodeId: "ssc-bird-groups", parentTaxon: "birds", title: "BIRD SPECIALIST GROUPS", catchAllId: "ssc-other-birds" },
  { nodeId: "ssc-reptile-groups", parentTaxon: "reptiles", title: "REPTILE SPECIALIST GROUPS" },
  { nodeId: "ssc-amphibian-groups", parentTaxon: "amphibians", title: "AMPHIBIAN SPECIALIST GROUPS" },
  { nodeId: "ssc-fish-groups", parentTaxon: "fishes", title: "FISH SPECIALIST GROUPS", catchAllId: "ssc-other-fish" },
  { nodeId: "ssc-invertebrate-groups", parentTaxon: "invertebrates", title: "INVERTEBRATE SPECIALIST GROUPS", catchAllId: "ssc-other-invertebrates" },
  { nodeId: "ssc-plant-groups", parentTaxon: "plantae", title: "PLANT SPECIALIST GROUPS", catchAllId: "ssc-other-plants" },
  { nodeId: "ssc-fungi-groups", parentTaxon: "fungi", title: "FUNGI SPECIALIST GROUPS", catchAllId: "ssc-other-fungi" },
];

/** An SSC wrapper node: display-only, kept outside the real tree. */
export const isSscSectionNode = (id: string) => SSC_SECTIONS.some((s) => s.nodeId === id);

/** The Specialist Group view's one request, for all its sections (also what usePrefetchViews warms). */
export function sscGroupsUrl(scopeQs = ""): string {
  const nodeIds = SSC_SECTIONS.map((section) => section.nodeId).join(",");
  return `/api/redlist/taxa-subgroups?nodeIds=${nodeIds}${scopeQs ? `&${scopeQs}` : ""}`;
}

/** An SSC section's title as a row's name: "MAMMAL SPECIALIST GROUPS" → "Mammal Specialist Groups". */
export const sectionLabel = (title: string) => title.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

/** A group's name in a list headed "Specialist Group": "Bat Specialist Group" → "Bat". */
export const shortGroupName = (name: string) => name.replace(/ Specialist Group$/, "").replace(/ Red List Authority$/, " RLA");

export type SscGroupsResponse = { subgroupsByNode?: Record<string, SubGroupSummary[]> } | null;

/**
 * The Specialist Group view's sections from its one response: a section per
 * taxon whose groups came back, each group a flat row.
 *
 * By name: a group's members look for their own. (The directory can also list
 * them most assessed first: directoryRows.) The remainder/catch-all row is
 * pinned to the bottom — it reads as an appendix, not one of the named groups.
 */
export function sscSectionsFrom(data: SscGroupsResponse): FlatSection[] {
  return SSC_SECTIONS.flatMap((section): FlatSection[] => {
    const subgroups = data?.subgroupsByNode?.[section.nodeId];
    if (!subgroups) return [];
    const rows: FlatRow[] = subgroups.map((sg: SubGroupSummary) => ({
      group: sg.id,
      name: sg.name,
      estimatedDescribed: sg.estimatedDescribed,
      totalAssessed: sg.totalAssessed,
      percentAssessed: sg.estimatedDescribed > 0 ? (sg.totalAssessed / sg.estimatedDescribed) * 100 : 0,
      outdated: sg.outdated,
      percentOutdated: sg.totalAssessed > 0 ? (sg.outdated / sg.totalAssessed) * 100 : 0,
      byCategory: sg.byCategory,
      gbifNeSpeciesCount: sg.gbifNeSpeciesCount,
      gbifNeSpecies: sg.gbifNeSpecies,
      colDescribed: sg.colDescribed,
      colNe: sg.colNe,
      colBreakdown: sg.colBreakdown,
      colBreakdownRank: sg.colBreakdownRank,
      colBreakdownRest: sg.colBreakdownRest,
      parentTaxon: section.parentTaxon,
    }));
    rows.sort((a, b) => {
      if (a.group === section.catchAllId) return 1;
      if (b.group === section.catchAllId) return -1;
      return a.name.localeCompare(b.name);
    });
    return [{ title: section.title, rows, catchAllId: section.catchAllId }];
  });
}

/**
 * Sections narrowed to a free-text query. Matching a SECTION title, or its
 * taxon's name, keeps that whole section (typing "invertebrates" shows every invertebrate group), while
 * matching row names keeps just those rows; a section left with no rows drops
 * out entirely rather than rendering a header with nothing under it. An empty
 * query gives the sections back as they are.
 */
export function filterSections(sections: FlatSection[], query: string): FlatSection[] {
  const q = query.trim().toLowerCase();
  if (!q) return sections;
  return sections.flatMap((section) => {
    const taxon = findNode(section.rows[0]?.parentTaxon ?? "")?.name ?? "";
    if (section.title.toLowerCase().includes(q) || taxon.toLowerCase().includes(q)) return [section];
    const rows = section.rows.filter((r) => r.name.toLowerCase().includes(q));
    return rows.length ? [{ ...section, rows }] : [];
  });
}

/** How many of the rows are Specialist Groups, the catch-alls aside. */
export const countNamedGroups = (sections: FlatSection[]) =>
  sections.reduce((n, s) => n + s.rows.filter((r) => r.group !== s.catchAllId).length, 0);

/** A section as the directory lists it: its groups A to Z (as they come) or most assessed first, and its catch-all apart. */
export function directoryRows(section: FlatSection, byAssessed: boolean): { groups: FlatRow[]; catchAll: FlatRow | undefined } {
  const groups = section.rows.filter((r) => r.group !== section.catchAllId);
  if (byAssessed) groups.sort((a, b) => b.totalAssessed - a.totalAssessed);
  return { groups, catchAll: section.rows.find((r) => r.group === section.catchAllId) };
}

export const countRows = (sections: FlatSection[] | null) => sections?.reduce((n, s) => n + s.rows.length, 0) ?? 0;

/**
 * Where a Table 1a row's click goes when it isn't a view root: the tree node
 * under a virtual root (e.g. molluscs → invertebrates). `group` is a tree node
 * id. Aggregating parent rows (e.g. "insecta", which spans 8 order taxon
 * groups) match a child by node id; single-group rows match by taxon group.
 */
export function table1aTarget(group: string): { rootId: string; childId: string } | null {
  const stripPrefix = (id: string) => id.replace(/^(inv-|pl-|fu-)/, "");
  for (const rootId of TAXONOMY_VIEWS.default.roots) {
    const rootNode = findNode(rootId);
    const matchingChild =
      rootNode?.children?.find((c) => stripPrefix(c.id) === group)
      ?? rootNode?.children?.find((c) =>
        c.filter.taxonGroups.length === 1 && c.filter.taxonGroups[0] === group
      )
      ?? rootNode?.children?.find((c) =>
        c.filter.taxonGroups.includes(group)
      );
    if (matchingChild) return { rootId, childId: matchingChild.id };
  }
  return null;
}

/**
 * What a flat row's click opens, for the triage preview: an SSC group's own
 * node, a view root, or Table 1a's tree node.
 */
export function flatRowTargetId(group: string, sscMode: boolean): string | null {
  return sscMode || TAXONOMY_VIEWS.default.roots.includes(group) ? group : table1aTarget(group)?.childId ?? null;
}

/** Whether a Table 1a row is one of the Taxa view's own rows (mammals, birds, …). */
export const isViewRoot = (group: string) => TAXONOMY_VIEWS.default.roots.includes(group);
