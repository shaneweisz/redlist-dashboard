/**
 * Assessed species and how many need updating, per realm: the Realm view's
 * table. One definition for both places it's computed, the sync
 * (summaries/realm-stats.json, scripts/sync/precomputed/summaries.ts) and the
 * live fallback for a sync that predates that file (getRealmStats), so the two
 * can't drift. A species in two realms counts in both, so the rows don't sum
 * to the whole (`all`, every assessed species, is returned beside them).
 */
import { REALMS, type Realm } from "@/lib/realms";
import { sqlLit } from "@/lib/taxonomy-sql";

/**
 * Per realm: assessed species, how many are outdated, and, for a realm whose %
 * assessed is shown for all its groups (REALM_PERCENT_GROUPS: Marine), its
 * unassessed species by CoL's environment.
 */
export type RealmStats = Record<Realm | "all", { species: number; outdated: number; unassessed?: number }>;

/** Species in any of these realms (the `systems` column, ';'-separated), or null for none. */
export function realmsWhere(realms: readonly Realm[]): string | null {
  if (realms.length === 0) return null;
  return `list_has_any(string_split(coalesce(systems, ''), ';'), [${realms.map(sqlLit).join(", ")}])`;
}

const KEYS = ["all", ...REALMS] as const;

/** One row of counts over `source` (assessed species); `outdated` is the outdated predicate. */
export function realmStatsSql(source: string, outdated: string): string {
  const cols = KEYS.map((k) => {
    const where = k === "all" ? "TRUE" : realmsWhere([k])!;
    return `count(*) FILTER (${where})::INT AS "${k}", count(*) FILTER ((${where}) AND ${outdated})::INT AS "${k}_outdated"`;
  });
  return `SELECT ${cols.join(", ")} FROM ${source}`;
}

/** realmStatsSql's row, shaped. */
export function realmStatsFromRow(row: Record<string, unknown> | undefined): RealmStats {
  return Object.fromEntries(KEYS.map((k) => [k, { species: Number(row?.[k] ?? 0), outdated: Number(row?.[`${k}_outdated`] ?? 0) }])) as RealmStats;
}

/**
 * Unassessed (Not Evaluated) described species in any of these realms, by the
 * realms CoL's environment gives them (species/'s `systems`), grouped by
 * `groupBy`: what a realm's % assessed is counted against, beside its assessed
 * species (by IUCN's realm). `species` is species/ as a table expression,
 * `assessedCids` the CoL species an assessed species counts whole (the NE
 * rule: ne.sql, ne_assessed_col_ids), `where` narrows to a node.
 */
export function realmUnassessedSql(opts: { species: string; assessedCids: string; realms: readonly Realm[]; groupBy: string; where?: string }): string {
  return `SELECT ${opts.groupBy} AS k, count(*)::INT AS n FROM ${opts.species}
    WHERE described AND col_id NOT IN (SELECT col_id FROM ${opts.assessedCids})
      AND ${realmsWhere(opts.realms) ?? "FALSE"}${opts.where ? ` AND (${opts.where})` : ""}
    GROUP BY 1`;
}
