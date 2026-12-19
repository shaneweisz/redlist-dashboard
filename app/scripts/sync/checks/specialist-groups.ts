/**
 * Does specialist_group_species agree with the remits as taxonomy-sql.ts applies
 * them? The sync reads each species' group from the table (`specialist_group` on
 * assessed and species/), and the app's own filters (a group's species list,
 * the tree) apply the remit again, so the two must hold the same species, group
 * by group, or a group's list wouldn't match its counts.
 *
 * A remit is written against the Red List's classification, so an assessed
 * species is read here by its Red List class, order and family (redlist_*),
 * not the list's it is filed under in the tree.
 *
 * taxonomy-sql.ts's filter for a group: its remit less what claiming groups in its
 * section hold (childFilterSql), or a CoL name its override holds (filterToSql
 * with the group's id).
 */
import type { DuckDBConnection } from "@duckdb/node-api";
import { NODE_INDEX, PARENT_INDEX, isSpecialistGroup } from "../../../src/lib/taxonomy-utils";
import { filterToSql, childFilterSql } from "../../../src/lib/taxonomy-sql";
import { COL_SPECIES_NAME_OVERRIDES } from "../../../src/config/col-described-overrides";
import { parquet, type Tables } from "../paths";
import { rows } from "../sql";

/** One line per group and kind of species where the two disagree. */
export async function specialistGroupMismatches(conn: DuckDBConnection, T: Pick<Tables, "assessed" | "species" | "specialistGroupSpecies">): Promise<string[]> {
  await conn.run(`CREATE OR REPLACE TEMP TABLE tm AS SELECT * FROM ${parquet(T.specialistGroupSpecies)}`);
  await conn.run(`CREATE OR REPLACE TEMP TABLE tm_assessed AS
    SELECT * REPLACE (redlist_class AS class_name, redlist_order AS order_name, redlist_family AS family, lower(split_part(scientific_name, ' ', 1)) AS genus) FROM ${parquet(T.assessed)}`);
  await conn.run(`CREATE OR REPLACE TEMP TABLE tm_species AS SELECT * FROM ${parquet(T.species)}`);
  const out: string[] = [];
  for (const [id, node] of NODE_INDEX) {
    if (!isSpecialistGroup(id)) continue;
    const siblings = NODE_INDEX.get(PARENT_INDEX.get(id)!)!.children!;
    const app = `(${childFilterSql(siblings, siblings.indexOf(node))})${COL_SPECIES_NAME_OVERRIDES[id] ? ` OR (${filterToSql(node.filter, id)})` : ""}`;
    for (const [label, table, key, col] of [["assessed", "tm_assessed", "id", "sis_taxon_id"], ["species/", "tm_species", "row_key", "row_key"]]) {
      const [r] = await rows<{ app_only: number; table_only: number }>(conn, `
        WITH app AS (SELECT ${key} AS k FROM ${table} WHERE ${app}),
             tm AS (SELECT ${col} AS k FROM tm WHERE group_id = '${id}' AND ${col} IS NOT NULL)
        SELECT (SELECT count(*) FROM (SELECT k FROM app EXCEPT SELECT k FROM tm))::INT AS app_only,
               (SELECT count(*) FROM (SELECT k FROM tm EXCEPT SELECT k FROM app))::INT AS table_only`);
      if (r.app_only || r.table_only) out.push(`${id} (${label}): ${r.app_only} only in the app's filter, ${r.table_only} only in specialist_group_species`);
    }
  }
  return out;
}
