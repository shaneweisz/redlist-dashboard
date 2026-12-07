/**
 * Pure pieces of the dashboard's species filters (RedListView's
 * matchesFilters), kept here so they can be unit tested. No imports, so safe
 * on either side of the client/server line.
 */

/**
 * The species table's name filter: a case-insensitive substring of the
 * scientific or the common name. The query is lower-cased here, once, rather
 * than by whoever sets it: the header search bar writes `search=Panthera leo`
 * as the name is spelt, and a link can carry any casing, and matching used to
 * wait on the filter box's debounce to lower-case it (or never match, where
 * the box isn't shown).
 */
export function nameSearchPredicate(
  query: string,
): (s: { scientific_name: string; common_name?: string | null }) => boolean {
  const needle = query.toLowerCase();
  if (!needle) return () => true;
  return (s) =>
    s.scientific_name.toLowerCase().includes(needle) ||
    !!s.common_name?.toLowerCase().includes(needle);
}

/** The Years Since Assessed chart's bars, oldest last. */
export const YEAR_RANGES = [
  { range: "<1 year", shortRange: "<1y", minYear: 0 },
  { range: "1-5 years", shortRange: "1-5y", minYear: 1 },
  { range: "5-10 years", shortRange: "5-10y", minYear: 5 },
  { range: "10-20 years", shortRange: "10-20y", minYear: 10 },
  { range: "20+ years", shortRange: ">20y", minYear: 20 },
] as const;

export type YearRange = (typeof YEAR_RANGES)[number]["range"];

/**
 * Which bar a number of years since assessment falls in: each bar runs from
 * its minYear up to, not including, the next one's. The chart's counts and the
 * filter a bar click applies both ask this, so a bar selects what it counts.
 * null for NaN (an unparseable date).
 */
export function yearRangeOf(years: number): YearRange | null {
  if (Number.isNaN(years)) return null;
  let found: YearRange = YEAR_RANGES[0].range;
  for (const r of YEAR_RANGES) if (years >= r.minYear) found = r.range;
  return found;
}
