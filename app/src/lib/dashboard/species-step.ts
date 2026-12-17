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

/** A heading's height, in rows: the lump headings are 22 px, a row 45 or 53. */
export const LUMP_HEADING_ROWS = 0.5;

/**
 * Where each page starts, for a list grouped into lumps (`keys`, one per row,
 * a lump's rows together): each lump has a heading over it, and so does a page
 * that starts inside one. A page holds `pageSize` rows' height, headings
 * included, and a lump that fits on a page isn't split across two.
 */
export function lumpPageStarts(keys: readonly string[], pageSize: number, heading = LUMP_HEADING_ROWS): number[] {
  const starts = [0];
  let used = 0;
  for (let i = 0; i < keys.length; i++) {
    const lumpStart = i === 0 || keys[i] !== keys[i - 1];
    if (used > 0) {
      let rows = 1;
      if (lumpStart) while (i + rows < keys.length && keys[i + rows] === keys[i]) rows++;
      if (used + (lumpStart ? heading : 0) + rows > pageSize) { starts.push(i); used = 0; }
    }
    used += 1 + (lumpStart || used === 0 ? heading : 0);
  }
  return starts;
}

/** The page (from 1) holding the `index`-th row, given where each page starts. */
export function pageOfStarts(index: number, starts: readonly number[]): number {
  if (index < 0) return 1;
  let page = 1;
  while (page < starts.length && starts[page] <= index) page++;
  return page;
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
