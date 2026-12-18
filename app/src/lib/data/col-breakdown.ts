/**
 * One row of a group's breakdown by taxon (the Remit panel's table): a name
 * its species have at the breakdown's rank, and how many are under it. Counted
 * by scripts/sync/precomputed/summaries.ts's attachColCounts.
 */
export interface BreakdownEntry {
  name: string;
  /** CoL's described species under this name. */
  count: number;
  /** Of those, the ones no assessed species counts (the Not Evaluated list). */
  neCount: number;
  /** The Red List's assessed species under this name, by its own classification. */
  trueAssessed: number;
}
