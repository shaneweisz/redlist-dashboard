/**
 * rank_aliases: one row per class or order name IUCN and CoL spell differently
 * (taxonomy-sql.ts says why each is there), so the SQL stages match a remit naming
 * one by the other too. The remits themselves are seeds of the dbt project
 * (dbt/seeds/specialist_group_rules.csv); these aliases stay in the app's
 * taxonomy-sql.ts, which the live drill-downs share.
 *
 * Columns:
 *   rank                   'class' or 'order'
 *   name, alias            a remit naming `name` also holds species filed under `alias`
 */
import { COL_CLASS_ALIASES, COL_ORDER_ALIASES } from "../../../src/lib/taxonomy-sql";
import { lit, openDuckDB } from "../sql";
import { output } from "../paths";

export async function buildRankAliases(out: string): Promise<void> {
  const conn = await openDuckDB();
  const aliases = [
    ...Object.entries(COL_CLASS_ALIASES).flatMap(([name, as]) => as.map((a) => ["class", name, a])),
    ...Object.entries(COL_ORDER_ALIASES).flatMap(([name, as]) => as.map((a) => ["order", name, a])),
  ];
  await conn.run(`COPY (SELECT * FROM (VALUES ${aliases.map((r) => `(${r.map((x) => lit(x.toLowerCase())).join(", ")})`).join(", ")})
      t(rank, name, alias) ORDER BY ALL)
    TO ${lit(output(out))} (FORMAT parquet)`);
  console.log(`   ${aliases.length} rank aliases`);
}
