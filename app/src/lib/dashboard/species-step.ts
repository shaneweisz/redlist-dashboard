import { DEFAULT_DETAIL_TAB } from "@/lib/filter-params";
import { hasLinks } from "@/config/assessment-links";

/** Stepping through the current species list from the one that is open. */

export interface SpeciesStep {
  /** Position of the open species in the list; -1 when it is not in it. */
  index: number;
  previous: string | null;
  next: string | null;
}

export function speciesStep(list: readonly { species_key: string }[], key: string | null): SpeciesStep {
  const index = key == null ? -1 : list.findIndex((s) => s.species_key === key);
  if (index < 0) return { index: -1, previous: null, next: null };
  return {
    index,
    previous: index > 0 ? list[index - 1].species_key : null,
    next: index < list.length - 1 ? list[index + 1].species_key : null,
  };
}

/** The table page (from 1) holding the list's `index`-th species. */
export function pageOfIndex(index: number, pageSize: number): number {
  return index < 0 || pageSize <= 0 ? 1 : Math.floor(index / pageSize) + 1;
}

/**
 * The tab a species stepped to opens on: the one open now, so a run through
 * the list reads the same tab of each, unless that species hasn't it (the Red
 * List tab for one awaiting assessment, Suggested Experts for an assessed one,
 * Literature for an assessment with no date, Links outside the groups that
 * have it), then the first (Taxonomy).
 */
export function tabForStep<T extends string>(tab: T, s: { category: string; assessment_date?: string | null; taxon_group?: string | null }): T | typeof DEFAULT_DETAIL_TAB {
  const ne = s.category === "NE";
  if (tab === "redlist" && ne) return DEFAULT_DETAIL_TAB;
  if (tab === "candidates" && !ne) return DEFAULT_DETAIL_TAB;
  if (tab === "literature" && !ne && !s.assessment_date) return DEFAULT_DETAIL_TAB;
  if (tab === "links" && !hasLinks(s.taxon_group)) return DEFAULT_DETAIL_TAB;
  return tab;
}
