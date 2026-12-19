/** What the described lists' builders share (link/list-species.ts). */
import type { DuckDBConnection } from "@duckdb/node-api";
import { parquet } from "../../paths";
import { lit } from "../../sql";

export const inList = (groups: string[]) => groups.length ? groups.map(lit).join(", ") : "NULL";

/** col_acc: CoL's accepted species of the groups, by name; a name two of them hold is no one's. */
export async function buildColAcc(conn: DuckDBConnection, taxa: string, groups: string[]): Promise<void> {
  await conn.run(`CREATE TEMP TABLE col_acc AS
    SELECT scientific_name AS name, taxon_group, any_value(col_id) AS col_id
    FROM ${parquet(taxa)} WHERE rank = 'species' AND status IN ('accepted', 'provisionally accepted')
      AND taxon_group IN (${inList(groups)})
    GROUP BY 1, 2 HAVING count(*) = 1`);
}

/**
 * A list's species → CoL, step by step, into `table` (id, col_id, how), for
 * GBIF records only: each step for the species no earlier step matched, each
 * giving one CoL species (two candidates in a step, it moves on); a CoL
 * species goes to the earliest step's species, and to no one when two claim
 * it in one step. `steps`: [how, a SELECT of (id, col_id)].
 */
export async function matchListToCol(conn: DuckDBConnection, table: string, steps: [string, string][]): Promise<void> {
  await conn.run(`CREATE TEMP TABLE ${table} (id VARCHAR, col_id VARCHAR, how VARCHAR)`);
  for (const [how, sql] of steps) {
    await conn.run(`INSERT INTO ${table}
      SELECT id, col_id, ${lit(how)} FROM (
        SELECT id, min(col_id) AS col_id FROM (${sql}) c
        WHERE id NOT IN (SELECT id FROM ${table}) GROUP BY id HAVING count(DISTINCT col_id) = 1)
      WHERE col_id NOT IN (SELECT col_id FROM ${table})
      QUALIFY count(*) OVER (PARTITION BY col_id) = 1`);
  }
}

/**
 * counted_whole: the CoL species an assessment counts whole, by relation. An
 * unassessed list species on one an assessment counts as split into it keeps
 * it (its own records; the group's record totals leave them out,
 * precomputed/summaries.ts); one on an assessment's own CoL species ('is') is
 * a doubtful match, and keeps no CoL species.
 */
export async function buildCountedWhole(conn: DuckDBConnection, link: string): Promise<void> {
  await conn.run(`CREATE TEMP TABLE IF NOT EXISTS counted_whole AS
    SELECT l.col_species_id AS col_id, bool_or(l.relation = 'is') AS is_assessed
    FROM ${parquet(link)} l JOIN rl r ON r.sis = l.sis_taxon_id
    WHERE l.relation IN ('is', 'split into') AND l.col_species_id IS NOT NULL GROUP BY 1`);
}
