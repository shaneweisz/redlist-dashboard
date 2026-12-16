import { dashboardHref, type ViewMode } from "@/hooks/useFilterParams";
import { getViewRootForNode } from "@/lib/taxonomy-utils";
import { DEFAULT_DETAIL_TAB, type DetailTabParam } from "@/lib/filter-params";

/** What a link to a species needs from a search result. */
export interface SpeciesHrefTarget {
  species_key: string | null;
  category: string;
  taxon_id: string;
  node_id?: string | null;
}

/**
 * A dashboard URL opening a species in its own pane: in its view (Awaiting
 * for a Not Evaluated species), beside the node it actually sits in, its
 * family where CoL knows one, split into display root and sub-group as the
 * taxa tree would. That puts its lineage on screen, and on the Awaiting side
 * keeps the list loadable: an aggregate like Invertebrates is over the cap (#453).
 */
export function speciesHref(r: SpeciesHrefTarget, tab: DetailTabParam = DEFAULT_DETAIL_TAB): string {
  const viewMode: ViewMode = r.category === "NE" ? "new-assessments" : "reassessments";
  const viewRoot = r.node_id ? getViewRootForNode(r.node_id) : null;
  const subgroup = viewRoot && r.node_id !== viewRoot ? r.node_id : null;
  return dashboardHref({
    viewMode,
    taxa: new Set([viewRoot ?? r.taxon_id]),
    subgroups: new Set(subgroup ? [subgroup] : []),
    species: r.species_key,
    tab,
  });
}
