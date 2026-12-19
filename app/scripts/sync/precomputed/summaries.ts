/**
 * The summary table's numbers, precomputed so the landing page and the static
 * tree need no query:
 *
 *   summaries/taxa-summary.json: one row per Table 1a group: assessed, by
 *     category, outdated, GBIF totals in both record modes, CoL described / NE.
 *   summaries/country-stats.json: per country, assessed species and outdated;
 *     FAO major fishing areas too, keyed FAO<code> (FAO27).
 *   summaries/realm-stats.json: the same per realm (Terrestrial, Freshwater,
 *     Marine) and for all assessed species: the Realm view's table.
 *   summaries/realm-summary.json: assessed (IUCN's realm) and unassessed (CoL's)
 *     species per realm combination and Table 1a group, for the app's realm
 *     taxa table (RealmSummary).
 *   summaries/table1a-children-summaries.json, ssc-group-children-summaries.json:
 *     for every static tree node with children, one summary per child, with its
 *     CoL breakdown (split on the "ssc-" id prefix: Table 1a's rows and the SSC
 *     Specialist Groups are unrelated sources).
 *
 * Every other level of the tree is answered live (live-taxa-children.ts).
 *
 * Built from: lists/assessed, lists/ne, lists/species, assessment_link,
 * taxonomy/taxa, specialist_group_species and the CoL tables; the
 * taxonomy tree (src/config/taxonomy-tree.ts).
 *
 * Decisions:
 *   - Assessed species count in IUCN's group, so Table 1a stays exact; Not
 *     Evaluated species in their CoL group.
 *   - A child's species: an IUCN group's are those of its taxon_group; a
 *     Specialist Group's are its rows in specialist_group_species
 *     (dbt/models/lists/), which the sync's checks confirm agree with the app's
 *     live filter (childFilterSql in taxonomy-sql.ts), so these numbers are the
 *     ones the live views compute.
 *   - Outdated: assessed more than ten years before the sync, or undated.
 *   - "all" isn't summarised: its children mix the top-level taxa with the SSC
 *     wrappers, and nothing reads them as one list.
 *
 * Checks (warnings only): an IUCN class or order with no CoL species under its
 * name, which reads as "0% assessed" until an alias is added.
 */

import * as fs from "fs";
import { type DuckDBConnection } from "@duckdb/node-api";
import { getTaxa } from "../../lib/taxa";
import { NODE_INDEX, hasChildren, isSpecialistGroup } from "../../../src/lib/taxonomy-utils";
import type { TaxonomyNode } from "../../../src/config/taxonomy-tree";
import type { NodeSummary } from "../../../src/lib/data/species-store";
import { DESCRIBED_LISTS } from "../../../src/config/described-lists";
import { outdatedCutoffDate } from "../../../src/lib/outdated";
import { canonicalClassColumnSql, canonicalOrderColumnSql, type NodeFilter } from "../../../src/lib/taxonomy-sql";
import { DYNAMIC_DRILLDOWN_ROOTS, nextDynamicRank } from "../../../src/lib/dynamic-taxon";
import type { BreakdownEntry } from "../../../src/lib/data/col-breakdown";
import type { GbifGroupTotals, GbifRecordMode } from "../../../src/lib/gbif-records";
import { realmStatsFromRow, realmStatsSql, realmAssessedByGroupSql, realmUnassessedByGroupSql, type RealmSummary } from "../../../src/lib/data/realm-stats";
import { REALM_COVERAGE_CHECKED } from "../../../src/lib/realms";
import { lit, openDuckDB } from "../sql";
import { output, parquet } from "../paths";

export interface TaxonSummaryRow {
  table1a_taxon_group: string;
  total_assessed: number;
  outdated: number;
  by_category: Record<string, number>;
  /** GBIF totals for the group, georeferenced records only and all records. */
  gbif: Record<GbifRecordMode, GbifGroupTotals>;
  /** The group's described CoL species, and how many of them IUCN hasn't assessed. */
  col_described?: number;
  col_ne?: number;
}

const MODES: { mode: GbifRecordMode; col: string }[] = [
  { mode: "georeferenced", col: "gbif_georeferenced_records_count" },
  { mode: "all", col: "gbif_all_records_count" },
];

type Rows = Record<string, unknown>[];
const all = async (conn: DuckDBConnection, sql: string): Promise<Rows> => (await conn.runAndReadAll(sql)).getRowObjects();

export async function buildSummaries(
  inputs: { assessed: string; ne: string; species: string; link: string; specialistGroupSpecies: string },
  out: { taxaSummary: string; countryStats: string; realmStats: string; realmSummary: string; table1aChildren: string; sscChildren: string },
): Promise<void> {
  const conn = await openDuckDB();
  const cutoff = outdatedCutoffDate().toISOString().slice(0, 10);
  const outdated = `(assessment_date IS NULL OR CAST(assessment_date AS DATE) <= ${lit(cutoff)}::DATE)`;
  await conn.run(`CREATE TEMP TABLE assessed AS SELECT * FROM ${parquet(inputs.assessed)}`);
  await conn.run(`CREATE TEMP TABLE ne AS SELECT * FROM ${parquet(inputs.ne)}`);
  await conn.run(`CREATE TEMP TABLE membership AS ${membershipSql(inputs)}`);
  // Species GBIF has records for, per group and key: assessed ones in their IUCN
  // group, Not Evaluated ones in their CoL group.
  // An MDD species split off an assessment that counts its CoL species has its
  // records on its own row and in that assessment's count: it counts as a
  // species with records, but its records add to the group's total once.
  await conn.run(`CREATE TEMP TABLE gbif_species AS
    SELECT taxon_group, gbif_species_key AS key, gbif_georeferenced_records_count, gbif_all_records_count, false AS ne, false AS counted_elsewhere FROM assessed
    WHERE gbif_species_key IS NOT NULL AND gbif_all_records_count > 0
    UNION ALL
    SELECT taxon_group, gbif_species_key, gbif_georeferenced_records_count, gbif_all_records_count, true,
           coalesce(col_id IN (SELECT col_species_id FROM ${parquet(inputs.link)} WHERE relation IN ('is', 'split into') AND col_species_id IS NOT NULL), false)
    FROM ne`);

  const taxaSummary = await groupSummaries(conn, inputs, outdated);
  fs.writeFileSync(output(out.taxaSummary), JSON.stringify(taxaSummary, null, 2) + "\n");
  console.log(`   ${taxaSummary.length} groups → ${out.taxaSummary}`);

  const countries: Record<string, { species: number; outdated: number }> = {};
  for (const r of await all(conn, `
    SELECT cc, count(*) AS species, count(*) FILTER (${outdated}) AS outdated
    FROM (SELECT unnest(string_split(countries, ';')) AS cc, assessment_date FROM assessed WHERE countries IS NOT NULL
          UNION ALL
          SELECT 'FAO' || unnest(string_split(fao_areas, ';')), assessment_date FROM assessed WHERE fao_areas IS NOT NULL)
    WHERE cc NOT IN ('', 'FAO') GROUP BY cc ORDER BY species DESC, cc`)) {
    countries[String(r.cc)] = { species: Number(r.species), outdated: Number(r.outdated) };
  }
  fs.writeFileSync(output(out.countryStats), JSON.stringify(countries, null, 2) + "\n");
  console.log(`   ${Object.keys(countries).length} countries and FAO areas → ${out.countryStats}`);

  const realms = realmStatsFromRow((await all(conn, realmStatsSql("assessed", outdated)))[0]);
  const species = `read_parquet(${lit(`${inputs.species}/**/*.parquet`)}, hive_partitioning=true)`;
  await warnOnRealmCoverage(conn, species);
  fs.writeFileSync(output(out.realmStats), JSON.stringify(realms, null, 2) + "\n");
  console.log(`   ${Object.keys(realms).length - 1} realms → ${out.realmStats}`);
  // Each realm combination's species per group, assessed and unassessed, so the
  // app's realm taxa table above the live drill-down is read, not queried.
  const realmSummary: RealmSummary = { assessed: {}, unassessed: {} };
  for (const r of await all(conn, realmAssessedByGroupSql("assessed", outdated))) {
    const g = ((realmSummary.assessed[String(r.systems)] ??= {})[String(r.taxon_group)] ??= { n: 0, outdated: 0, by_category: {} });
    const cat = (r.category as string) || "DD";
    g.n += Number(r.n);
    g.outdated += Number(r.n_outdated);
    g.by_category[cat] = (g.by_category[cat] ?? 0) + Number(r.n);
  }
  for (const r of await all(conn, realmUnassessedByGroupSql(species))) {
    (realmSummary.unassessed[String(r.systems)] ??= {})[String(r.taxon_group)] = Number(r.n);
  }
  fs.writeFileSync(output(out.realmSummary), JSON.stringify(realmSummary) + "\n");
  console.log(`   realm counts by group → ${out.realmSummary}`);

  const children: Record<string, NodeSummary[]> = {};
  const counts = await nodeCounts(conn, outdated);
  for (const [nodeId, node] of NODE_INDEX) {
    if (!hasChildren(nodeId) || nodeId === "all") continue;
    children[nodeId] = node.children!.map((child) => childSummary(child, counts));
  }
  await attachColCounts(conn, children, inputs);

  const table1a: Record<string, NodeSummary[]> = {};
  const ssc: Record<string, NodeSummary[]> = {};
  for (const [nodeId, summaries] of Object.entries(children)) (nodeId.startsWith("ssc-") ? ssc : table1a)[nodeId] = summaries;
  fs.writeFileSync(output(out.table1aChildren), JSON.stringify(table1a, null, 2) + "\n");
  fs.writeFileSync(output(out.sscChildren), JSON.stringify(ssc, null, 2) + "\n");
  console.log(`   children of ${Object.keys(table1a).length} Table 1a and ${Object.keys(ssc).length} SSC nodes`);

  await warnOnAliasDrift(conn, inputs);
}

/** taxa-summary.json's rows, in Table 1a order; a group with nothing assessed is left out. */
async function groupSummaries(conn: DuckDBConnection, inputs: { species: string; link: string }, outdated: string): Promise<TaxonSummaryRow[]> {
  const byGroup = new Map<string, TaxonSummaryRow>();
  for (const r of await all(conn, `
    SELECT taxon_group, coalesce(nullif(iucn_category, ''), 'DD') AS category, count(*) AS n, count(*) FILTER (${outdated}) AS outdated
    FROM assessed GROUP BY ALL ORDER BY taxon_group, n DESC, category`)) {
    const g = String(r.taxon_group);
    const row = byGroup.get(g) ?? { table1a_taxon_group: g, total_assessed: 0, outdated: 0, by_category: {}, gbif: {} as TaxonSummaryRow["gbif"] };
    row.total_assessed += Number(r.n);
    row.outdated += Number(r.outdated);
    row.by_category[String(r.category)] = Number(r.n);
    byGroup.set(g, row);
  }
  // A species counts in a record mode only if it has a record in it.
  for (const { mode, col } of MODES) {
    for (const r of await all(conn, `
      SELECT taxon_group, count(*) AS species_count, count(*) FILTER (ne) AS ne_species_count,
             coalesce(sum(${col}) FILTER (NOT counted_elsewhere), 0)::BIGINT AS records, median(${col}) AS median
      FROM gbif_species WHERE ${col} > 0 GROUP BY taxon_group`)) {
      const row = byGroup.get(String(r.taxon_group));
      if (row) row.gbif[mode] = { species_count: Number(r.species_count), ne_species_count: Number(r.ne_species_count),
        records: Number(r.records), median: r.median == null ? null : Number(r.median) };
    }
  }
  // The group's described species (its described list's: src/config/described-lists.ts), and the ones awaiting a first assessment (the NE list).
  const col = new Map((await all(conn, `
    SELECT taxon_group, count(*) FILTER (described) AS described, count(*) FILTER (awaiting) AS ne
    FROM ${parquet(inputs.species)} GROUP BY taxon_group`)).map((r) => [String(r.taxon_group), r]));
  await checkDescribedSums(conn, inputs.species);
  const rows: TaxonSummaryRow[] = [];
  for (const taxon of getTaxa()) {
    const row = byGroup.get(taxon.id);
    if (!row) continue;
    for (const { mode } of MODES) row.gbif[mode] ??= { species_count: 0, ne_species_count: 0, records: 0, median: null };
    row.col_described = Number(col.get(taxon.id)?.described ?? 0);
    row.col_ne = Number(col.get(taxon.id)?.ne ?? 0);
    rows.push(row);
  }
  return rows;
}

/**
 * # Described adds up from the counts (lib/described-sum.ts): assessed, less
 * the assessments that count no species or are in a lump, plus the lumps'
 * species, plus the extra species one counts whole, plus those awaiting
 * assessment. A group with its own list
 * must add up exactly. Elsewhere a group may be off by the species CoL places
 * in another group than the Red List does (the panel's "placed in another
 * group"), but those only move between groups: across all of them, nothing.
 */
async function checkDescribedSums(conn: DuckDBConnection, species: string): Promise<void> {
  const off = await all(conn, `
    WITH a AS (SELECT taxon_group, count(*) AS n, count(*) FILTER (described_role = 'none') AS none_,
                      count(*) FILTER (described_role = 'lumped') AS lumped, coalesce(sum(described_extra), 0) AS extra,
                      (SELECT count(DISTINCT k) FROM (SELECT unnest(string_split(x.described_lumps, ';')) AS k FROM assessed x WHERE x.taxon_group = o.taxon_group)) AS lumps
               FROM assessed o GROUP BY 1),
         s AS (SELECT taxon_group, count(*) FILTER (described) AS described, count(*) FILTER (awaiting) AS awaiting
               FROM ${parquet(species)} GROUP BY 1)
    SELECT taxon_group, (s.described - (coalesce(a.n, 0) - coalesce(a.none_, 0) - coalesce(a.lumped, 0) + coalesce(a.lumps, 0) + coalesce(a.extra, 0) + s.awaiting))::INTEGER AS diff
    FROM s LEFT JOIN a USING (taxon_group)`);
  const diffs = new Map(off.map((r) => [String(r.taxon_group), Number(r.diff)]));
  const listed = Object.keys(DESCRIBED_LISTS).filter((g) => (diffs.get(g) ?? 0) !== 0);
  if (listed.length) throw new Error(`summaries: # Described doesn't add up for ${listed.map((g) => `${g} (${diffs.get(g)})`).join(", ")}`);
  const net = [...diffs.values()].reduce((t, d) => t + d, 0);
  if (net !== 0) throw new Error(`summaries: # Described's differences don't cancel across groups (net ${net})`);
}

/**
 * Which species each summarised child holds, as (sis_taxon_id, col_id, row_key, node_id):
 * a Specialist Group's from specialist_group_species, an IUCN group's (the
 * children of Invertebrates, Plants and Fungi) by taxon_group.
 */
function membershipSql(inputs: { assessed: string; species: string; specialistGroupSpecies: string }): string {
  const groups: string[] = [];
  for (const [id, node] of NODE_INDEX) {
    if (id === "all" || !hasChildren(id)) continue;
    for (const child of node.children!) {
      if (isSpecialistGroup(child.id)) continue;
      for (const g of child.filter.taxonGroups) groups.push(`(${lit(child.id)}, ${lit(g)})`);
    }
  }
  const byGroup = groups.length === 0 ? "" : `
    UNION ALL SELECT a.id, NULL, NULL, g.node_id FROM ${parquet(inputs.assessed)} a JOIN (VALUES ${groups.join(", ")}) g(node_id, taxon_group) USING (taxon_group)
    UNION ALL SELECT NULL, s.col_id, s.row_key, g.node_id FROM ${parquet(inputs.species)} s JOIN (VALUES ${groups.join(", ")}) g(node_id, taxon_group) USING (taxon_group)`;
  return `SELECT sis_taxon_id, col_id, row_key, group_id AS node_id FROM ${parquet(inputs.specialistGroupSpecies)}${byGroup}`;
}

interface NodeCounts {
  byCategory: Map<string, { category: string | null; n: number; outdated: number }[]>;
  neWithRecords: Map<string, { georeferenced: number; all: number }>;
}

/** Every node's assessed species by category, and its Not Evaluated species with records (membershipSql). */
async function nodeCounts(conn: DuckDBConnection, outdated: string): Promise<NodeCounts> {
  const byCategory: NodeCounts["byCategory"] = new Map();
  for (const r of await all(conn, `
    SELECT m.node_id, a.iucn_category AS category, count(*) AS n, count(*) FILTER (${outdated}) AS outdated
    FROM assessed a JOIN membership m ON m.sis_taxon_id = a.id GROUP BY ALL ORDER BY m.node_id, n DESC, category`)) {
    const id = String(r.node_id);
    if (!byCategory.has(id)) byCategory.set(id, []);
    byCategory.get(id)!.push({ category: r.category == null ? null : String(r.category), n: Number(r.n), outdated: Number(r.outdated) });
  }
  const neWithRecords: NodeCounts["neWithRecords"] = new Map();
  for (const r of await all(conn, `
    SELECT m.node_id, count(*) FILTER (ne.gbif_georeferenced_records_count > 0) AS georeferenced,
           count(*) FILTER (ne.gbif_all_records_count > 0) AS "all"
    FROM ne JOIN membership m ON m.col_id = ne.col_id GROUP BY m.node_id`)) {
    neWithRecords.set(String(r.node_id), { georeferenced: Number(r.georeferenced), all: Number(r.all) });
  }
  return { byCategory, neWithRecords };
}

/** One child's summary. */
function childSummary(node: TaxonomyNode, counts: NodeCounts): NodeSummary {
  const byCategory: Record<string, number> = {};
  let totalAssessed = 0, outdatedCount = 0;
  for (const r of counts.byCategory.get(node.id) ?? []) {
    totalAssessed += r.n;
    outdatedCount += r.outdated;
    if (r.category) byCategory[r.category] = r.n;
  }
  const ne = counts.neWithRecords.get(node.id) ?? { georeferenced: 0, all: 0 };
  return {
    id: node.id, name: node.name, estimatedDescribed: node.estimatedDescribed ?? 0,
    totalAssessed, outdated: outdatedCount,
    gbifNeSpecies: { georeferenced: ne.georeferenced, all: ne.all },
    byCategory,
  };
}

/** The ranks a breakdown can be by, coarsest first, and the remit field that names each. */
const BREAKDOWN_RANKS = [
  { rank: "class", field: "classNames", sql: canonicalClassColumnSql("class_name") },
  { rank: "order", field: "orderNames", sql: canonicalOrderColumnSql("order_name") },
  { rank: "family", field: "families", sql: "lower(coalesce(family, ''))" },
  { rank: "genus", field: "genera", sql: "lower(split_part(trim(scientific_name), ' ', 1))" },
] as const;
/** Does a rank split a node's species, or is nearly all of it one name (the fishes no group holds: 99% Actinopterygii)? Rows largest first. */
function splits(rows: BreakdownEntry[]): boolean {
  const size = (b: BreakdownEntry) => b.count + b.trueAssessed;
  return rows.length > 1 && size(rows[0]) <= 0.9 * rows.reduce((t, b) => t + size(b), 0);
}

/** A breakdown keeps this many names; the rest are summed (Orchid SG has some 900 genera). */
const BREAKDOWN_MAX_ROWS = 40;

/**
 * Each child's described and awaiting counts, and a breakdown of the species
 * it holds (membership) by taxon: the names its species have at one rank,
 * with how many are described, awaiting and assessed under each. Counted from
 * the species themselves, not from the remit's rules, so the rows add up to
 * the child's own counts whatever the rules name, and a catch-all or a whole
 * group has a breakdown too.
 *
 * The rank is the one the remit names (Small Mammal SG: orders), class for a
 * remit naming none, and from there the first that splits the species, no
 * one name holding nine in ten (Cat SG names one family, so its breakdown is
 * by genus).
 * An assessed species is under the taxon of the list species it counts
 * (lists/assessed), as described ones are, so the two share rows; one that
 * counts none is under the Red List's, which may be a row of its own. Classes
 * and orders named two ways are one (canonicalClassColumnSql, canonicalOrderColumnSql).
 */
async function attachColCounts(
  conn: DuckDBConnection, summaries: Record<string, NodeSummary[]>,
  inputs: { assessed: string; species: string; link: string },
): Promise<void> {
  const colCounts = new Map((await all(conn, `
    SELECT m.node_id, count(*) FILTER (s.described) AS col_described,
           count(*) FILTER (s.awaiting) AS col_ne
    FROM ${parquet(inputs.species)} s JOIN membership m ON m.row_key = s.row_key GROUP BY m.node_id`)).map((r) => [String(r.node_id), r]));
  await conn.run(`CREATE OR REPLACE TEMP TABLE breakdown AS
    ${BREAKDOWN_RANKS.map(({ rank, sql }) => `
    SELECT node_id, ${lit(rank)} AS rank, name, sum(described)::INT AS described, sum(awaiting)::INT AS awaiting, sum(assessed)::INT AS assessed
    FROM (
      SELECT m.node_id, ${sql} AS name, count(*) FILTER (s.described) AS described, count(*) FILTER (s.awaiting) AS awaiting, 0 AS assessed
      FROM ${parquet(inputs.species)} s JOIN membership m ON m.row_key = s.row_key GROUP BY ALL
      UNION ALL
      SELECT m.node_id, ${sql}, 0, 0, count(*)
      FROM assessed a JOIN membership m ON m.sis_taxon_id = a.id GROUP BY ALL
    ) GROUP BY ALL HAVING sum(described) + sum(awaiting) + sum(assessed) > 0`).join("\n    UNION ALL")}`);
  const byNode = new Map<string, Map<string, BreakdownEntry[]>>();
  for (const r of await all(conn, `SELECT * FROM breakdown ORDER BY node_id, rank, described + assessed DESC, name`)) {
    const ranks = byNode.get(String(r.node_id)) ?? new Map<string, BreakdownEntry[]>();
    byNode.set(String(r.node_id), ranks);
    const rows = ranks.get(String(r.rank)) ?? [];
    ranks.set(String(r.rank), rows);
    rows.push({ name: String(r.name), count: Number(r.described), neCount: Number(r.awaiting), trueAssessed: Number(r.assessed) });
  }
  for (const children of Object.values(summaries)) {
    for (const child of children) {
      const node = NODE_INDEX.get(child.id);
      if (!node) continue;
      const r = colCounts.get(child.id);
      child.colDescribed = Number(r?.col_described ?? 0);
      child.colNe = Number(r?.col_ne ?? 0);

      const ranks = byNode.get(child.id);
      if (!ranks) continue;
      const f: NodeFilter = node.filter;
      const named = BREAKDOWN_RANKS.findIndex((b) => f[b.field]?.length);
      // A remit of species names starts at their genera.
      const start = named >= 0 ? named : f.speciesNames?.length ? BREAKDOWN_RANKS.length - 1 : 0;
      const at = BREAKDOWN_RANKS.slice(start).find((b) => splits(ranks.get(b.rank) ?? [])) ?? BREAKDOWN_RANKS[BREAKDOWN_RANKS.length - 1];
      const rows = ranks.get(at.rank) ?? [];
      child.colBreakdownRank = at.rank;
      child.colBreakdown = rows.slice(0, BREAKDOWN_MAX_ROWS);
      const rest = rows.slice(BREAKDOWN_MAX_ROWS);
      if (rest.length) {
        child.colBreakdownRest = {
          names: rest.length,
          count: rest.reduce((t, b) => t + b.count, 0),
          neCount: rest.reduce((t, b) => t + b.neCount, 0),
          trueAssessed: rest.reduce((t, b) => t + b.trueAssessed, 0),
        };
      }
    }
  }
}

/**
 * Warn when CoL stops placing nearly every unassessed species of a group a
 * realm's % assessed rests on (REALM_COVERAGE_CHECKED): its % would then be
 * counted against too few species, and the group should come off the list.
 */
async function warnOnRealmCoverage(conn: DuckDBConnection, species: string): Promise<void> {
  for (const r of await all(conn, `
    SELECT taxon_group, count(*) AS n, count(*) FILTER (systems IS NOT NULL) AS placed FROM ${species}
    WHERE awaiting
      AND taxon_group IN (${REALM_COVERAGE_CHECKED.map(lit).join(", ")})
    GROUP BY 1 ORDER BY 1`)) {
    const pct = (100 * Number(r.placed)) / Math.max(1, Number(r.n));
    if (pct < 95) {
      console.warn(`   ⚠ CoL gives a realm for only ${pct.toFixed(1)}% of unassessed ${String(r.taxon_group)}: ` +
        "its realm % assessed (lib/realms.ts's REALM_PERCENT_GROUPS) is counted against too few species");
    }
  }
}

/**
 * Warn about an IUCN class or order with no described species (species/, so
 * a group's own list where it has one) under its name once aliased: each alias in taxonomy-sql.ts (Cetacea/Artiodactyla,
 * Maxillopoda/Copepoda, …) was found by someone noticing a "0% assessed" row.
 * Only where a live bucket would show it: order for every live-drillable group,
 * class for those that group by class first.
 */
async function warnOnAliasDrift(conn: DuckDBConnection, inputs: { species: string }): Promise<void> {
  const liveTaxa = getTaxa().filter((t) => DYNAMIC_DRILLDOWN_ROOTS.has(t.id));
  const dimensions = [
    { label: "class", col: canonicalClassColumnSql("class_name"), taxa: liveTaxa.filter((t) => nextDynamicRank(t.id) === "class") },
    { label: "order", col: canonicalOrderColumnSql("order_name", "scientific_name"), taxa: liveTaxa },
  ];
  let found = false;
  for (const { label, col, taxa } of dimensions) {
    for (const taxon of taxa) {
      for (const row of await all(conn, `
        WITH iucn AS (SELECT ${col} AS v, count(*) AS n FROM assessed WHERE taxon_group = ${lit(taxon.id)} GROUP BY v),
             col_side AS (SELECT DISTINCT ${col} AS v FROM ${parquet(inputs.species)} WHERE taxon_group = ${lit(taxon.id)} AND described)
        SELECT v AS value, n FROM iucn WHERE v != '' AND v NOT IN (SELECT v FROM col_side) ORDER BY n DESC`)) {
        found = true;
        console.warn(`   ⚠ ${taxon.id}: IUCN ${label} "${row.value}" (${row.n} assessed) has no described species — check COL_${label.toUpperCase()}_ALIASES in taxonomy-sql.ts`);
      }
    }
  }
  if (!found) console.log("   no IUCN class or order without described species");
}
