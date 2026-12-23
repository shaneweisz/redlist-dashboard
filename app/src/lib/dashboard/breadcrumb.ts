import { getAncestors, SPECIALIST_GROUP_SECTIONS } from "@/lib/taxonomy-utils";
import { matchingRegions } from "@/lib/regions";
import { isFaoCode } from "@/lib/fao-areas";

/**
 * The taxon selection as a path from All species down to what is selected,
 * for the breadcrumb: each crumb is a level the existing navigation can go to.
 */
export type Crumb =
  | { kind: "all" }
  /** A top-level taxon: the selection's display root. */
  | { kind: "taxon"; id: string }
  /** A group under the root: a sub-group node of the taxonomy tree. */
  | { kind: "group"; id: string }
  /** Several taxa or groups at once: a place, but not one level of the tree. */
  | { kind: "selection"; count: number }
  /** The Specialist Groups table, above one of its groups. */
  | { kind: "specialistGroups" }
  /** The Country view's map, above a place. */
  | { kind: "countries" }
  /** The countries (or ocean areas) the taxon is looked at in: in place of All species. */
  | { kind: "place"; codes: string[] }
  /** The Realm view's table, above a realm. */
  | { kind: "realms" }
  /** The realms the taxon is looked at in (from the Realm view): in place of All species. */
  | { kind: "realm"; realms: string[] }
  /** The Place view's map, above a place picked on it. */
  | { kind: "places" }
  /** The place the taxon is looked at in (picked in the Place view): a circle or a protected area. */
  | { kind: "here"; name: string };

export function breadcrumbPath(
  taxa: Iterable<string>,
  subgroups: Iterable<string>,
  /** A node's ancestors, nearest first (taxonomy-utils' getAncestors). */
  ancestorsOf: (id: string) => string[] = getAncestors,
  /** The countries the taxon is looked at in (a taxon reached from the
   *  Country view), if any: the path then starts at the Country view's map
   *  and the place instead of at All species. */
  place: Iterable<string> | null = null,
  /** The realms the taxon is looked at in (a taxon reached from the Realm
   *  view): the path then starts at the Realm view and the realm. */
  realms: Iterable<string> | null = null,
  /** The name of the place the taxon is looked at in (picked in the Place
   *  view): the path then starts at the Place view and the place. All species
   *  stays as a level: every taxon recorded there. */
  here: string | null = null,
): Crumb[] {
  const top = taxonPath(taxa, subgroups, ancestorsOf);
  if (here) return [{ kind: "places" }, { kind: "here", name: here }, ...(top.length > 1 ? top.slice(1) : top)];
  const picked = realms ? [...realms] : [];
  if (picked.length > 0) return [{ kind: "realms" }, { kind: "realm", realms: picked }, ...top.slice(1)];
  const codes = place ? [...place] : [];
  if (codes.length === 0) return top;
  return [{ kind: "countries" }, { kind: "place", codes }, ...top.slice(1)];
}

/** A place in words: one country's (or ocean area's) name, two names, the
 *  IUCN regions a selection makes up exactly, or how many there are. */
export function placeLabel(codes: string[], nameOf: (code: string) => string): string {
  if (codes.length <= 2) return codes.map(nameOf).sort().join(" & ");
  const regions = matchingRegions(codes);
  if (regions.length > 0 && regions.length <= 2) return regions.join(" & ");
  const areas = codes.filter(isFaoCode).length;
  return `${codes.length} ${areas === 0 ? "countries" : areas === codes.length ? "ocean areas" : "places"}`;
}

function taxonPath(
  taxa: Iterable<string>,
  subgroups: Iterable<string>,
  ancestorsOf: (id: string) => string[],
): Crumb[] {
  const roots = [...taxa];
  const groups = [...subgroups];
  const all: Crumb = { kind: "all" };
  if (roots.length === 0 || roots.includes("all")) return [all];
  if (roots.length > 1) return [all, { kind: "selection", count: roots.length }];
  const root = roots[0];
  const path: Crumb[] = [all, { kind: "taxon", id: root }];
  if (groups.length === 0) return path;
  if (groups.length > 1) return [...path, { kind: "selection", count: groups.length }];
  const ancestors = ancestorsOf(groups[0]);
  // A Specialist Group is a group of the Specialist Groups table, not a
  // level of its taxon's tree (it sits under a section of that table, under
  // All Species): its way up is that table.
  if (SPECIALIST_GROUP_SECTIONS.includes(ancestors[0] ?? "")) {
    return [{ kind: "specialistGroups" }, { kind: "group", id: groups[0] }];
  }
  const upToRoot = ancestors.indexOf(root);
  // Only the levels between the root and the group: what sits above the root
  // (a virtual parent) is not somewhere the dashboard can go.
  const between = (upToRoot >= 0 ? ancestors.slice(0, upToRoot) : ancestors).reverse();
  return [...path, ...between.map((id): Crumb => ({ kind: "group", id })), { kind: "group", id: groups[0] }];
}
