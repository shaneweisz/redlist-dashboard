/**
 * The "# Described Species" popover's per-name breakdown: for one name in a
 * node's filter (an order in Small Mammal SG, say), how many species CoL
 * describes, how many of them are Not Evaluated, and how many species the Red
 * List assesses under that name. Shared between scripts/sync/precomputed/summaries.ts
 * (build time, the static tree) and live-breakdown.ts (request time, dynamic
 * taxonomic-drilldown nodes), so the two can't drift apart.
 *
 * How CoL holds each assessed species is not here: that is the link's
 * match_case, shown by the Catalogue of Life match card on the species list.
 */
import type { DuckDBConnection } from "@duckdb/node-api";
import { filterToSql, type NodeFilter } from "@/lib/taxonomy-sql";

export interface BreakdownEntry {
  name: string;
  /** CoL's described species under this name. */
  count: number;
  /** Of those, the ones no assessed species counts (the Not Evaluated list). */
  neCount: number;
  /** The Red List's assessed species under this name, by its own classification. */
  trueAssessed: number;
}

export interface BreakdownQueryContext {
  conn: DuckDBConnection;
  speciesGlob: string;
  assessedPath: string;
  /** The col_ids an assessed species counts whole (relation is / split into: the NE list's rule);
   *  assessed_cids at build time, ne_assessed_col_ids live. */
  assessedCidsTable: string;
}

export async function computeBreakdownEntry(
  ctx: BreakdownQueryContext,
  name: string,
  narrowed: NodeFilter,
  nodeId: string | undefined,
): Promise<BreakdownEntry> {
  const { conn, speciesGlob, assessedPath, assessedCidsTable } = ctx;
  const bRows = await (await conn.run(`
    SELECT count(*) FILTER (described) AS n,
           count(*) FILTER (described AND col_id NOT IN (SELECT col_id FROM ${assessedCidsTable})) AS ne
    FROM read_parquet('${speciesGlob}', hive_partitioning=true)
    WHERE ${filterToSql(narrowed, nodeId)}`)).getRowObjects();
  // Without nodeId: a CoL species-name override (Bison) only makes sense for
  // CoL-sourced rows, and assessed.parquet keeps the Red List's own names.
  const trueRows = await (await conn.run(`
    SELECT count(*) AS n FROM read_parquet('${assessedPath}') WHERE ${filterToSql(narrowed)}`)).getRowObjects();
  return { name, count: Number(bRows[0].n), neCount: Number(bRows[0].ne), trueAssessed: Number(trueRows[0].n) };
}
