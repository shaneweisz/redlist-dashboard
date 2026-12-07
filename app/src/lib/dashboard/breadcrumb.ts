import { getAncestors } from "@/lib/taxonomy-utils";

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
  | { kind: "selection"; count: number };

export function breadcrumbPath(
  taxa: Iterable<string>,
  subgroups: Iterable<string>,
  /** A node's ancestors, nearest first (taxonomy-utils' getAncestors). */
  ancestorsOf: (id: string) => string[] = getAncestors,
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
  const upToRoot = ancestors.indexOf(root);
  // Only the levels between the root and the group: what sits above the root
  // (a virtual parent) is not somewhere the dashboard can go.
  const between = (upToRoot >= 0 ? ancestors.slice(0, upToRoot) : ancestors).reverse();
  return [...path, ...between.map((id): Crumb => ({ kind: "group", id })), { kind: "group", id: groups[0] }];
}
