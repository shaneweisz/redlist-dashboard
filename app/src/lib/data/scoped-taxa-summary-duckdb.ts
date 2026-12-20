/**
 * Scope-narrowed taxa-summary / node-children-summary, computed LIVE via DuckDB
 * instead of precomputed at sync time (contrast with taxa-summary.json /
 * table1a-children-summaries.json / ssc-group-children-summaries.json, read by species-store.ts).
 *
 * A "scope" here is a WHERE fragment narrowing assessed.parquet to some slice of
 * species that the precomputed artifacts don't cover: currently a set of countries
 * (Country View), stored as a semicolon-joined varchar column on assessed.parquet.
 *
 * Precomputing one file per scope was rejected for countries (~150-200 of them): it
 * would multiply scripts/sync/precomputed/summaries.ts's runtime ~200x, add a staleness
 * window, and can't compose with other simultaneous filters. Instead this queries the
 * same assessed.parquet species-duckdb.ts already serves /api/redlist/species from,
 * adding the scope predicate to the node's own (staticNodeSql) — computed
 * only for the specific scope + node actually requested, not the whole tree upfront.
 *
 * Deliberately omits GBIF (the gbif totals are zeroes) and
 * Catalogue of Life (col_described, col_ne) fields entirely — neither dataset has a
 * country dimension, so there is no valid scoped value to report. Callers (the two API routes) must mark
 * their response as scoped so the client knows to hide those columns rather than
 * render a misleading 0/undefined.
 */
import { getConn, assessedSource, parquetUri, speciesHasNativeCountries, speciesHasSystems } from "./species-duckdb";
import { hasNativeRange } from "@/config/described-lists";
import { getTaxaSummary, getPrecomputedRealmSummary, type TaxaSummaryRow, type NodeSummary } from "./species-store";
import { NODE_INDEX, getTaxonGroupsForNode, staticNodeSql } from "@/lib/taxonomy-utils";
import { realmRowIds } from "@/lib/realm-percent";
import { sqlLit } from "@/lib/taxonomy-sql";
import { outdatedCutoffDate } from "@/lib/outdated";
import { getDataSyncDate } from "@/lib/data-sync-date";
import { faoAreaNumber } from "@/lib/fao-areas";
import type { Realm } from "@/lib/realms";
import { realmsWhere, realmStatsSql, realmStatsFromRow, realmUnassessedSql, realmGroupSums, type RealmStats } from "./realm-stats";
import { filterToSql } from "@/lib/taxonomy-sql";
import { isSpecialistGroup } from "@/lib/taxonomy-utils";

export { realmsWhere };

// list_contains needs an exact-case match; countries are stored upper-case 2-letter
// codes (same convention as the countries= URL filter elsewhere in the app). Exported
// for unit tests (the DuckDB query itself is verified manually against live data —
// see the scoped-taxa-summary-duckdb.test.ts file comment).
// An FAO major fishing area is a place code too (FAO27, lib/fao-areas.ts), held
// in its own column.
export function countryWhere(cc: string): string {
  const fao = faoAreaNumber(cc);
  if (fao) return `list_contains(string_split(coalesce(fao_areas, ''), ';'), '${fao}')`;
  return `list_contains(string_split(coalesce(countries, ''), ';'), ${sqlLit(cc.toUpperCase())})`;
}

// One or more country codes — a single country, a whole IUCN region, or an
// arbitrary multi-select, all handled identically here: OR'd list_contains
// checks, not a sum of separately-computed per-country totals. This is why
// there's no double-counting risk generalizing from one country to many — each
// species is exactly one row in the underlying table, so count(*)/GROUP BY
// below still counts it once even if it matches several of these codes at
// once (e.g. occurs in both France and Germany within a "Europe" selection).
export function countriesWhere(codes: string[]): string {
  if (codes.length === 0) return "FALSE"; // no countries selected — matches nothing
  return codes.map(countryWhere).join(" OR ");
}

/**
 * The scope predicate for a request: an OR across the selected countries.
 * Returns null when nothing is scoped, which is the signal to callers to use the
 * precomputed global artifacts instead of querying at all.
 */
export function scopeWhere(countries: string[]): string | null {
  return countries.length > 0 ? `(${countriesWhere(countries)})` : null;
}

/**
 * A request's whole live predicate: its places AND its realms, or "TRUE" under
 * a region scope with neither (the region's own table is the narrowing). Null
 * means nothing narrows it: callers read the precomputed global files.
 */
export function liveWhere(countries: string[], realms: readonly Realm[], region: string | null): string | null {
  const parts = [scopeWhere(countries), realmsWhere(realms)].filter((p): p is string => p !== null);
  if (parts.length) return parts.map((p) => `(${p})`).join(" AND ");
  return region ? "TRUE" : null;
}

// DATE, not TIMESTAMP — isOutdated() compares full elapsed time, but assessment_date
// only ever carries day precision, so truncating the cutoff to a date is equivalent
// and avoids a timezone-sensitive TIMESTAMP comparison.
export function outdatedSql(cutoffIso: string): string {
  return `(assessment_date IS NULL OR CAST(assessment_date AS DATE) <= CAST('${cutoffIso}' AS DATE))`;
}

/**
 * Unassessed species in these realms (by CoL's environment), per value of
 * `groupBy` (a species/ column or expression), within `where`: what a realm's
 * % assessed is counted against (realm-stats.ts's realmUnassessedSql). Null
 * when there are no realms or species/ predates the column.
 */
export async function realmUnassessedCounts(realms: readonly Realm[], groupBy: string, where?: string): Promise<Map<string, number> | null> {
  if (realms.length === 0 || !(await speciesHasSystems())) return null;
  const conn = await getConn();
  const rows = (await conn.runAndReadAll(realmUnassessedSql({
    species: `read_parquet('${parquetUri("species/**/*.parquet")}', hive_partitioning=true)`,
    realms, groupBy, where,
  }))).getRowObjects();
  return new Map(rows.map((r) => [String(r.k), Number(r.n)]));
}

/**
 * Per Table 1a group, the unassessed species in any of these realms: read from
 * the sync's summaries/realm-summary.json, or for a sync from before it,
 * counted live (several seconds over R2 when cold). Null with no realms, or
 * when species/ has no realms at all.
 */
export async function realmUnassessedByGroup(realms: readonly Realm[]): Promise<Map<string, number> | null> {
  if (realms.length === 0) return null;
  const pre = getPrecomputedRealmSummary();
  return pre ? realmGroupSums(pre, realms).unassessed : realmUnassessedCounts(realms, "taxon_group");
}

/**
 * Per Table 1a group, the species awaiting assessment that are native to any
 * of these countries: vascular plants, by WCVP's range (species/.native_countries;
 * the Awaiting list's own countries for them). A species native to two of the
 * countries counts once. Null for an ocean area among them (no awaiting
 * species has one), or a species/ from before the column.
 */
export async function nativeAwaitingByGroup(countries: readonly string[]): Promise<Map<string, number> | null> {
  if (countries.length === 0 || !countries.every((c) => /^[A-Z]{2}$/.test(c)) || !(await speciesHasNativeCountries())) return null;
  const conn = await getConn();
  const rows = (await conn.runAndReadAll(
    `SELECT taxon_group AS k, count(*) AS n
     FROM read_parquet('${parquetUri("species/**/*.parquet")}', hive_partitioning=true)
     WHERE awaiting AND list = 'wcvp'
       AND list_has_any(string_split(native_countries, ';'), [${countries.map((c) => `'${c}'`).join(", ")}])
     GROUP BY 1`)).getRowObjects();
  return new Map(rows.map((r) => [String(r.k), Number(r.n)]));
}

/** Whether a node's species are exactly its Table 1a groups' (no class, order or name narrowing). */
function groupsOnly(filter: object): boolean {
  return Object.entries(filter).every(([k, v]) => k === "taxonGroups" || v == null || (Array.isArray(v) && v.length === 0));
}

/**
 * Scoped equivalent of getTaxaSummary() — one row per Table 1a taxon_group,
 * mirroring precomputed/summaries.ts's pass 1 (a group is its whole CSV file, no
 * class/order/etc. filter). Always emits a row for every known group (even an
 * all-zero one) so the route's per-node "available" check doesn't wrongly
 * mark a taxon unavailable just because zero of its species fall in this scope —
 * unlike the global case, "0 species here" is a real, valid scoped answer (no
 * marine mosses; no mammals in Antarctica).
 *
 * `where` is a scope predicate from scopeWhere() — see its doc comment for why
 * this is safe from double-counting however many countries it covers.
 */
export async function getScopedTaxaSummary(where: string, region?: string | null, realmNe?: readonly Realm[]): Promise<TaxaSummaryRow[]> {
  // Under a realm alone, read from the sync's realm-summary.json: no query.
  const pre = realmNe ? getPrecomputedRealmSummary() : null;
  if (realmNe && pre) {
    const { assessed, unassessed } = realmGroupSums(pre, realmNe);
    return getTaxaSummary().map(({ table1a_taxon_group: g }) => {
      const a = assessed.get(g);
      return {
        table1a_taxon_group: g,
        total_assessed: a?.n ?? 0,
        outdated: a?.outdated ?? 0,
        by_category: a ? { ...a.by_category } : {},
        gbif: {
          georeferenced: { species_count: 0, ne_species_count: 0, records: 0, median: null },
          all: { species_count: 0, ne_species_count: 0, records: 0, median: null },
        },
        realm_ne: unassessed.get(g) ?? 0,
      };
    });
  }
  const conn = await getConn();
  const cutoff = outdatedCutoffDate(getDataSyncDate()).toISOString().slice(0, 10);
  // A region scope reads that region's assessments (lib/region-scope.ts).
  const assessedFrom = assessedSource(region);
  const rows = (await conn.runAndReadAll(
    `SELECT taxon_group, iucn_category AS category, count(*) AS n,
            sum(CASE WHEN ${outdatedSql(cutoff)} THEN 1 ELSE 0 END) AS n_outdated
     FROM ${assessedFrom}
     WHERE ${where}
     GROUP BY taxon_group, iucn_category`
  )).getRowObjects();

  const byGroup = new Map<string, TaxaSummaryRow>();
  const allGroupIds = getTaxaSummary().map((r) => r.table1a_taxon_group);
  for (const group of allGroupIds) {
    byGroup.set(group, {
      table1a_taxon_group: group,
      total_assessed: 0,
      outdated: 0,
      by_category: {},
      gbif: {
        georeferenced: { species_count: 0, ne_species_count: 0, records: 0, median: null },
        all: { species_count: 0, ne_species_count: 0, records: 0, median: null },
      },
    });
  }
  for (const r of rows) {
    const group = String(r.taxon_group);
    const row = byGroup.get(group);
    if (!row) continue; // taxon_group not in the current taxa-summary — ignore (shouldn't happen)
    const n = Number(r.n);
    const cat = (r.category as string) || "DD";
    row.total_assessed += n;
    row.outdated += Number(r.n_outdated);
    row.by_category[cat] = (row.by_category[cat] ?? 0) + n;
  }
  // Under a realm alone: each group's unassessed species there, for its % assessed.
  const unassessed = realmNe ? await realmUnassessedByGroup(realmNe) : null;
  if (unassessed) for (const row of byGroup.values()) row.realm_ne = unassessed.get(row.table1a_taxon_group) ?? 0;
  return [...byGroup.values()];
}

/**
 * Scoped equivalent of getPrecomputedChildrenSummaries(parentNodeId) — one
 * NodeSummary per child of the given parent, holding the same species the
 * precomputed summaries count (a Specialist Group's from the sync, an IUCN
 * group's by taxon_group: staticNodeSql), computed on demand for just this one
 * parent instead of the whole tree.
 *
 * `where` is a scope predicate — see getScopedTaxaSummary's doc comment.
 */
export async function getScopedChildrenSummaries(where: string, parentNodeId: string, region?: string | null, realmNe?: readonly Realm[],
  /** The countries alone, for the Awaiting count of a child whose species have a native range. */
  placeNe?: readonly string[]): Promise<NodeSummary[]> {
  const parent = NODE_INDEX.get(parentNodeId);
  if (!parent?.children?.length) return [];
  const children = parent.children;
  // Under a realm alone, children that are just Table 1a groups (all of the
  // Taxa view's) are read from the sync's realm-summary.json: no query.
  const pre = realmNe ? getPrecomputedRealmSummary() : null;
  if (realmNe && pre && children.every((c) => !isSpecialistGroup(c.id) && groupsOnly(c.filter))) {
    const { assessed, unassessed } = realmGroupSums(pre, realmNe);
    return children.map((child) => {
      const byCategory: Record<string, number> = {};
      let totalAssessed = 0;
      let outdated = 0;
      for (const g of child.filter.taxonGroups) {
        const a = assessed.get(g);
        if (!a) continue;
        totalAssessed += a.n;
        outdated += a.outdated;
        for (const [cat, n] of Object.entries(a.by_category)) byCategory[cat] = (byCategory[cat] ?? 0) + n;
      }
      return {
        id: child.id,
        name: child.name,
        estimatedDescribed: 0,
        totalAssessed,
        outdated,
        gbifNeSpecies: { georeferenced: 0, all: 0 },
        byCategory,
        realmNe: child.filter.taxonGroups.reduce((n, g) => n + (unassessed.get(g) ?? 0), 0),
      };
    });
  }
  const conn = await getConn();
  const cutoff = outdatedCutoffDate(getDataSyncDate()).toISOString().slice(0, 10);
  // A region scope reads that region's assessments (lib/region-scope.ts).
  const assessedFrom = assessedSource(region);
  // Under a realm alone: each child's unassessed species there, in one pass (a
  // node's children are disjoint). Specialist Groups' remits aren't species/ filters.
  const counted = children.filter((c) => !isSpecialistGroup(c.id));
  // Children that are just Table 1a groups (all of the Taxa view's) are summed
  // from the per-group counts; any others are counted live in one pass.
  let unassessed: Map<string, number> | null = null;
  if (realmNe && counted.length > 0) {
    const byGroup = counted.every((c) => groupsOnly(c.filter)) ? await realmUnassessedByGroup(realmNe) : null;
    unassessed = byGroup
      ? new Map(counted.map((c) => [c.id, c.filter.taxonGroups.reduce((n, g) => n + (byGroup.get(g) ?? 0), 0)]))
      : await realmUnassessedCounts(realmNe,
        `CASE ${counted.map((c) => `WHEN (${filterToSql(c.filter, c.id)}) THEN '${c.id.replace(/'/g, "''")}'`).join(" ")} END`,
        counted.map((c) => `(${filterToSql(c.filter, c.id)})`).join(" OR "));
  }

  // In countries alone: a child that is whole groups with a native range (the vascular plant groups).
  const native = placeNe && counted.some((c) => groupsOnly(c.filter) && hasNativeRange(c.filter.taxonGroups))
    ? await nativeAwaitingByGroup(placeNe) : null;

  const summaries: NodeSummary[] = [];
  for (const child of children) {
    const childWhere = staticNodeSql(child.id);
    const rows = (await conn.runAndReadAll(
      `SELECT iucn_category AS category, count(*) AS n,
              sum(CASE WHEN ${outdatedSql(cutoff)} THEN 1 ELSE 0 END) AS n_outdated
       FROM ${assessedFrom}
       WHERE (${childWhere}) AND (${where})
       GROUP BY iucn_category`
    )).getRowObjects();

    let totalAssessed = 0;
    let outdated = 0;
    const byCategory: Record<string, number> = {};
    for (const r of rows) {
      const n = Number(r.n);
      totalAssessed += n;
      outdated += Number(r.n_outdated);
      const cat = r.category as string | null;
      if (cat) byCategory[cat] = (byCategory[cat] ?? 0) + n;
    }
    // estimatedDescribed/gbifNeSpeciesCount: no valid scoped value (see file
    // doc comment) — 0 here, not undefined, since NodeSummary requires a number;
    // callers must consult the response's `scoped` flag to know to hide them.
    const placeNe = native && !isSpecialistGroup(child.id) && groupsOnly(child.filter) && hasNativeRange(child.filter.taxonGroups)
      ? child.filter.taxonGroups.reduce((n, g) => n + (native.get(g) ?? 0), 0) : undefined;
    summaries.push({
      id: child.id,
      name: child.name,
      estimatedDescribed: 0,
      totalAssessed,
      outdated,
      gbifNeSpecies: { georeferenced: 0, all: 0 },
      byCategory,
      realmNe: unassessed && !isSpecialistGroup(child.id) ? unassessed.get(child.id) ?? 0 : undefined,
      placeNe,
      // Its % assessed in the countries: assessed species native there (IUCN's
      // range, Native and Extant) against those plus the ones awaiting (WCVP's).
      placeDescribed: placeNe == null ? undefined : totalAssessed + placeNe,
    });
  }
  return summaries;
}

/**
 * Live equivalent of country-stats.json for a region scope (lib/region-scope.ts):
 * per country and FAO area, the region's assessed species native there and how many are
 * outdated. A regional assessment lists the species' whole recorded range, so a
 * country outside the region can show a few.
 */
export async function getRegionCountryStats(region: string): Promise<Record<string, { species: number; outdated: number }>> {
  const conn = await getConn();
  const cutoff = outdatedCutoffDate(getDataSyncDate()).toISOString().slice(0, 10);
  const rows = (await conn.runAndReadAll(
    `SELECT code, count(*)::INT AS species, count(*) FILTER (${outdatedSql(cutoff)})::INT AS outdated
     FROM (SELECT unnest(string_split(countries, ';')) AS code, assessment_date FROM ${assessedSource(region)} WHERE countries IS NOT NULL
           UNION ALL
           SELECT 'FAO' || unnest(string_split(fao_areas, ';')), assessment_date FROM ${assessedSource(region)} WHERE fao_areas IS NOT NULL)
     WHERE code NOT IN ('', 'FAO') GROUP BY code ORDER BY species DESC`
  )).getRowObjects();
  return Object.fromEntries(rows.map((r) => [String(r.code), { species: Number(r.species), outdated: Number(r.outdated) }]));
}

/**
 * The Realm view's rows: per realm, its assessed species and how many are
 * outdated. A species in two realms counts in both, so the rows don't sum to
 * the whole (`all`, every assessed species, is returned beside them). Under a
 * region scope, that region's assessments (lib/region-scope.ts).
 */
export async function getRealmStats(region: string | null = null): Promise<RealmStats> {
  const conn = await getConn();
  const cutoff = outdatedCutoffDate(getDataSyncDate()).toISOString().slice(0, 10);
  const rows = (await conn.runAndReadAll(realmStatsSql(assessedSource(region), outdatedSql(cutoff)))).getRowObjects();
  return realmStatsFromRow(rows[0]);
}

/**
 * The Realm view's tree under one realm: its rows (REALM_VIEW_ROWS), each with
 * its species there, assessed and not, for its % assessed. Summed from the realm's
 * Table 1a groups (getScopedTaxaSummary: realm-summary.json, or live for a sync
 * before it); every row is a static node of whole groups. A row with no species
 * there is left out. Under a region scope the rows are that region's assessed
 * species alone, counted live: the unassessed species have no region, so there
 * is no described count or % (as for a sync before CoL's realms).
 */
export async function getRealmRows(realm: Realm, region: string | null = null): Promise<NodeSummary[]> {
  const ids = realmRowIds(realm);
  if (ids.length === 0) return [];
  const byGroup = new Map((await getScopedTaxaSummary(liveWhere([], [realm], region)!, region, region ? undefined : [realm])).map((r) => [r.table1a_taxon_group, r]));
  return ids.flatMap((id): NodeSummary[] => {
    let totalAssessed = 0;
    let outdated = 0;
    // Undefined when the sync has no CoL realms (from before them): then no
    // described count or %, rather than every row reading 100% assessed.
    let realmNe: number | undefined = 0;
    const byCategory: Record<string, number> = {};
    for (const g of getTaxonGroupsForNode(id)) {
      const r = byGroup.get(g);
      if (!r) continue;
      totalAssessed += r.total_assessed;
      outdated += r.outdated;
      realmNe = r.realm_ne == null || realmNe == null ? undefined : realmNe + r.realm_ne;
      for (const [cat, n] of Object.entries(r.by_category)) byCategory[cat] = (byCategory[cat] ?? 0) + n;
    }
    if (totalAssessed + (realmNe ?? 0) === 0) return [];
    return [{
      id, name: NODE_INDEX.get(id)?.name ?? id, estimatedDescribed: 0, totalAssessed, outdated,
      gbifNeSpecies: { georeferenced: 0, all: 0 }, byCategory,
      ...(realmNe == null ? {} : { realmNe, realmDescribed: totalAssessed + realmNe }),
    }];
  });
}
