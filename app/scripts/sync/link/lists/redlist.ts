/**
 * The Red List's own birds as a described list (link/list-species.ts): every
 * assessed species is the list, with the CoL species its link names (once).
 * Reads the temp table rl (list-species.ts).
 */

import type { DuckDBConnection } from "@duckdb/node-api";
import { parquet } from "../../paths";
import { lit, rows } from "../../sql";

const inList = (groups: string[]) => groups.length ? groups.map(lit).join(", ") : "NULL";

/** The rows of the groups whose list is the Red List's: their SELECT, and how many per group. */
export async function buildRedlist(conn: DuckDBConnection, groups: string[], taxa: string): Promise<{ species: string[]; summary: Record<string, number> }> {
  const species: string[] = [];
  // The Red List is the list: each assessed species, with the CoL species its link names (once).
  await conn.run(`CREATE TEMP TABLE redlist_rows AS
    SELECT 'redlist' AS list, r.sis::VARCHAR AS list_id,
           CASE WHEN r.col_is IS NOT NULL AND count(*) OVER (PARTITION BY r.col_is) = 1 THEN 'col-' || r.col_is ELSE 'sis-' || r.sis END AS row_key,
           CASE WHEN count(*) OVER (PARTITION BY r.col_is) = 1 THEN r.col_is END AS col_id,
           CASE WHEN r.col_is IS NOT NULL AND count(*) OVER (PARTITION BY r.col_is) = 1 THEN 'red list match' END AS col_match,
           r.sis AS sis_taxon_id, 'same name' AS redlist_match, NULL::VARCHAR AS split_from, NULL::VARCHAR AS doubts,
           r.name AS scientific_name, coalesce(t.authorship, r.authority) AS authorship, t.described_year,
           r.kingdom, r.phylum, r.class_name, r.order_name, r.family, lower(split_part(r.name, ' ', 1)) AS genus,
           r.category IN ('EX', 'EW') AS extinct, t.systems, r.taxon_group, TRUE AS described
    FROM rl r LEFT JOIN ${parquet(taxa)} t ON t.col_id = r.col_is
    WHERE r.taxon_group IN (${inList(groups)})`);
  species.push("SELECT * FROM redlist_rows");
  const summary: Record<string, number> = Object.fromEntries((await rows<{ g: string; n: number }>(conn,
    `SELECT taxon_group AS g, count(*)::INTEGER AS n FROM redlist_rows GROUP BY 1 ORDER BY 1`)).map((r) => [r.g, r.n]));
  return { species, summary };
}
