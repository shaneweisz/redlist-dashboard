/**
 * DuckDB-backed read layer (#261). Queries assessed.parquet / ne.parquet
 * — local in dev, R2 (httpfs) in prod — replacing the load-whole-CSV-into-memory
 * path in species-store. Filters translate the taxonomy SpeciesFilter to SQL,
 * faithfully mirroring matchesFilter (incl. the order_name→class_name fallback).
 *
 * Species lists (assessed, optional NE union) + arbitrary-rank filtering. The
 * list carries the denormalized latest_* credit columns (assessors, reviewers,
 * facilitators, contributors, institutions) but NOT the full history array —
 * that's fetched lazily per species (getAssessmentHistory) when a detail panel
 * opens. Search / summaries land in later steps.
 */
import { faoPlaceCode } from "@/lib/fao-areas";
import { matchCase, doubtKeys, parseCountedElsewhere } from "@/lib/gbif-match";
import { isCountNote } from "@/lib/count-note";
import * as fs from "fs";
import * as path from "path";
import { syncPath } from "./sync-layout";
import { DuckDBInstance, type DuckDBConnection } from "@duckdb/node-api";
import { NODE_INDEX, getTaxonGroupsForNode, getAncestors, stripNodePrefix } from "@/lib/taxonomy-utils";
import { canonicalizeTaxonId, mapTaxonId } from "@/lib/data/taxonomy-constants";
import { dedupeByRowKey, pickTaxa } from "@/lib/search-shards/rank";
import { getTaxaSummary, getColRevisions, type CreditSource, type HistoryMap } from "@/lib/data/species-store";
import { isDynamicNodeId, dynamicNodeFilter, buildDynamicNodeId, rankOrderFor, isLiveDrilldownNode, COMMON_NAME_BY_VALUE, type DynamicRank, type DynamicSegment } from "@/lib/dynamic-taxon";
import { filterToSql, sqlLit, GENUS_SQL } from "@/lib/taxonomy-sql";
import { DESCRIBED_LISTS, isMatchedList } from "@/config/described-lists";
import { sisRowKey, colRowKey, speciesRowKey, type SpeciesRowKey } from "@/lib/species-row-key";
import { neRealms } from "@/lib/realms";

const DATA_DIR = path.join(process.cwd(), "data", "sync");
// Dev has the parquets on disk; on Vercel they aren't bundled → read from R2.
const USE_R2 = !fs.existsSync(path.join(DATA_DIR, syncPath("assessed.parquet")));
// httpfs vendored at build time (scripts/build/fetch-duckdb-ext.ts) + traced into the
// v2 function (next.config). LOAD by path avoids the cold-start network INSTALL.
const HTTPFS_EXT = path.join(process.cwd(), "duckdb-ext", "httpfs.duckdb_extension");

// Exported for src/lib/data/scoped-taxa-summary-duckdb.ts, which queries the same
// assessed.parquet over the same cached connection — a second independent connection
// would double the httpfs/R2 setup cost per cold start.
export function parquetUri(name: string): string {
  if (!USE_R2) return path.join(DATA_DIR, syncPath(name));
  const ts = fs.readFileSync(path.join(process.cwd(), "latest-sync.txt"), "utf-8").trim();
  return `s3://${process.env.R2_DATA_BUCKET_NAME}/syncs/${ts}/${syncPath(name)}`;
}

/**
 * The assessed species table as a FROM item: assessed.parquet, or under a region
 * scope (lib/region-scope.ts) regional-assessed.parquet narrowed to that region.
 * The two have the same columns, so every query over one works over the other.
 */
export function assessedSource(region?: string | null): string {
  if (!region) return `read_parquet('${parquetUri("assessed.parquet")}')`;
  return `(SELECT * EXCLUDE (region) FROM read_parquet('${parquetUri("regional-assessed.parquet")}') WHERE region = ${sqlLit(region)})`;
}

let connPromise: Promise<DuckDBConnection> | null = null;
export async function getConn(): Promise<DuckDBConnection> {
  if (!connPromise) {
    connPromise = (async () => {
      const inst = await DuckDBInstance.create(":memory:");
      const conn = await inst.connect();
      if (USE_R2) {
        await conn.run(`LOAD '${HTTPFS_EXT}'`);
        await conn.run(`
          SET s3_region='auto';
          SET s3_endpoint='${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com';
          SET s3_url_style='path';
          SET s3_access_key_id='${process.env.R2_ACCESS_KEY_ID}';
          SET s3_secret_access_key='${process.env.R2_SECRET_ACCESS_KEY}';
        `);
        // A read from R2 is a wait on the network, not work for a core, and DuckDB
        // runs one per thread: with a thread per core, the files of a query over
        // many (a place's awaiting list reads up to 30 of species/) are read one
        // after another. More threads than cores read them together.
        await conn.run("SET threads = 16");
      }
      return conn;
      // Forgotten on failure (as the helper tables below are), so one failed
      // set-up doesn't leave every later query in this container rejecting.
    })().catch((e) => { connPromise = null; throw e; });
  }
  return connPromise;
}

// The GBIF-by-col_id overlay map is GLOBAL (taxon-independent): materialize it once
// per warm container as a temp table, so large groups (plants ~280k) stop paying for
// the ~557k-row GBIF read on each request. Reset on failure so a transient R2 error
// can retry. (Which species are on the NE list is species/'s `awaiting`, the sync's.)
let neHelpersPromise: Promise<void> | null = null;
export function ensureNeHelpers(conn: DuckDBConnection): Promise<void> {
  if (!neHelpersPromise) {
    neHelpersPromise = (async () => {
      const neUri = parquetUri("ne.parquet");
      // ne.parquet is one row per col_id already (its GBIF key IS the col_id).
      // match_records: the CoL species a count takes beside its own (a sync before it had none).
      const cols = (await conn.runAndReadAll(`DESCRIBE SELECT * FROM read_parquet('${neUri}')`)).getRowObjects().map((r) => String(r.column_name));
      await conn.run(`CREATE TEMP TABLE ne_gbif_by_col AS
        SELECT col_id, taxon_group, gbif_species_key, gbif_georeferenced_records_count, gbif_all_records_count,
               countries, gbif_all_records_countries, common_name, ${cols.includes("match_records") ? "match_records" : "NULL::VARCHAR AS match_records"}
        FROM read_parquet('${neUri}')`);
    })().catch((e) => { neHelpersPromise = null; throw e; });
  }
  return neHelpersPromise;
}

// ─── Resolve a taxon identifier to a SQL predicate ──────────────────────────
//
// Parity with /api/redlist/species: a taxonomy node filters by its taxonGroups
// ONLY (drill-down sub-filtering — rodents, etc. — is applied client-side). A
// non-node identifier is the new capability: arbitrary-rank match. Values bind
// as parameters; the '|'-joined string is split in SQL (DuckDB can't bind a raw
// JS array).

export interface WhereParts { clauses: string[]; params: Record<string, string>; }

export function resolveWhere(taxonId: string): WhereParts {
  const id = canonicalizeTaxonId(taxonId);
  if (id === "all") return { clauses: [], params: {} };
  if (NODE_INDEX.has(id)) {
    const groups = getTaxonGroupsForNode(id);
    return { clauses: ["taxon_group = ANY(string_split($g, '|'))"], params: { g: groups.join("|") } };
  }
  // Dynamic (live taxonomic-drilldown) id — not in NODE_INDEX, but a real,
  // unambiguous, rank-disambiguated filter (see dynamic-taxon.ts). Checked
  // before the arbitrary-rank fallback below, which would otherwise compare the
  // whole raw id string (e.g. "mammals~order:rodentia~family:muridae") against
  // class_name/order_name/family and match nothing — filterToSql already
  // inlines its own escaped literals, so this clause needs no bind params.
  if (isDynamicNodeId(id)) {
    const filter = dynamicNodeFilter(id);
    if (filter) return { clauses: [filterToSql(filter)], params: {} };
  }
  // arbitrary rank (e.g. family=turdidae, genus=panthera): match the value at
  // class/order/family/genus, which are lower case in all three parquets this runs
  // against (assessed / awaiting / species). GENUS_SQL says what an assessed species' genus is.
  return {
    clauses: [`(class_name = $arv OR order_name = $arv OR family = $arv OR ${GENUS_SQL} = $arv)`],
    params: { arv: id.toLowerCase() },
  };
}

// species/ is Hive-partitioned by `taxon_group` (the IUCN Table 1a group, assigned at
// build time from the lineage — see sources/taxa.ts's TAXON_GROUP_CASE). So the NE
// universe is filtered with the SAME `whereSql` resolveWhere() builds for the
// assessed/unassessed parquets, and the partition prunes to the queried group(s). No
// separate node→CoL lineage mapping or per-query partition logic is needed.

// ─── SpeciesRow projection ─────────────────────────────────────────────────

export interface PreviousAssessment {
  id: number; year: string; category: string;
  date: string | null; criteria: string | null; assessors: string | null; reviewers: string | null;
  facilitators: string | null; contributors: string | null; institutions: string | null;
}

const ASSESSED_SELECT = `
  id, assessment_id, scientific_name, common_name, family, redlist_family, genus, iucn_category AS category,
  assessment_date, year_published, population_trend, countries, fao_areas, class_name, order_name,
  taxon_group, gbif_species_key, gbif_georeferenced_records_count, gbif_georeferenced_records_since_assessment,
  gbif_all_records_count, gbif_all_records_since_assessment, count_note,
  openalex_works, bhl_works, openalex_works_since_assessment, bhl_works_since_assessment,
  match_case, match_doubts, match_other_names, match_records, redlist_authority, redlist_synonyms,
  taxonomic_notes, col_name, col_authorship, col_record_id,
  systems, growth_forms, movement_pattern, possibly_extinct, possibly_extinct_in_the_wild,
  criteria, threat_codes, habitat_codes, latest_assessors, latest_reviewers, latest_facilitators,
  latest_contributors, latest_institutions,
  assessment_count, specialist_group, list_match, list_id, list_name, list_authorship,
  list_note, list_related, list_related_ids, described_role, described_extra, described_lumps, described_lump_names`;

// Whether species/ carries CoL's realms (`systems`, issue #634): a sync from
// before it doesn't, and then no realm % or realm-scoped Awaiting list is
// offered. Asked once per process.
let speciesColumnsPromise: Promise<Set<string>> | null = null;
function speciesColumns(): Promise<Set<string>> {
  speciesColumnsPromise ??= getConn()
    .then((conn) => conn.runAndReadAll(`DESCRIBE SELECT * FROM read_parquet('${parquetUri("species/**/*.parquet")}', hive_partitioning=true)`))
    .then((r) => new Set(r.getRowObjects().map((c) => String(c.column_name))))
    .catch(() => { speciesColumnsPromise = null; return new Set<string>(); });
  return speciesColumnsPromise;
}
export const speciesHasSystems = async (): Promise<boolean> => (await speciesColumns()).has("systems");
export const speciesHasNativeCountries = async (): Promise<boolean> => (await speciesColumns()).has("native_countries");
/** species/ of a sync before a column existed: the column as NULL, so the Awaiting list still loads. */
const speciesCol = async (name: string) => ((await speciesColumns()).has(name) ? name : `NULL::VARCHAR AS ${name}`);

// assessed.parquet's columns, likewise: ASSESSED_SELECT names its columns, so one
// a sync from before it lacks is read as NULL (a region's file has the same
// columns: the sync stops otherwise). Asked once per process.
let assessedColumnsPromise: Promise<Set<string>> | null = null;
function assessedColumns(): Promise<Set<string>> {
  assessedColumnsPromise ??= getConn()
    .then((conn) => conn.runAndReadAll(`DESCRIBE SELECT * FROM read_parquet('${parquetUri("assessed.parquet")}')`))
    .then((r) => new Set(r.getRowObjects().map((c) => String(c.column_name))))
    .catch(() => { assessedColumnsPromise = null; return new Set<string>(); });
  return assessedColumnsPromise;
}
/** The assessed columns newer than the oldest sync the app still reads, each NULL where the sync lacks it. */
const assessedNewerCols = async () => ((await assessedColumns()).has("counted_elsewhere") ? "counted_elsewhere" : "NULL::VARCHAR AS counted_elsewhere");

const splitList = (s: unknown): string[] => (typeof s === "string" && s ? s.split(";").filter(Boolean) : []);

/** assessed.parquet's redlist_synonyms: JSON [{name, authority}]; a sync before it carried authorities, ';'-joined names. */
export function parseRedListSynonyms(v: unknown): { name: string; authority: string | null }[] {
  if (typeof v !== "string" || !v) return [];
  if (!v.startsWith("[")) return splitList(v).map((name) => ({ name, authority: null }));
  try {
    return (JSON.parse(v) as { name?: unknown; authority?: unknown }[])
      .filter((x) => typeof x.name === "string" && x.name)
      .map((x) => ({ name: String(x.name), authority: typeof x.authority === "string" && x.authority ? x.authority : null }));
  } catch { return []; }
}
/** A row's counted_elsewhere key, only where there are some to list (none, an older sync, or unreadable JSON: no key). */
function countedElsewhere(v: unknown): { counted_elsewhere?: NonNullable<ReturnType<typeof parseCountedElsewhere>> } {
  const owners = parseCountedElsewhere(v);
  return owners ? { counted_elsewhere: owners } : {};
}
const num = (v: unknown): number | null => (v == null ? null : Number(v));
const str = (v: unknown): string | null => (v == null ? null : String(v));

/**
 * Assessed rows only — the NE branch of querySpecies builds its own (slimmer) row.
 * `id` here is assessed.parquet's own id column, which IS the SIS taxon id.
 */
export function toSpeciesRow(r: Record<string, unknown>) {
  const sisTaxonId = Number(r.id);
  const taxonGroup = String(r.taxon_group);
  // Possible-taxonomic-revision flag: null for the ~94% of assessed species CoL
  // neither disagrees with nor has split anything out of. A precomputed in-memory
  // lookup (getColRevisions), not a parquet join — it's one small file read once
  // per process, and stamping it here means every consumer of a species row
  // (list, filter chart, detail panel) sees the same flag without its own fetch.
  const colRevision = getColRevisions().get(sisTaxonId) ?? null;
  return {
    // Namespaced row key — see lib/species-row-key. Assessed species always have a
    // SIS id, so this branch is always `sis-…`; NE rows get `col-…` in querySpecies.
    species_key: sisRowKey(sisTaxonId),
    sis_taxon_id: sisTaxonId,
    col_id: (r.col_id as string) ?? null, // CoL id — set on NE rows (assessed resolve via sis)
    assessment_id: num(r.assessment_id),
    scientific_name: r.scientific_name ?? "",
    common_name: r.common_name ?? null,
    family: r.family ?? null,
    category: r.category ?? "",
    assessment_date: r.assessment_date ?? null,
    year_published: r.year_published ?? "",
    population_trend: r.population_trend ?? null,
    countries: splitList(r.countries),
    // FAO major fishing areas as place codes (FAO27), beside its countries: lib/fao-areas.ts.
    fao_areas: splitList(r.fao_areas).map(faoPlaceCode),
    class_name: r.class_name ?? null,
    order_name: r.order_name ?? null,
    taxon_group: taxonGroup,
    taxon_id: mapTaxonId(taxonGroup),
    // Species description year from CoL (NE rows only; null for assessed species,
    // whose parquet has no such column). Coalesced upstream from the author-year
    // columns with a cited-reference-year fallback — see scripts/sync/sources/taxa.ts.
    described_year: num(r.described_year),
    gbif_species_key: str(r.gbif_species_key),
    gbif_georeferenced_records_count: num(r.gbif_georeferenced_records_count),
    gbif_georeferenced_records_since_assessment: num(r.gbif_georeferenced_records_since_assessment),
    gbif_all_records_count: num(r.gbif_all_records_count),
    gbif_all_records_since_assessment: num(r.gbif_all_records_since_assessment),
    count_note: isCountNote(r.count_note) ? r.count_note : null,
    // Literature works mentioning it (the sync's paper_counts): OpenAlex and BHL.
    openalex_works: num(r.openalex_works),
    bhl_works: num(r.bhl_works),
    openalex_works_since_assessment: num(r.openalex_works_since_assessment),
    bhl_works_since_assessment: num(r.bhl_works_since_assessment),
    // How CoL holds it (src/lib/gbif-match.ts).
    match_case: matchCase(r),
    // Only where there are doubts, to keep the list slim.
    ...(r.match_doubts ? { match_doubt_keys: doubtKeys(r) } : {}),
    match_other_names: num(r.match_other_names),
    // Only where there is something to say, to keep the list slim.
    ...(r.match_records ? { match_records: JSON.parse(String(r.match_records)) } : {}),
    // The Red List's names, for every species, so the Taxonomy tab shows them at once (empty left out).
    ...(r.redlist_authority ? { redlist_authority: String(r.redlist_authority) } : {}),
    // The Red List's family, only where the tree files it under another (the list's).
    ...(r.redlist_family && String(r.redlist_family).toLowerCase() !== String(r.family ?? "").toLowerCase() ? { redlist_family: String(r.redlist_family) } : {}),
    // The genus it is filed in, where that is not its name's (Sorbus aria, in Aria).
    ...(r.genus && String(r.genus) !== String(r.scientific_name ?? "").trim().split(/\s+/)[0]?.toLowerCase() ? { genus: String(r.genus) } : {}),
    ...(r.redlist_synonyms ? { redlist_synonyms: parseRedListSynonyms(r.redlist_synonyms) } : {}),
    // The rest of the Taxonomy tab, so it opens with no lookup: the notes, and a plain match's CoL record.
    ...(r.taxonomic_notes ? { taxonomic_notes: String(r.taxonomic_notes) } : {}),
    ...(r.col_name ? { col_name: String(r.col_name) } : {}),
    ...(r.col_authorship ? { col_authorship: String(r.col_authorship) } : {}),
    ...(r.col_record_id ? { col_record_id: String(r.col_record_id) } : {}),
    // Records under the CoL species it counts whole that are counted for another assessed species (the tab's; few have any).
    ...countedElsewhere(r.counted_elsewhere),
    // Its group's described list, where it is matched to the Red List (MDD): how, and the species it matches (src/lib/list-match.ts).
    ...(r.list_match ? { list_match: String(r.list_match) } : {}),
    ...(r.list_id ? { list_id: String(r.list_id) } : {}),
    ...(r.list_name ? { list_name: String(r.list_name) } : {}),
    ...(r.list_authorship ? { list_authorship: String(r.list_authorship) } : {}),
    ...(r.list_note ? { list_note: String(r.list_note) } : {}),
    ...(r.list_related ? { list_related: String(r.list_related) } : {}),
    ...(r.list_related_ids ? { list_related_ids: String(r.list_related_ids) } : {}),
    // How it adds to # Described (lib/described-sum.ts): only where it isn't the common case, one species counted.
    ...(r.described_role && r.described_role !== "counts" ? { described_role: String(r.described_role) } : {}),
    ...(Number(r.described_extra) > 0 ? { described_extra: Number(r.described_extra) } : {}),
    // Its lumps (the list holds it and other assessments as one species): the species, for the sum's count of them, and the others, for the tag.
    ...(r.described_lumps ? { described_lumps: String(r.described_lumps).split(";") } : {}),
    ...(r.described_lump_names ? { described_lump_names: String(r.described_lump_names).split(";") } : {}),
    // Latest (most recent) assessment's credits, denormalized into
    // assessed.parquet — the list view's credit filters read these.
    latest_assessors: (r.latest_assessors as string) ?? null,
    latest_reviewers: (r.latest_reviewers as string) ?? null,
    latest_facilitators: (r.latest_facilitators as string) ?? null,
    latest_contributors: (r.latest_contributors as string) ?? null,
    latest_institutions: (r.latest_institutions as string) ?? null,
    // Full history is fetched lazily (getAssessmentHistory) when a detail panel
    // opens; the species list no longer carries it (≈40% smaller payload).
    previous_assessments: [] as PreviousAssessment[],
    systems: splitList(r.systems),
    growth_forms: splitList(r.growth_forms),
    movement_pattern: r.movement_pattern ?? null,
    possibly_extinct: Boolean(r.possibly_extinct),
    possibly_extinct_in_the_wild: Boolean(r.possibly_extinct_in_the_wild),
    criteria: r.criteria ?? null,
    threat_codes: splitList(r.threat_codes),
    habitat_codes: splitList(r.habitat_codes),
    // Possible taxonomic revision — see lib/col-revision.ts. null = neither
    // signal applies.
    col_revision: colRevision,
    // Count of distinct assessment years on record (>=2 means reassessed at
    // least once). null for NE rows, which have no assessment history.
    assessment_count: num(r.assessment_count),
    // The SSC Specialist Group whose remit holds it, if any (the sync's
    // specialist_group_species): what a Specialist Group's species list filters on.
    specialist_group: str(r.specialist_group),
  };
}

// Cap on how many Not-Evaluated species one query may return. A giant aggregate
// (insects ~935k, invertebrates ~1.3M) can't be serialized in one response (it 500s /
// times out), so a taxon over the cap returns no rows with tooLarge=true and the UI
// prompts a drill-down instead. Also read by nodeIdForSpecies, which uses it to decide
// whether a group's own node can list a search result at all.
const NE_CAP = 400_000;

// Per-taxon_group not-evaluated counts from the precomputed taxa-summary (in memory),
// used to decide tooLarge instantly without scanning species/ on R2.
let neByGroupCache: Map<string, number> | null = null;
function neByGroup(): Map<string, number> {
  if (neByGroupCache) return neByGroupCache;
  const m = new Map<string, number>();
  for (const row of getTaxaSummary()) m.set(row.table1a_taxon_group, Number(row.col_ne ?? 0));
  neByGroupCache = m;
  return m;
}

// ─── Public API ─────────────────────────────────────────────────────────────

type SpeciesRow = ReturnType<typeof toSpeciesRow>;

/** species/'s rows under `filterSql` (a WHERE over its columns), each with its GBIF overlay. */
async function awaitingRows(conn: DuckDBConnection, univFilter: string, params: Record<string, string>) {
  const speciesUri = parquetUri("species/**/*.parquet");
  const [systemsCol, nativeCol, oneAreaCol, elsewhereCol] = await Promise.all([speciesCol("systems"), speciesCol("native_countries"), speciesCol("native_one_area"), speciesCol("counted_elsewhere")]);
  const univSql = `
    SELECT u.row_key, u.list, u.list_id, u.col_match, u.extinct, u.col_id, u.scientific_name, u.class_name, u.order_name, u.family, u.taxon_group,
           u.described_year, u.specialist_group, u.may_be_assessed, u.assessed_here, u.counted_elsewhere, u.systems, u.source_id, u.native_countries, u.native_one_area,
           g.gbif_species_key, g.gbif_georeferenced_records_count, g.gbif_all_records_count,
           g.countries, g.gbif_all_records_countries, g.common_name, g.match_records, u.openalex_works, u.bhl_works
    FROM (
      SELECT row_key, list, list_id, col_match, extinct, col_id, scientific_name, class_name, order_name, family, taxon_group, described_year,
             specialist_group, may_be_assessed, assessed_here,
             openalex_works, bhl_works, source_id, ${nativeCol}, ${oneAreaCol}, ${systemsCol}, ${elsewhereCol}
      FROM read_parquet('${speciesUri}', hive_partitioning=true) ${univFilter}
    ) u
    LEFT JOIN ne_gbif_by_col g ON g.col_id = u.col_id`;
  return (await conn.runAndReadAll(univSql, params)).getRowObjects();
}

/** An awaiting species' row of the list, from one of awaitingRows'. */
function neRow(r: Record<string, unknown>, taxonId: string): SpeciesRow {
  // Slim NE row: only its own fields (its realm is CoL's, below). The assessment-only ones (
  // assessment_id/date, trend, criteria, threats, assessors, …) are always
  // null/empty/false for NE, so omitting them ~halves the payload + server
  // serialization (beetles ~262k rows: 178MB → ~90MB). The client handles their
  // absence exactly as the nulls it receives today (audited: every access is
  // optional-chained, falsy-checked, or NE-skipped).
  //
  // The row key is species/'s own (`col-…` for a CoL species, `mdd-…` for a
  // described list's species CoL doesn't hold): one per row by construction,
  // so it identifies the same species no matter which query produced the row. That last property is load-bearing and used not to hold:
  // when the key was a per-query decrementing counter, a species fetched once
  // under "Mammals" and again scoped to "Rodentia" got a different key each time
  // (every query restarted from -2,000,000,000) while two unrelated species could
  // collide on one — and RedListView's speciesDetails cache, keyed on it and never
  // revalidated, then rendered the second species under the first's cached photo
  // and common name (a Giraffe thumbnail on Fictidomys parvidens, after drilling
  // from Mammals into Rodentia). Hashing col_id fixed that; using col_id directly
  // makes it true by construction.
  //
  // taxon_group is the REAL CoL group (sub-group filter), taxon_id forced to the
  // requested taxon (top-level filter); GBIF key/count/countries/common_name
  // overlaid when the species is GBIF-observed.
  return {
    species_key: String(r.row_key),
    sis_taxon_id: null,
    col_id: (r.col_id as string) ?? null,
    scientific_name: r.scientific_name ?? "",
    common_name: r.common_name ?? null,
    family: r.family ?? null,
    category: "NE",
    // A vascular plant's are WCVP's native range and nothing else (none where
    // WCVP gives none), the same in either GBIF record mode. Other groups' are GBIF's.
    countries: splitList(r.list === "wcvp" ? r.native_countries : r.countries),
    class_name: r.class_name ?? null,
    order_name: r.order_name ?? null,
    taxon_group: String(r.taxon_group),
    taxon_id: taxonId,
    described_year: num(r.described_year),
    specialist_group: str(r.specialist_group),
    gbif_species_key: str(r.gbif_species_key),
    gbif_georeferenced_records_count: num(r.gbif_georeferenced_records_count),
    gbif_all_records_count: num(r.gbif_all_records_count),
    ...(r.list === "wcvp" ? { native_one_area: r.native_one_area === true } : { gbif_all_records_countries: splitList(r.gbif_all_records_countries) }),
    ...(r.match_records ? { match_records: JSON.parse(String(r.match_records)) } : {}),
    openalex_works: num(r.openalex_works),
    bhl_works: num(r.bhl_works),
    // The realms CoL's environment gives it (species/'s `systems`), so a
    // realm's Awaiting list filters it as the assessed list is filtered by
    // IUCN's: only those listed for its group (REALM_PERCENT_GROUPS), as
    // elsewhere CoL places too few species for a realm filter to mean
    // anything (a Realm card's Freshwater over insects). On every row, null
    // where none is kept: a key missing on most rows costs the list files
    // an index per row.
    systems: neRealms(r.systems, String(r.taxon_group)),
    // The CoL checklist it comes from, for the Source checklist card (every NE row has one).
    col_source: str(r.source_id),
    // A described list's species (src/config/described-lists.ts): which list and its id there.
    ...(r.list && r.list !== "col" ? { list: String(r.list), list_id: str(r.list_id) } : {}),
    ...(r.col_match ? { col_match: String(r.col_match) } : {}),
    // Extinct, awaiting an EX assessment: only a described list's (MDD's are all after 1500 CE).
    ...(r.extinct === true && r.list && r.list !== "col" ? { extinct: true } : {}),
    // Only on the few it applies to (src/lib/gbif-match.ts), to keep the row slim.
    ...(r.may_be_assessed ? { may_be_assessed: splitList(r.may_be_assessed) } : {}),
    ...(r.assessed_here ? { assessed_here: splitList(r.assessed_here) } : {}),
    // Records under its CoL species counted for an assessed species instead (the Taxonomy tab's).
    ...countedElsewhere(r.counted_elsewhere),
  } as unknown as SpeciesRow;
}

/**
 * The awaiting species under `taxon` whose GBIF key is one of `keys`: a place's
 * awaiting list (docs/specs/place.md, R22), without loading the taxon's.
 *
 * In two steps. The keys are found in the overlay (ne.parquet, held in memory),
 * which says which species they are and in which groups; none found reads
 * nothing more. Then only those groups' files of species/ are read, for those
 * species. Each row is the one the group's list file holds: stamped with its
 * own group's display taxon, whatever taxon was asked.
 */
export async function queryAwaitingByKeys(taxon: string, keys: readonly string[]): Promise<SpeciesRow[]> {
  if (!keys.length) return [];
  const conn = await getConn();
  await ensureNeHelpers(conn);
  // Every value is bound, and split in SQL (DuckDB can't bind a JS array).
  const found = (await conn.runAndReadAll(
    `SELECT col_id, taxon_group FROM ne_gbif_by_col WHERE gbif_species_key IN (SELECT unnest(string_split($pk, ',')))`,
    { pk: keys.join(",") })).getRowObjects();
  if (!found.length) return [];
  const where = resolveWhere(taxon);
  const groups = [...new Set(found.map((r) => String(r.taxon_group)))];
  const clauses = [
    ...where.clauses,
    "taxon_group = ANY(string_split($pg, '|'))",
    "col_id IN (SELECT unnest(string_split($pc, ',')))",
    "awaiting",
  ];
  const rows = await awaitingRows(conn, `WHERE ${clauses.join(" AND ")}`, {
    ...where.params, pg: groups.join("|"), pc: found.map((r) => String(r.col_id)).join(","),
  });
  return rows.map((r) => neRow(r, mapTaxonId(String(r.taxon_group))));
}


export async function querySpecies(opts: {
  taxon: string;
  includeNE?: boolean;
  limit?: number;
  offset?: number;
  /**
   * Query exactly one taxon_group partition instead of resolving `taxon` — what the
   * build-time per-group species-list files (scripts/build/build-species-lists.ts) are made
   * from. NE rows are stamped with the group's own display taxon (mapTaxonId), the
   * same value assessed rows carry, so one group file serves every view that needs
   * the group; and the NE cap never applies (the browser enforces it over the groups
   * a view needs — see lib/species-lists).
   */
  group?: string;
  /** A region scope (lib/region-scope.ts): that region's assessments, and no Not Evaluated list. */
  region?: string | null;
}): Promise<{ species: ReturnType<typeof toSpeciesRow>[]; truncated: boolean; tooLarge: boolean; neTotal: number | null }> {
  const conn = await getConn();
  const where: WhereParts = opts.group
    ? { clauses: ["taxon_group = $g"], params: { g: opts.group } }
    : resolveWhere(opts.taxon);
  const whereSql = where.clauses.length ? `WHERE ${where.clauses.join(" AND ")}` : "";
  // "Not Evaluated" is every described species minus the assessed ones: a global
  // idea, with no regional meaning.
  if (opts.region) opts = { ...opts, includeNE: false };
  const assessedFrom = assessedSource(opts.region);
  // Cap the Not-Evaluated additions: a giant aggregate (insects ~1M, invertebrates
  // ~1.3M) can't be serialized in one response (it 500s / times out). Return up to
  // NE_CAP, flag `truncated`, and report `neTotal` so the UI can say "showing N of M
  // — drill into a sub-group". Every species stays reachable via its leaf node.
  // The NE list is never partially truncated now: a group over the cap returns no rows
  // with tooLarge=true (UI prompts a drill-down); groups under the cap load in full.
  const truncated = false;
  let tooLarge = false;
  let neTotal: number | null = null;

  // Fast tooLarge path: decide from the precomputed per-group col_ne (in memory) before any
  // R2 work, so the drill-down prompt for a giant aggregate (insects, invertebrates) is
  // instant instead of waiting on a ~2M-row count + the cold ensureNeHelpers build. The
  // per-group sum is an upper bound for any sub-group, so it never falsely blocks a
  // manageable one (only the two aggregates exceed the cap). Best-effort: if taxa-summary
  // isn't bundled in this function, fall through to the live count below (still correct).
  if (opts.includeNE && !opts.group) {
    try {
      const groups = getTaxonGroupsForNode(canonicalizeTaxonId(opts.taxon));
      const neEstimate = groups.reduce((sum, g) => sum + (neByGroup().get(g) ?? 0), 0);
      if (neEstimate > NE_CAP) {
        return { species: [], truncated, tooLarge: true, neTotal: neEstimate };
      }
    } catch {
      // taxa-summary unavailable — the live count in the NE branch still enforces the cap.
    }
  }

  // No history join — the list carries only the latest credits
  // (denormalized columns). The full per-species history array is fetched lazily
  // via getAssessmentHistory when a detail panel opens. This reads a single file
  // and drops ≈40% of the payload (history was ~half the bytes for large taxa).
  const assessedSql = `SELECT ${ASSESSED_SELECT}, ${await assessedNewerCols()} FROM ${assessedFrom} a ${whereSql}`;
  const rows = (await conn.runAndReadAll(assessedSql, where.params)).getRowObjects();

  let result = rows.map(toSpeciesRow);

  // Not-Evaluated species (#271, Phase 3): on an NE fetch, add every species under
  // this taxon that is NOT IUCN-assessed: species/'s `awaiting` rows, which the sync
  // decides once (by assessment_link for a CoL group, so an assessed Hipposideros X
  // that CoL calls Doryrhina X isn't listed again; by the group's own described list's
  // match otherwise), with GBIF occurrences overlaid. Safety-capped.
  if (opts.includeNE && whereSql) {
    const taxonId = opts.group ? mapTaxonId(opts.group) : canonicalizeTaxonId(opts.taxon);
    // Build (once per warm container) the GBIF overlay map.
    await ensureNeHelpers(conn);
    const speciesUri = parquetUri("species/**/*.parquet");

    // The NE list IS species/'s awaiting rows under the taxon (the sync's one
    // definition: described, and no assessment counts it; for a group whose
    // described list isn't CoL's, by that list's own match, never CoL's link).
    // species/ is partitioned by taxon_group, so the SAME `whereSql` used for the
    // assessed parquet filters + prunes it.
    const univFilter = `${whereSql} AND awaiting`;

    // Count first (cheap). A giant aggregate (insects ~935k, invertebrates ~1.3M) exceeds
    // the cap — serializing it is a 250MB+ payload the browser can't load. Flag `tooLarge`
    // and return no rows so the UI prompts a drill-down into a sub-group instead. Every
    // group under the cap (beetles ~262k and smaller) loads in full (never truncated).
    const univCount = Number((await conn.runAndReadAll(
      `SELECT count(*) AS c FROM read_parquet('${speciesUri}', hive_partitioning=true) ${univFilter}`,
      where.params)).getRowObjects()[0].c);
    if (univCount > NE_CAP && !opts.group) {
      tooLarge = true;
      neTotal = univCount;
    } else {
      // GBIF orphans (species GBIF knows but CoL's Base universe doesn't) were dropped: the
      // NE list equals the col_ne count exactly and excludes fossils CoL keeps out of the
      // universe (woolly mammoth in_base=false; American mastodon CoL-unmatched).
      const univRows = await awaitingRows(conn, univFilter, where.params);
      for (const r of univRows) result.push(neRow(r, taxonId));
    }
  }

  if (opts.offset) result = result.slice(opts.offset);
  if (opts.limit != null) result = result.slice(0, opts.limit);
  return { species: result, truncated, tooLarge, neTotal };
}

// ─── Cross-taxa search ──────────────────────────────────────────────────────

export interface SearchResult {
  /**
   * The row key this result selects in the species table (see lib/species-row-key).
   * Null when the species has neither identity the table can address — a GBIF-observed
   * species with no CoL link (~9.2k of them). Those still search, and still open their
   * own /mapping page; they just can't be pointed at a row, because the NE list is the
   * CoL universe and they aren't in it.
   */
  species_key: SpeciesRowKey | null;
  sis_taxon_id: number | null;
  col_id: string | null;
  scientific_name: string;
  common_name: string | null;
  taxon_id: string;
  taxon_group: string;
  category: string;
  gbif_species_key: string | null;
  // Carried so the single-species preview the dashboard renders from this result (before
  // — or instead of — the taxon's own list arriving) shows the species' real occurrence
  // count rather than a blank cell.
  gbif_georeferenced_records_count: number | null;
  assessment_id: number | null;
  assessment_date: string | null;
  countries: string[];
  class_name: string | null;
  order_name: string | null;
  family: string | null;
  // The taxonomy node this species should be browsed in — the sub-group the dashboard
  // selects alongside taxon_id, so the view opens on the species' own lineage rather than
  // the whole top-level taxon. See nodeIdForSpecies.
  node_id: string | null;
  // Set when the result was matched via a synonym (the old name the user typed) rather than
  // its accepted name — the dropdown shows "(syn. <name>)". scientific_name is the accepted name.
  matched_synonym?: string | null;
  /**
   * Set when the hit came through one of the species' OTHER common names (CoL lists
   * several; the result shows one) — the name that matched, so the dropdown can say why
   * "baobab" offered Adansonia digitata.
   */
  matched_common_name?: string | null;
}

interface Lineage { class_name?: string | null; order_name?: string | null; family?: string | null }

// The node a search result should open in — the deepest one the species demonstrably
// belongs to, down to its family. Selecting that instead of the bare top-level taxon is
// what puts the species' whole lineage on screen (Invertebrates → Insects → Lepidoptera →
// Nymphalidae), since the taxa table renders the ancestor chain of whatever is selected.
//
// findViewLeafForGroup gives the group's own "By Taxon" container node (Arachnids, Velvet
// Worms, Mammals…), never a Specialist Group; below that, a dynamic drilldown id names the
// class/order/family the species sits in. Every rank above the deepest segment has to be
// present in the id — dynamicNodeAncestors/nextDynamicRank read depth positionally — so a
// gap in the lineage forces a choice, and the two cases want opposite answers:
//
//   • Optional depth (the group's own node is loadable). Stop at the last CONTIGUOUS known
//     rank. A velvet worm has no order in CoL, so drilling to its family would render
//     "Velvet Worms → Unclassified Order → Peripatidae" — a worse landing spot than the
//     Velvet Worms node it would otherwise get. Better to show less than to show a hole.
//   • Required depth (the group's own node is over NE_CAP — Insects, ~935k NE — so the
//     view can only offer the "too many to load at once" prompt there, #453). Then a gap
//     is worth wearing: fill it with "", the same Unclassified-bucket convention
//     resolveTaxonSuggestionNode uses, and reach a node that can actually list the species.
//
// genus is never enumerated: the species itself is the target, so a genus node buys nothing
// over its family while being one more level to climb out of. (That's the only reason left —
// resolveWhere's arbitrary-rank branch and suggestTaxa both handle genus now; this is a
// deliberate landing-spot choice, not a capability gap.)
export function nodeIdForSpecies(taxonGroup: string, lineage: Lineage): string | null {
  const leafRoot = findViewLeafForGroup(taxonGroup);
  if (!leafRoot) return null;
  // A root with no live drilldown has no dynamic ids to offer — its own node is the answer.
  if (!isLiveDrilldownNode(leafRoot)) return leafRoot;

  const valueFor: Partial<Record<DynamicSegment["rank"], string | null | undefined>> = {
    class: lineage.class_name, order: lineage.order_name, family: lineage.family,
  };
  const ranks = rankOrderFor(leafRoot).filter((r) => r !== "genus");
  const idFor = (depth: number) => buildDynamicNodeId(leafRoot, ranks.slice(0, depth).map((rank) => ({
    rank, value: (valueFor[rank] ?? "").toLowerCase(),
  })));

  let contiguous = 0;
  while (contiguous < ranks.length && valueFor[ranks[contiguous]]) contiguous++;
  if (contiguous > 0) return idFor(contiguous);

  // Nothing known from the top rank down. Fall back to the group's own node unless it's
  // unlistable, in which case take the deepest known rank with the gaps coalesced.
  const rootNe = getTaxonGroupsForNode(leafRoot).reduce((sum, g) => sum + (neByGroup().get(g) ?? 0), 0);
  if (rootNe <= NE_CAP) return leafRoot;
  let deepest = -1;
  ranks.forEach((r, i) => { if (valueFor[r]) deepest = i; });
  return deepest === -1 ? leafRoot : idFor(deepest + 1);
}

// ─── The search hot path's in-memory index ──────────────────────────────────
//
// Every keystroke past the debounce is a fresh serverless request, and each one used
// to re-scan the name columns of assessed+unassessed straight off R2 — ~25MB pulled
// and decompressed per request, with no pruning possible (a substring ILIKE can't use
// row-group statistics, and both parquets are written ORDER BY class_name, order_name,
// family, so names are scattered across every row group anyway — see scripts/sync/dbt/models/lists/).
// Measured against production: ~2.2s per uncached query, essentially all of it this
// scan, with searchSpecies and suggestTaxa serialized behind one another on the shared
// connection. A cold no-match, which falls through to species/** and synonym-index,
// measured 13.7s.
//
// The data is immutable for the life of the deploy (latest-sync.txt is repo-tracked, so
// a new sync IS a new deploy), so the scan is the same work every time. Materialize it
// once per warm container instead: ~1.9s and ~220MB to build, after which a search is a
// memory scan — measured 17ms for the species query and 3ms for the rank suggestions.
// The first search in a container pays for the build. A page-load warm route used to
// try to pay it ahead, but on Vercel it ran on a different instance from /api/search
// and warmed nothing (#744), so it was removed.
//
// Deliberately best-effort: if the build fails (memory pressure being the plausible
// cause), searchSource/rankSource fall back to reading the parquets exactly as before,
// so search degrades to its old latency rather than breaking. Reset on failure so a
// transient R2 error can retry, matching ensureNeHelpers.
//
// The projections are shared with the fallback path, so the temp table and the parquets
// present an identical schema and one query text works against either.
const searchProj = (src: string, assessed: boolean) => `
  SELECT CAST(id AS VARCHAR) AS id, ${assessed ? "NULL::VARCHAR" : "col_id"} AS col_id, scientific_name, common_name,
         lower(scientific_name) AS sn_lo, lower(common_name) AS cn_lo,
         taxon_group, iucn_category AS category, gbif_species_key, gbif_georeferenced_records_count,
         ${assessed ? "assessment_id, CAST(assessment_date AS VARCHAR) AS assessment_date" : "NULL AS assessment_id, NULL AS assessment_date"},
         countries, class_name, order_name, family, genus, ${assessed} AS assessed
  FROM '${parquetUri(src)}'`;

// One DISTINCT (name, rank-priority, taxon_group) triple per rank value, which is all
// suggestTaxa's prefix match needs — 116k rows, a rounding error next to search_idx.
// Only reached when rank-index.parquet isn't in the sync prefix; the aggregation that
// consumes it then reproduces what that file bakes in at build time.
const rankProj = (src: string) => SUGGEST_RANKS.map((rank, rp) => `
  SELECT DISTINCT ${RANK_TO_MATCH_SQL[rank]} AS name, ${rp} AS rp, taxon_group
  FROM '${parquetUri(src)}'
  WHERE ${rank === "genus" ? "scientific_name IS NOT NULL" : `${RANK_TO_MATCH_SQL[rank]} IS NOT NULL`}`
).join(" UNION ALL ");

let searchTablesPromise: Promise<void> | null = null;
export function ensureSearchTables(conn: DuckDBConnection): Promise<void> {
  if (!searchTablesPromise) {
    searchTablesPromise = (async () => {
      await conn.run(`CREATE TEMP TABLE search_idx AS
        ${searchProj("assessed.parquet", true)} UNION ALL ${searchProj("ne.parquet", false)}`);
      await conn.run(`CREATE TEMP TABLE rank_idx AS
        SELECT DISTINCT * FROM (${rankProj("assessed.parquet")} UNION ALL ${rankProj("ne.parquet")})`);
    })().catch((e) => { searchTablesPromise = null; throw e; });
  }
  return searchTablesPromise;
}

/** The materialized index when it's available, else the parquets inline (same schema). */
async function searchSource(conn: DuckDBConnection): Promise<string> {
  try {
    await ensureSearchTables(conn);
    return "search_idx";
  } catch (e) {
    console.error("search_idx unavailable, falling back to parquet scan:", e);
    return `(${searchProj("assessed.parquet", true)} UNION ALL ${searchProj("ne.parquet", false)})`;
  }
}

/** As searchSource, for the rank-name suggestions. */
async function rankSource(conn: DuckDBConnection): Promise<string> {
  try {
    await ensureSearchTables(conn);
    return "rank_idx";
  } catch {
    return `(${rankProj("assessed.parquet")} UNION ALL ${rankProj("ne.parquet")})`;
  }
}

/** A search hit's parquet/temp-table row → the shape the dropdown renders. */
export function toSearchResult(r: Record<string, unknown>, colIdOverride: string | null): SearchResult {
  const tg = String(r.taxon_group);
  const lineage = { class_name: str(r.class_name), order_name: str(r.order_name), family: str(r.family) };
  // assessed.parquet's id column IS the SIS taxon id; an NE row's is its col_id.
  const sisTaxonId = r.assessed ? Number(r.id) : null;
  const colId = r.assessed ? null : (colIdOverride ?? str(r.col_id));
  // Both views browse via the top-level taxon, plus the sub-group node the species
  // itself sits in — see nodeIdForSpecies.
  return {
    species_key: sisTaxonId != null ? sisRowKey(sisTaxonId) : colId ? colRowKey(colId) : null,
    sis_taxon_id: sisTaxonId,
    col_id: colId,
    scientific_name: String(r.scientific_name ?? ""),
    common_name: (r.common_name as string) ?? null,
    taxon_id: mapTaxonId(tg),
    taxon_group: tg,
    category: String(r.category ?? ""),
    gbif_species_key: str(r.gbif_species_key),
    gbif_georeferenced_records_count: num(r.gbif_georeferenced_records_count),
    assessment_id: num(r.assessment_id),
    assessment_date: (r.assessment_date as string) ?? null,
    countries: splitList(r.countries),
    ...lineage,
    node_id: nodeIdForSpecies(tg, lineage),
    // name_kind 4/5 are the alternative-common-name rows of name-index.parquet.
    ...(Number(r.name_kind) >= 4 && r.matched_name != null ? { matched_common_name: String(r.matched_name) } : {}),
  };
}

// dedupeByRowKey lives in lib/search-shards/rank.ts — shared with the browser's shard search.

// Tier 0: prefix hits from the name-sorted index (scripts/sync/precomputed/search-index.ts).
//
// name-index.parquet is one row per searchable name — scientific name, common name,
// epithet, and each word of a multi-word common name — sorted by that name, so this
// range predicate prunes to the row group or two the prefix falls in (~1MB read of a
// ~97MB file) instead of scanning both species parquets whole. It carries the full
// SearchResult payload including col_id, so a hit needs no second read of any kind.
//
// This is what makes a *cold* container fast: unlike the substring tier below it needs
// no materialized table, so it answers in ~10ms whether or not warm-up has finished.
//
// Ranking is the substring tier's ORDER BY verbatim — see the comment on it below.
//
// Returns [] (never throws) when the index isn't in this sync prefix — an older sync
// still searches, just via the tiers below.
// name-index.parquet from syncs before every CoL common name was indexed has no
// rank_name; there the display common name is what every row ranks by.
let nameIndexRankCol: Promise<string> | null = null;
function rankCol(conn: DuckDBConnection): Promise<string> {
  nameIndexRankCol ??= conn.runAndReadAll(`DESCRIBE SELECT * FROM read_parquet('${parquetUri("name-index.parquet")}')`)
    .then((r) => (r.getRowObjects().some((c) => c.column_name === "rank_name") ? "rank_name" : "common_name"))
    .catch(() => { nameIndexRankCol = null; return "common_name"; });
  return nameIndexRankCol;
}

async function prefixSearch(conn: DuckDBConnection, q: string, lim: number): Promise<SearchResult[]> {
  try {
    const rc = await rankCol(conn);
    const rows = (await conn.runAndReadAll(
      `SELECT * FROM read_parquet('${parquetUri("name-index.parquet")}')
       WHERE name_lo >= $q AND name_lo < $q || chr(1114111)
       -- Character-for-character the substring tier's ORDER BY, evaluated against the
       -- same two names (the index carries both), so a hit ranks exactly where it would
       -- have. Not a tier ladder over name_kind: these are three INDEPENDENT booleans,
       -- and the third one reorders inside the second — a species matching on both its
       -- common and scientific name outranks one matching only its common name. Ranking
       -- off name_kind instead put Elephant Trunk Snake above Elephant's Foot for
       -- "elephant", which is the old order inverted.
       -- rank_name is the common name the row ranks by: the display one, or the
       -- alternative common name the row was reached through (see precomputed/search-index.ts).
       ORDER BY (lower(${rc}) = $q) DESC,
                (lower(${rc}) LIKE $q || '%') DESC,
                (lower(scientific_name) LIKE $q || '%') DESC,
                lower(scientific_name)
       -- Over-fetched: several name rows can collapse to one species below.
       LIMIT ${lim * 3 + 5}`, { q })).getRowObjects();
    return dedupeByRowKey(rows.map((r) => toSearchResult(r, str(r.col_id)))).slice(0, lim);
  } catch {
    return [];
  }
}

// Substring search over the materialized index above (which replaced the in-memory
// search-index.json, then the per-request parquet scan). Ranking mirrors the old JSON
// path: exact common-name > common-name prefix > scientific prefix > alpha.
//
// Tiered, cheapest first, each tier gated on every tier above it finding nothing at all:
// prefix hits (one pruned range read) → substring hits (the in-memory index) → the CoL
// universe (species/) → synonyms. The gate is what keeps a precise query like "Panthera
// leo" from ever touching the heavy tiers.
/** Tier 0 alone (the prefix search the static shards replace) — for scripts/build/check-search-shards.ts. */
export async function prefixSearchSpecies(query: string, limit = 10): Promise<SearchResult[]> {
  if (query.length < 2) return []; // as searchSpecies / the route
  return prefixSearch(await getConn(), query.toLowerCase(), Math.min(Math.max(limit, 1), 50));
}

export async function searchSpecies(query: string, limit = 10): Promise<SearchResult[]> {
  if (query.length < 2) return [];
  const conn = await getConn();
  const lim = Math.min(Math.max(limit, 1), 50);

  const prefixHits = await prefixSearch(conn, query.toLowerCase(), lim);
  if (prefixHits.length > 0) return prefixHits;

  // sn_lo/cn_lo are lowercased once at build time, so the match is a plain LIKE against
  // an already-lowercased $q rather than a per-row ILIKE case-fold.
  const sql = `
    SELECT * FROM ${await searchSource(conn)}
    WHERE sn_lo LIKE '%' || $q || '%'
       OR (cn_lo IS NOT NULL AND cn_lo LIKE '%' || $q || '%')
    ORDER BY (cn_lo = $q) DESC,
             (cn_lo LIKE $q || '%') DESC,
             (sn_lo LIKE $q || '%') DESC,
             sn_lo
    LIMIT ${lim}`;
  const rows = (await conn.runAndReadAll(sql, { q: query.toLowerCase() })).getRowObjects();
  // An NE hit carries the col_id the NE list keys its rows on.
  const fast = dedupeByRowKey(rows.map((r) => toSearchResult(r, str(r.col_id))));

  // Return as soon as the direct search finds anything. The CoL-only and synonym tiers
  // below each full-scan a large parquet over R2 (species/ ~36MB, synonym-index ~82MB)
  // with no pruning — 13.7s measured on a cold function. They exist to *answer* queries
  // the direct search can't (an old/synonym name, or a CoL-only species), not to pad
  // results, so only run them when everything above came up empty.
  if (fast.length > 0) return fast;

  // CoL-only fallback: universe species (species/) that are neither IUCN-assessed nor
  // GBIF-observed. species/ has no common name and can't partition-prune on name, so this
  // full-scans the name column — gated above on the direct search returning nothing, so it
  // holds ALL assessed+GBIF matches (none), and any species/ match is genuinely CoL-only
  // (name-dedup suffices, no link anti-join needed). Render as NE → leaf taxon.
  const seen = new Set(fast.map((r) => r.scientific_name.toLowerCase()));
  const colSql = `
    SELECT row_key, col_id, scientific_name, taxon_group, class_name, order_name, family
    FROM read_parquet('${parquetUri("species/**/*.parquet")}', hive_partitioning=true)
    -- A described list's assessed rows (birds: the Red List's own) are the direct search's.
    WHERE scientific_name ILIKE '%' || $q || '%' AND described AND (list = 'col' OR awaiting)
    ORDER BY (lower(scientific_name) LIKE $q || '%') DESC, lower(scientific_name)
    LIMIT ${(lim - fast.length) * 3 + 5}`;
  const colRows = (await conn.runAndReadAll(colSql, { q: query.toLowerCase() })).getRowObjects();
  for (const r of colRows) {
    const name = String(r.scientific_name ?? "");
    if (seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    const tg = String(r.taxon_group);
    const lineage = { class_name: str(r.class_name), order_name: str(r.order_name), family: str(r.family) };
    fast.push({
      species_key: String(r.row_key),
      sis_taxon_id: null,
      col_id: str(r.col_id),
      scientific_name: name,
      common_name: null,
      taxon_id: mapTaxonId(tg),
      taxon_group: tg,
      category: "NE",
      gbif_species_key: null,
      gbif_georeferenced_records_count: null,
      assessment_id: null,
      assessment_date: null,
      countries: [],
      ...lineage,
      node_id: nodeIdForSpecies(tg, lineage),
    });
    if (fast.length >= lim) break;
  }
  if (fast.length >= lim) return fast;

  // Synonym tier: resolve an old/synonym name to its accepted species via synonym-index.parquet
  // (name-sorted → prefix-range prunes to ~1 row group). Reached only when the direct search
  // found nothing (gated above). The accepted species routes like a direct hit — assessed →
  // reassessments (sis id), NE → new-assessments/its own node — and carries the matched synonym
  // for the UI. Graceful no-op if the index isn't in this sync prefix.
  const synUri = parquetUri("synonym-index.parquet");
  const need = lim - fast.length;
  const synCols = `synonym_name, accepted_name, accepted_col_id, taxon_group, sis_id, category`;
  try {
    let synRows = (await conn.runAndReadAll(
      `SELECT ${synCols} FROM read_parquet('${synUri}')
       WHERE synonym_name_lower >= $q AND synonym_name_lower < $q || chr(1114111)
       ORDER BY synonym_name_lower LIMIT ${need * 3 + 5}`, { q: query.toLowerCase() })).getRowObjects();
    // Substring backstop (the query appears mid-name, not as a prefix) full-scans the whole
    // 77MB index over R2 with no pruning, so only fall back to it when the prefix-range found
    // nothing at all — not merely when it returned fewer than `need`.
    if (synRows.length === 0) {
      synRows = (await conn.runAndReadAll(
        `SELECT ${synCols} FROM read_parquet('${synUri}')
         WHERE synonym_name_lower LIKE '%' || $q || '%' AND synonym_name_lower NOT LIKE $q || '%'
         ORDER BY synonym_name_lower LIMIT ${need * 3 + 5}`, { q: query.toLowerCase() })).getRowObjects();
    }
    // synonym-index.parquet carries no lineage columns, so NE hits get theirs (and with it
    // their node_id) from one follow-up lookup below rather than a per-row query.
    const needLineage: { result: SearchResult; colId: string }[] = [];
    for (const r of synRows) {
      const accName = String(r.accepted_name ?? "");
      if (seen.has(accName.toLowerCase())) continue; // accepted already listed (direct hit, or another synonym of it)
      seen.add(accName.toLowerCase());
      const tg = String(r.taxon_group);
      const cat = String(r.category ?? "NE");
      const sis = r.sis_id == null ? null : Number(r.sis_id);
      const colId = r.accepted_col_id == null ? null : String(r.accepted_col_id);
      const result: SearchResult = {
        species_key: sis != null ? sisRowKey(sis) : colId ? colRowKey(colId) : null,
        sis_taxon_id: sis,
        col_id: colId,
        scientific_name: accName,
        common_name: null,
        taxon_id: mapTaxonId(tg),
        taxon_group: tg,
        category: cat,
        gbif_species_key: null,
        gbif_georeferenced_records_count: null,
        assessment_id: null,
        assessment_date: null,
        countries: [],
        class_name: null,
        order_name: null,
        family: null,
        node_id: nodeIdForSpecies(tg, {}),
        matched_synonym: String(r.synonym_name ?? ""),
      };
      fast.push(result);
      if (cat === "NE" && r.accepted_col_id != null) {
        needLineage.push({ result, colId: String(r.accepted_col_id) });
      }
      if (fast.length >= lim) break;
    }
    if (needLineage.length > 0) {
      // Exact col_id match, partition-pruned to the hits' own taxon_groups — cheap next to
      // the index scan that got us here. Best-effort: a miss just leaves the group-level
      // node_id already set above.
      const lineageRows = (await conn.runAndReadAll(
        `SELECT col_id, class_name, order_name, family
         FROM read_parquet('${parquetUri("species/**/*.parquet")}', hive_partitioning=true)
         WHERE taxon_group = ANY(string_split($tg, '|')) AND col_id = ANY(string_split($ids, '|'))`,
        { tg: needLineage.map((n) => n.result.taxon_group).join("|"),
          ids: needLineage.map((n) => n.colId).join("|") })).getRowObjects();
      const byColId = new Map(lineageRows.map((r) => [String(r.col_id), r]));
      for (const { result, colId } of needLineage) {
        const row = byColId.get(colId);
        if (!row) continue;
        result.class_name = str(row.class_name);
        result.order_name = str(row.order_name);
        result.family = str(row.family);
        result.node_id = nodeIdForSpecies(result.taxon_group, result);
      }
    }
  } catch { /* synonym index not in this sync prefix — skip */ }
  return fast;
}

// ─── The Taxonomy tab's lookup: CoL's record, the Red List's names ─────────

export interface SpeciesSynonyms {
  /** The CoL record the species is in: its taxon, which is its species unless CoL holds it as part of another. */
  col_id: string | null;
  accepted_name: string | null;
  accepted_authorship: string | null;
  /** A species of a group's own list (MDD): the list's authorship for it. */
  list_authorship?: string | null;
}

// Synonyms (+ accepted name/authorship) for one species, for the detail panel's Taxonomy tab.
// Resolve the CoL col_id from either the col_id (NE rows carry it) or the sis id (assessed,
// via assessment_link), then one scan of taxa for `col_id = c` (the accepted) OR
// `parent_id = c` (its synonyms). backbone isn't indexed on these, so it full-scans — fine
// for a deliberate, cached detail-tab open (not the search hot path).
/**
 * One species by its GBIF/CoL key, with just what the standalone occurrence
 * page needs to render — name, taxon group, and the assessment context the map
 * colours and filters by. Deliberately narrow: that page exists to load fast,
 * and the dashboard's own species query reads far more than it needs.
 *
 * `assessed` distinguishes a real Red List assessment from an unassessed
 * species: the countries on an unassessed row are derived from GBIF, so they
 * must not be presented as an IUCN native range.
 */
export async function getSpeciesByGbifKey(gbifSpeciesKey: string): Promise<{
  scientific_name: string;
  common_name: string | null;
  taxon_group: string;
  category: string;
  gbif_species_key: string;
  assessment_id: number | null;
  assessment_date: string | null;
  sis_taxon_id: number | null;
  criteria: string | null;
  countries: string[];
  assessed: boolean;
  /** Taxonomic node this species sits under, as the dashboard's `taxa` URL
   *  token — the Not Evaluated view can't list anything without one. */
  node_id: string | null;
  /**
   * The dashboard's row key for this species, for its `species=` URL param —
   * `sis-<id>` when assessed, `col-<id>` when not. See lib/species-row-key.ts,
   * which owns what a row key is; this only supplies the two identities.
   */
  dashboard_row_key: SpeciesRowKey | null;
} | null> {
  const conn = await getConn();
  // sis_taxon_id isn't a column: assessed rows carry it as their `id`; an NE row's
  // id is its col_id.
  const proj = (src: string, assessed: boolean) => `
    SELECT CAST(id AS VARCHAR) AS id, ${assessed ? "NULL::VARCHAR" : "col_id"} AS col_id, scientific_name, common_name, taxon_group, iucn_category AS category, gbif_species_key,
           class_name, order_name, family,
           ${assessed
             ? "assessment_id, CAST(assessment_date AS VARCHAR) AS assessment_date, criteria"
             : "NULL AS assessment_id, NULL AS assessment_date, NULL AS criteria"},
           countries, ${assessed} AS assessed
    FROM '${parquetUri(src)}'
    WHERE gbif_species_key = $key`;
  const sql = `${proj("assessed.parquet", true)} UNION ALL ${proj("ne.parquet", false)} LIMIT 1`;
  const rows = (await conn.runAndReadAll(sql, { key: gbifSpeciesKey })).getRowObjects();
  const r = rows[0];
  if (!r) return null;
  const sisTaxonId = r.assessed ? Number(r.id) : null;
  const colId = r.assessed ? null : str(r.col_id);
  return {
    scientific_name: String(r.scientific_name ?? ""),
    common_name: (r.common_name as string) ?? null,
    taxon_group: String(r.taxon_group ?? ""),
    category: String(r.category ?? ""),
    gbif_species_key: str(r.gbif_species_key) ?? gbifSpeciesKey,
    assessment_id: num(r.assessment_id),
    assessment_date: (r.assessment_date as string) ?? null,
    sis_taxon_id: sisTaxonId,
    criteria: (r.criteria as string) ?? null,
    countries: splitList(r.countries),
    assessed: !!r.assessed,
    // Built by the one helper that decides what a row key is, rather than
    // derived here.
    dashboard_row_key: speciesRowKey({ sis_taxon_id: sisTaxonId, col_id: colId }),
    node_id: nodeIdForSpecies(String(r.taxon_group ?? ""), {
      class_name: str(r.class_name),
      order_name: str(r.order_name),
      family: str(r.family),
    }),
  };
}

/**
 * The assessed species behind a batch of GBIF keys, for the map's "recorded
 * nearby" panel — one scan for the whole facet rather than a request each.
 *
 * Assessed rows only. The panel exists to put one assessment's threats beside
 * another's, and an unassessed neighbour has none to offer; it would also have
 * no category to sort by and nothing to link to.
 *
 * Keys GBIF knows and this data doesn't are simply absent from the result. The
 * caller counts them (as `unmatched`) rather than treating the gap as an error:
 * GBIF indexes occurrences well beyond what the Red List has assessed, so a
 * miss is the normal case, not a fault.
 */
/**
 * The species we hold *without* a Red List assessment, by GBIF key.
 *
 * The other half of the "all species" scope on the nearby panel: the assessed
 * parquet can only ever name the species someone has assessed, and a facet with
 * no category filter returns whatever GBIF has records for — mostly things
 * nobody has assessed. Without this they came back as `unmatched`, so "all
 * species recorded here" listed a handful of assessed ones and silently dropped
 * the rest.
 *
 * Deliberately thin next to getAssessedByGbifKeys: there is no assessment, so
 * there is no category, no criteria, no threats and no year to read.
 */
export async function getUnassessedByGbifKeys(keys: readonly string[]): Promise<
  {
    gbif_species_key: string;
    scientific_name: string;
    common_name: string | null;
    taxon_group: string;
    class_name: string | null;
    order_name: string | null;
    family: string | null;
  }[]
> {
  if (!keys.length) return [];
  const conn = await getConn();
  const list = keys.map((k) => sqlLit(String(k))).join(",");
  const rows = (
    await conn.runAndReadAll(`
      SELECT gbif_species_key, scientific_name, common_name, taxon_group, class_name, order_name, family
      FROM '${parquetUri("ne.parquet")}'
      WHERE gbif_species_key IN (${list})`)
  ).getRowObjects();
  return rows.map((r) => ({
    gbif_species_key: str(r.gbif_species_key) ?? "",
    scientific_name: String(r.scientific_name ?? ""),
    common_name: (r.common_name as string) ?? null,
    taxon_group: String(r.taxon_group ?? ""),
    class_name: str(r.class_name),
    order_name: str(r.order_name),
    family: str(r.family),
  }));
}

/**
 * English names for classes, orders, families and genera, by lower-cased
 * scientific name ("accipitridae" → "Hawks, Eagles, and Kites"): the sync's
 * vernacular-names.json (CoL's names, as the taxonomy tree's labels use them),
 * with the dashboard's own picks over them ("coleoptera" → "Beetles").
 *
 * Read once per warm container: from disk in dev, from R2 on Vercel, where
 * routes that bundle none of data/ (nearby-species) can't open the file.
 * Forgotten on failure, so a later request tries again.
 */
let higherNamesPromise: Promise<Record<string, string>> | null = null;
export function getHigherTaxonNames(): Promise<Record<string, string>> {
  if (!higherNamesPromise) {
    higherNamesPromise = (async () => {
      const uri = parquetUri("vernacular-names.json");
      let text: string;
      if (USE_R2) {
        const conn = await getConn();
        const rows = (await conn.runAndReadAll(`SELECT content FROM read_text('${uri}')`)).getRowObjects();
        text = String(rows[0]?.content ?? "{}");
      } else {
        text = fs.readFileSync(uri, "utf-8");
      }
      return { ...(JSON.parse(text) as Record<string, string>), ...COMMON_NAME_BY_VALUE };
    })().catch((e) => {
      higherNamesPromise = null;
      throw e;
    });
  }
  return higherNamesPromise;
}

/**
 * The plant genera that are trees through and through, for calling a plant
 * nobody has assessed a tree (the nearby route's Trees chip): at least five
 * species assessed, and 90% or more of them trees by the route's rule (see
 * plantForm there: a "shrub or small tree" is a shrub) and, stricter than that
 * rule, never also called a herb, vine or the like (Platanus, Populus, Tilia).
 * The genus speaks for species nobody has looked at, so it's held to more.
 *
 * Strict on purpose. The Global Tree Assessment assessed the tree species of
 * mixed genera and left the rest, so an unassessed Viburnum or Arctostaphylos
 * is most likely the shrub, and a looser rule ("most assessed congeners are
 * trees") called privet, bearberry and hydrangea trees. This one picks up the
 * hybrids and crops the assessments miss — London plane, the hybrid poplars and
 * limes, jackfruit, loquat — with few shrubs among them.
 *
 * One scan of the assessed parquet per warm container; forgotten on failure.
 */
let treeGeneraPromise: Promise<Set<string>> | null = null;
export function getTreeGenera(): Promise<Set<string>> {
  if (!treeGeneraPromise) {
    treeGeneraPromise = (async () => {
      const conn = await getConn();
      const rows = (
        await conn.runAndReadAll(`
          WITH a AS (
            SELECT lower(split_part(regexp_replace(scientific_name, '^[×x]\\s+', ''), ' ', 1)) AS genus,
                   regexp_matches(coalesce(growth_forms, ''), '(?i)\\btree\\b')
                     AND (NOT regexp_matches(coalesce(growth_forms, ''), '(?i)shrub') OR regexp_matches(coalesce(growth_forms, ''), '(?i)tree - large'))
                     AND NOT regexp_matches(coalesce(growth_forms, ''), '(?i)forb|herb|vine|graminoid|epiphyte|geophyte|annual') AS tree
            FROM '${parquetUri("assessed.parquet")}'
            WHERE taxon_group IN ('flowering_plants', 'gymnosperms'))
          SELECT genus FROM a GROUP BY genus HAVING count(*) >= 5 AND avg(tree::INT) >= 0.9`)
      ).getRowObjects();
      return new Set(rows.map((r) => String(r.genus)));
    })().catch((e) => {
      treeGeneraPromise = null;
      throw e;
    });
  }
  return treeGeneraPromise;
}

export async function getAssessedByGbifKeys(keys: readonly string[]): Promise<
  {
    gbif_species_key: string;
    scientific_name: string;
    common_name: string | null;
    taxon_group: string;
    class_name: string | null;
    order_name: string | null;
    family: string | null;
    category: string;
    criteria: string | null;
    threat_codes: string[];
    /** Year of the assessment itself, not of its publication — the same field
     *  the dashboard's "outdated" test reads. */
    assessment_year: number | null;
    /** The assessment behind the row, so its narrative can be fetched. */
    assessment_id: number | null;
    sis_taxon_id: number | null;
    dashboard_row_key: SpeciesRowKey | null;
    /** Its growth forms ("Tree - large"), for plants; empty for animals. */
    growth_forms: string[];
  }[]
> {
  if (!keys.length) return [];
  const conn = await getConn();
  const list = keys.map((k) => sqlLit(String(k))).join(",");
  const rows = (
    await conn.runAndReadAll(`
      SELECT id, gbif_species_key, scientific_name, common_name, taxon_group,
             class_name, order_name, family, iucn_category AS category, criteria, threat_codes, growth_forms,
             assessment_id, CAST(assessment_date AS VARCHAR) AS assessment_date
      FROM '${parquetUri("assessed.parquet")}'
      WHERE gbif_species_key IN (${list})`)
  ).getRowObjects();
  return rows.map((r) => {
    const sisTaxonId = Number(r.id) > 0 ? Number(r.id) : null;
    return {
      gbif_species_key: str(r.gbif_species_key) ?? "",
      scientific_name: String(r.scientific_name ?? ""),
      common_name: (r.common_name as string) ?? null,
      taxon_group: String(r.taxon_group ?? ""),
      class_name: str(r.class_name),
      order_name: str(r.order_name),
      family: str(r.family),
      category: String(r.category ?? ""),
      criteria: (r.criteria as string) ?? null,
      // ";"-separated in the parquet, written by sources/assessments.ts.
      threat_codes: String(r.threat_codes ?? "").split(";").filter(Boolean),
      // Free to carry: the row is already being read, so this is two more
      // columns off the same scan rather than another query.
      assessment_year: yearOf(r.assessment_date as string | null),
      assessment_id: num(r.assessment_id),
      sis_taxon_id: sisTaxonId,
      // Assessed rows always have a SIS id, so the col_id half of a row key is
      // never needed here — which is what keeps this to a single scan.
      dashboard_row_key: speciesRowKey({ sis_taxon_id: sisTaxonId, col_id: null }),
      growth_forms: splitList(r.growth_forms),
    };
  });
}

/** Leading year of an ISO-ish date, or null. */
function yearOf(date: string | null): number | null {
  const y = date ? parseInt(date.slice(0, 4), 10) : NaN;
  return Number.isFinite(y) ? y : null;
}

/**
 * A list species' authorship as its list gives it (MDD: "O. Thomas, 1902"),
 * by row key. Only the files of groups with a matched list are read.
 */
export async function getListAuthorship(rowKey: string): Promise<string | null> {
  const groups = Object.keys(DESCRIBED_LISTS).filter((g) => isMatchedList(DESCRIBED_LISTS[g]));
  if (!groups.length) return null;
  const conn = await getConn();
  const r = (await conn.runAndReadAll(
    `SELECT authorship FROM read_parquet([${groups.map((g) => sqlLit(parquetUri(`species/taxon_group=${g}/*.parquet`))).join(", ")}]) WHERE row_key = $k AND list <> 'col' LIMIT 1`,
    { k: rowKey })).getRowObjects();
  return r.length ? (r[0].authorship as string) ?? null : null;
}

/** A synonym as the Taxonomy tab lists it. */
export interface SourceSynonym { name: string; authorship: string | null; ambiguous?: true }

/** The species a source holds a name under, for the Taxonomy tab: its family and its synonyms. */
export interface SourceSpecies {
  /** The accepted species: for a CoL record that is a synonym, the species CoL files it under. */
  id: string;
  name: string | null;
  authorship: string | null;
  /** Lowercase, as every source's family is kept. */
  family: string | null;
  synonyms: SourceSynonym[];
  /** A list species more than one assessment matches (MDD lumps them): their names, the one # Described counts first. */
  assessed?: string[];
  /** A list species: the list's taxonomy notes. */
  notes?: string;
}

/** No species lists more synonyms than this in the tab. */
const MAX_SYNONYMS = 300;

/**
 * The Taxonomy tab's species by source: for each CoL record id (a synonym or
 * subspecies resolved to the species CoL files it under) and each id in the group's list, that
 * species' name, family and synonyms, oldest first. Keyed by the id asked for.
 *
 * taxonomy/source_species is sorted by source and id in small row groups and
 * carries a species' synonyms on its own row, so this is one small read; a
 * second only for a record that isn't a species itself.
 */
export async function getSourceSpecies(colIds: string[], listIds: string[]): Promise<{ col: Record<string, SourceSpecies>; list: Record<string, SourceSpecies> }> {
  const conn = await getConn();
  type Row = { source: string; id: string; accepted_id: string; name: string | null; authorship: string | null; family: string | null; assessed: string | null;
    synonyms: { name: string; authorship: string | null; ambiguous: boolean | null }[] | null;
    notes: string | null };
  const read = async (ids: string[]) => {
    if (!ids.length) return [] as Row[];
    const rs = await conn.runAndReadAll(
      `SELECT source, id, accepted_id, name, authorship, family, assessed, synonyms[1:${MAX_SYNONYMS}] AS synonyms,
              notes
       FROM read_parquet('${parquetUri("source_species.parquet")}') WHERE id IN (${[...new Set(ids)].map(sqlLit).join(", ")})`);
    return rs.getRowObjectsJson() as unknown as Row[];
  };
  const asSpecies = (r: Row): SourceSpecies => ({ id: r.accepted_id, name: r.name, authorship: r.authorship, family: r.family,
    ...(r.assessed ? { assessed: r.assessed.split(";") } : {}),
    ...(r.notes ? { notes: r.notes } : {}),
    synonyms: (r.synonyms ?? []).map((x) => ({ name: x.name, authorship: x.authorship ?? null, ...(x.ambiguous ? { ambiguous: true as const } : {}) })) });
  const rows = await read([...colIds, ...listIds]);
  const col = new Map(rows.filter((r) => r.source === "col").map((r) => [r.id, r]));
  const list = new Map(rows.filter((r) => r.source !== "col").map((r) => [r.id, r]));
  // Records that aren't a species themselves: their species' own rows.
  const pointing = [...col.values()].filter((r) => r.id !== r.accepted_id).map((r) => r.accepted_id);
  const species = new Map((await read(pointing)).filter((r) => r.source === "col").map((r) => [r.id, r]));
  const out = { col: {} as Record<string, SourceSpecies>, list: {} as Record<string, SourceSpecies> };
  for (const id of colIds) {
    const r = col.get(id);
    const own = r && (r.id === r.accepted_id ? r : species.get(r.accepted_id));
    if (own) out.col[id] = asSpecies(own);
  }
  for (const id of listIds) { const r = list.get(id); if (r) out.list[id] = asSpecies(r); }
  return out;
}

export async function getColRecord(col: string): Promise<SpeciesSynonyms> {
  const conn = await getConn();
  const r = (await conn.runAndReadAll(
    `SELECT scientific_name, authorship FROM read_parquet('${parquetUri("taxa.parquet")}') WHERE col_id = $c LIMIT 1`, { c: col })).getRowObjects();
  return { col_id: col, accepted_name: r.length ? String(r[0].scientific_name ?? "") : null,
    accepted_authorship: r.length ? (r[0].authorship as string) ?? null : null };
}

// Lazy per-species assessment history (index 0 = latest), fetched when a detail
// panel opens. assessments.parquet is sorted by sis_taxon_id, so this prunes to
// a single row group.
export async function getAssessmentHistory(sisTaxonId: number, region?: string | null): Promise<PreviousAssessment[]> {
  const conn = await getConn();
  // A region's history (lib/region-scope.ts): the same columns, per region.
  if (region) {
    const rows = (await conn.runAndReadAll(
      `SELECT * FROM '${parquetUri("regional-assessments.parquet")}' WHERE sis_taxon_id = $id AND region = $region ORDER BY seq`,
      { id: sisTaxonId, region })).getRowObjects();
    return rows.map(historyRow);
  }
  // SELECT * rather than naming `criteria` explicitly: assessments.parquet is
  // rebuilt by a separate scheduled sync (scripts/sync/dbt/models/lists/), not by this
  // deploy, so there's a window where the deployed code expects a column the
  // currently-synced parquet doesn't have yet. Naming it would throw a DuckDB
  // Binder Error for every request in that window — this deploy's whole history
  // fetch failing (not just criteria) until the next sync catches up. `pa.criteria`
  // below is simply undefined/null on old data instead.
  const sql = `
    SELECT *
    FROM '${parquetUri("assessments.parquet")}'
    WHERE sis_taxon_id = $id
    ORDER BY seq`;
  const rows = (await conn.runAndReadAll(sql, { id: sisTaxonId })).getRowObjects();
  return rows.map(historyRow);
}

/**
 * The regions a species is assessed in, each with its latest assessment there.
 * Reads only the small regional file: the global entry is the global history's
 * newest row, which the caller already has (assessed.parquet over R2 took seconds).
 */
export async function getRegionalScopes(sisTaxonId: number): Promise<{ scope: string; assessmentId: number; category: string; date: string | null }[]> {
  const conn = await getConn();
  const rows = (await conn.runAndReadAll(
    `SELECT region, assessment_id, iucn_category, assessment_date FROM read_parquet('${parquetUri("regional-assessed.parquet")}')
     WHERE id = $id ORDER BY region`, { id: sisTaxonId })).getRowObjects();
  return rows.map((r) => ({ scope: String(r.region), assessmentId: Number(r.assessment_id), category: String(r.iucn_category ?? ""), date: (r.assessment_date as string) ?? null }));
}

function historyRow(pa: Record<string, unknown>): PreviousAssessment {
  return ({
    id: Number(pa.id),
    year: String(pa.year ?? ""),
    category: String(pa.category ?? ""),
    date: (pa.date as string) ?? null,
    criteria: (pa.criteria as string) ?? null,
    assessors: (pa.assessors as string) ?? null,
    reviewers: (pa.reviewers as string) ?? null,
    facilitators: (pa.facilitators as string) ?? null,
    contributors: (pa.contributors as string) ?? null,
    institutions: (pa.institutions as string) ?? null,
  });
}

// ─── Higher-rank taxon suggestions (search-bar autocomplete) ─────────────────

export interface TaxonSuggestion {
  /** Prettified display name, e.g. "Felidae". */
  name: string;
  /** Rank the query matched at — the same four ranks the live drilldown enumerates
   *  (dynamic-taxon.ts's DynamicRank), so every suggestion names a taxon a user could
   *  also have reached by clicking down the tree. */
  rank: DynamicRank;
  /** Lowercased token to pass as ?taxa= (what resolveWhere/querySpecies match on) —
   * kept as the fallback when nodeId can't be resolved. */
  taxon: string;
  /** A curated by-taxon node id or a synthetic dynamic drilldown id (e.g.
   * "reptiles~order:squamata", or a multi-segment "crustaceans~class:malacostraca~
   * order:isopoda") this rank+value resolves to, or null if neither — in which case
   * the caller falls back to the old bare `taxon` browse. Resolving to a real node
   * means the caller can select it as a sub-group (selectedSubgroups) instead of an
   * arbitrary ?taxa= token, so TaxaSummary's ancestor-breadcrumb rows and the
   * per-taxon stat card both pick it up for free (see resolveTaxonSuggestionNode).
   * Deliberately never an SSC Specialist Group node — those are a second, independent
   * lens over the same species (see taxonomy-tree.ts's "SSC SPECIALIST GROUPS"
   * section) reachable only via SSC groups mode, not a substitute for the plain
   * by-taxon node a tree-click would reach. */
  nodeId: string | null;
  /** The taxon's common name, if CoL gives one ("Baobabs") — shown beside the name. */
  common_name?: string | null;
}

// SSC Specialist Group nodes (taxonomy-tree.ts's "ssc-groups"/"ssc-reptile-groups"/etc.
// containers and their children) all use the "ssc-" id prefix by convention; the
// ancestor-chain check is a defensive backstop in case a future group's id doesn't
// follow it. suggestTaxa must never resolve a search hit to one of these — see
// TaxonSuggestion.nodeId's doc comment.
function isSscGroupNode(id: string): boolean {
  if (id.startsWith("ssc-")) return true;
  return getAncestors(id).some((a) => a.startsWith("ssc-"));
}

// rank+value → a curated by-taxon node whose filter is EXACTLY that one class/order/family
// dimension (a single value, no other filters/exclusions), excluding SSC Specialist Group
// nodes — the same node a user reaches by clicking through the default tree, so a search
// jump to it gets full ancestor breadcrumbs and curated labels for free. Mirrors
// findViewLeafForGroup's single-dimension-match pattern below.
//
// Deliberately NOT extended to genus when genus search was added: every single-genus node
// in the tree today is an SSC Specialist Group (African Elephant → genera:["loxodonta"],
// Anoline Lizard → genera:["anolis"], …), which TaxonSuggestion.nodeId must never resolve
// to. The `f.genera` guard below already skips them; a genus match therefore always takes
// the dynamic-drilldown path in resolveTaxonSuggestionNode, landing on the same
// "…~family:felidae~genus:panthera" node a tree drill-down reaches.
const RANK_VALUE_TO_NODE: Map<string, string> = (() => {
  const m = new Map<string, string>();
  const DIMS = ["classNames", "orderNames", "families"] as const;
  for (const [id, node] of NODE_INDEX) {
    if (isSscGroupNode(id)) continue;
    const f = node.filter;
    const dims = DIMS.filter((k) => f[k]?.length);
    if (dims.length !== 1 || f[dims[0]]!.length !== 1) continue;
    if (f.excludeClasses || f.excludeOrders || f.excludeFamilies || f.genera || f.excludeGenera ||
        f.speciesNames || f.excludeSpeciesNames || f.extraSpeciesNames || f.extraGenera) continue;
    const rank = dims[0] === "classNames" ? "class" : dims[0] === "orderNames" ? "order" : "family";
    const key = `${rank}:${f[dims[0]]![0]}`;
    if (!m.has(key)) m.set(key, id);
  }
  return m;
})();

// What each rank matches on in the lists: lower-case columns (GENUS_SQL says what a genus is).
const RANK_TO_MATCH_SQL: Record<DynamicRank, string> = {
  class: "class_name", order: "order_name", family: "family", genus: GENUS_SQL,
};

// Same single-dimension-match search as GROUP_TO_LEAF_NODE above, but prefers a group's
// "inv-"/"pl-"/"fu-"-prefixed virtual-duplicate id over its bare one when both exist for
// the same taxonGroup (insects/molluscs/crustaceans/etc. — see dynamic-taxon.ts's
// DYNAMIC_DRILLDOWN_ROOTS comment). The prefixed id is the one actually nested under
// invertebrates/plantae/fungi in the default "By Taxon" view that TaxaSummary's
// ancestor-breadcrumb rendering and this search feature both operate within; the bare id
// is Table1a mode's separate flat id, whose own ancestor is "all" directly (not
// invertebrates/plantae/fungi) — a dynamic id built off it resolves to the right species
// (taxonGroups is identical either way) but its ancestor chain doesn't match the id
// TaxaSummary's precomputed children-summaries use for that group, so the breadcrumb row
// fails to find its own data and renders a zeroed placeholder (confirmed via a live repro:
// searching "isopoda" showed "Crustaceans 0 assessed" instead of the real ~3,410 — the
// exact bug class collapseTaxaToTokens's isDynamicNodeId check fixed elsewhere in this
// file's git history). GROUP_TO_LEAF_NODE itself must stay bare-preferring: its other
// callers (querySpecies's search-result rows) set a plain ?taxa= root with no sub-group,
// where the bare Table1a id is exactly right and no breadcrumb is ever attempted.
//
// Unlike GROUP_TO_LEAF_NODE, this is a function (not a precomputed map): a group
// doesn't always have its own single-taxonGroup leaf node (Insects has none — its 8
// Table 1a groups, beetles/butterflies/etc., only ever appear together under one
// umbrella node with taxonGroups: ALL_INSECT_GROUPS; the per-order split is live-only),
// so this also has to fall back to the smallest umbrella node whose taxonGroups
// includes the target group. A first-match memo (like GROUP_TO_LEAF_NODE's) would
// silently return whichever node NODE_INDEX iteration happened to visit first — for
// Insects that was briefly "ssc-dung-beetle" (an SSC node scoped to just Coleoptera
// genera, but nothing here checked `genera`/`speciesNames`/etc., only the class/
// order/family dimensions RANK_VALUE_TO_NODE cares about) before this was rewritten
// to scan every candidate and pick deliberately, not first-found. Memoized (NODE_INDEX
// is built once at import time and never changes) since this can run once per
// suggestion per search request.
const viewLeafForGroupCache = new Map<string, string | null>();
function findViewLeafForGroup(taxonGroup: string): string | null {
  const cached = viewLeafForGroupCache.get(taxonGroup);
  if (cached !== undefined) return cached;
  let best: { id: string; size: number } | null = null;
  for (const [id, node] of NODE_INDEX) {
    if (isSscGroupNode(id)) continue;
    const f = node.filter;
    if (!f.taxonGroups.includes(taxonGroup)) continue;
    // Only a node with NO OTHER filter dimension at all qualifies — anything else is
    // a curated sub-split of the group (a static family/order node, or a Specialist
    // Group carved out some other way, e.g. by genera/speciesNames), not the group's
    // own top-level container.
    if (f.classNames || f.orderNames || f.families || f.genera || f.excludeClasses ||
        f.excludeOrders || f.excludeFamilies || f.excludeGenera || f.speciesNames ||
        f.excludeSpeciesNames || f.extraSpeciesNames || f.extraGenera) continue;
    const size = f.taxonGroups.length;
    const prefersOverBest = !best || size < best.size ||
      (size === best.size && stripNodePrefix(id) !== id && stripNodePrefix(best.id) === best.id);
    if (prefersOverBest) best = { id, size };
  }
  const result = best?.id ?? null;
  viewLeafForGroupCache.set(taxonGroup, result);
  return result;
}

// Resolves a suggestTaxa match to a real node: a curated by-taxon node if one matches
// exactly (never an SSC Specialist Group node — see isSscGroupNode), else a dynamic
// drilldown id built against the taxon group's leaf display node (its "By Taxon"-view
// variant — see findViewLeafForGroup). A dynamic id needs every rank from the root's
// first live-enumerable level down to the matched one, in order (e.g. Isopoda is an
// "order" match, but Crustaceans drills class-first, so the id needs a class:<value>
// segment before order:isopoda) — dynamicNodeFilter ANDs each segment's field
// independently, so a single skip-ahead segment would still filter species correctly,
// but would leave nextDynamicRank/dynamicNodeAncestors reading the wrong depth for
// further expansion and ancestor rows. The extra rank value(s) come from one small
// lookup against a representative row (cheap: at most 2 columns, exact-match on already-
// warm parquets, LIMIT 1). Falls back to null (old bare ?taxa= browse) only if the root
// isn't live-drillable at all, or an ancestor rank's lookup comes back empty.
export async function resolveTaxonSuggestionNode(
  conn: DuckDBConnection, rank: DynamicRank, value: string, taxonGroup: string,
  // The representative row's lineage when the suggestion came from rank-index.parquet,
  // which bakes it in at build time (chosen by the same struct min that picks the taxon
  // group, so the two always agree). null on the fallback path, which looks it up below.
  lineage: Lineage | null,
): Promise<string | null> {
  const staticHit = RANK_VALUE_TO_NODE.get(`${rank}:${value}`);
  if (staticHit) return staticHit;
  const leafRoot = findViewLeafForGroup(taxonGroup);
  if (!leafRoot) return null;
  const order = rankOrderFor(leafRoot);
  const idx = order.indexOf(rank);
  if (idx === -1) return null;
  const segments: DynamicSegment[] = [];
  if (idx > 0) {
    const priorRanks = order.slice(0, idx);
    // genus is always last in rankOrderFor's list, so it can't actually appear among the
    // prior ranks today; mapping it to null rather than assuming that keeps the lookup
    // from being a load-bearing assumption.
    const fromLineage = (r: DynamicRank) =>
      r === "class" ? lineage?.class_name : r === "order" ? lineage?.order_name : r === "family" ? lineage?.family : null;

    let values: (string | null | undefined)[];
    if (lineage) {
      values = priorRanks.map(fromLineage);
    } else {
      // Fallback path only. Aliased positionally (r0, r1, …) rather than read back by
      // column name: genus's "column" is an expression, not a name, so a raw projection
      // would have nothing stable to index the result row by. Reads the materialized
      // search index rather than the parquets — this runs once per suggestion, so on the
      // parquet path a single search paid up to three more unpruned R2 scans.
      const selects = priorRanks.map((r, i) => `${RANK_TO_MATCH_SQL[r]} AS r${i}`).join(", ");
      const matchSql = RANK_TO_MATCH_SQL[rank];
      const sql = `SELECT ${selects} FROM ${await searchSource(conn)}
        WHERE ${matchSql} = $v AND taxon_group = $tg LIMIT 1`;
      const rows = (await conn.runAndReadAll(sql, { v: value, tg: taxonGroup })).getRowObjects();
      if (rows.length === 0) return null;
      values = priorRanks.map((_, i) => rows[0][`r${i}`] as string | null);
    }
    priorRanks.forEach((r, i) => {
      // Coalesce a null ancestor rank to "" — the Unclassified bucket for that rank,
      // same convention filterToSql/matchesFilter already use, not an error case.
      const v = values[i];
      segments.push({ rank: r, value: v == null ? "" : String(v).toLowerCase() });
    });
  }
  segments.push({ rank, value });
  return buildDynamicNodeId(leafRoot, segments);
}

// Ranks in the order suggestTaxa prefers them, and the priority integer the SQL below
// dedupes/sorts on. Genus is last for both reasons: it's the finest rank, and (unlike
// the other three) its name universe is enormous — a two-letter prefix matches thousands
// of genera, so without an explicit tier it would crowd the higher ranks out of a
// three-slot dropdown purely on the "shortest name wins" tie-break (typing "chi" would
// surface a handful of 4-letter genera instead of Chiroptera).
export const SUGGEST_RANKS: DynamicRank[] = ["class", "order", "family", "genus"];

// Recognize a taxon (class / order / family / genus) the user is typing, so the search
// bar can offer "Browse Felidae → " above the species hits. All four are ranks
// resolveWhere()'s arbitrary-rank branch matches on AND the live drilldown enumerates,
// so every suggestion lands on a view that can actually list species. Prefix-matches the
// DISTINCT rank names in the assessed ∪ unassessed parquets (already warm in the search
// hot path; class/order/family are pre-lowercased at build time, genus is derived from
// scientific_name via GENUS_SQL), so it never full-scans species/. A rank with zero
// assessed and zero GBIF-observed species won't surface — acceptable: those are exactly
// the taxa a user wouldn't browse to, and the direct species/synonym search still
// answers by name.
// rank-index.parquet from syncs before taxon common names were indexed has no taxon /
// common columns; there every row is the taxon's own name and carries no common name.
let rankTaxonCols: Promise<string> | null = null;
function rankIndexTaxonCols(conn: DuckDBConnection): Promise<string> {
  rankTaxonCols ??= conn.runAndReadAll(`DESCRIBE SELECT * FROM read_parquet('${parquetUri("rank-index.parquet")}')`)
    .then((r) => (r.getRowObjects().some((c) => c.column_name === "taxon") ? "taxon, common" : "name AS taxon, NULL AS common"))
    .catch(() => { rankTaxonCols = null; return "name AS taxon, NULL AS common"; });
  return rankTaxonCols;
}

export async function suggestTaxa(query: string, limit = 3): Promise<TaxonSuggestion[]> {
  if (query.length < 2) return [];
  const conn = await getConn();
  const q = query.toLowerCase();
  const lim = Math.min(Math.max(limit, 1), 10);
  const genusRp = SUGGEST_RANKS.indexOf("genus");
  // Exact match first, then shortest (closest) name, then alphabetical — per tier, so
  // the JS merge below can hand the genus tier its own reserved slot. QUALIFY caps each
  // tier at `lim` rows, so a flood of genus prefix matches never has to be materialized
  // or shipped back.
  const order = `(name = $q) DESC, length(name), name`;
  const tail = `
    QUALIFY row_number() OVER (PARTITION BY rp = ${genusRp} ORDER BY ${order}) <= ${lim * 2}
    ORDER BY rp = ${genusRp}, ${order}`;

  // rank-index.parquet is one row per name, sorted by it, so this is a pruned range read
  // of a ~1MB file — no GROUP BY, and no materialized table needed, which is what makes
  // the taxon half of the dropdown fast on a cold container too. It also carries the
  // lineage resolveTaxonSuggestionNode would otherwise have to look up per suggestion.
  // Falls back to the scanned/materialized rank names when the sync predates the index.
  let rows: Record<string, unknown>[] | null = null;
  try {
    rows = (await conn.runAndReadAll(
      `SELECT name, rp, taxon_group, class_name, order_name, family, true AS has_lineage,
              ${await rankIndexTaxonCols(conn)}
       FROM read_parquet('${parquetUri("rank-index.parquet")}')
       WHERE name >= $q AND name < $q || chr(1114111)${tail}`, { q })).getRowObjects();
  } catch { /* not in this sync prefix — fall through */ }

  if (!rows) {
    // Same answer the pre-aggregation above bakes in, computed on the fly: min() of a
    // STRUCT compares field by field in declaration order, so the coarsest rank wins and
    // an equal-rank tie goes to the alphabetically first taxon group. The arg_min(
    // taxon_group, rp) this replaced left that tie to parallel aggregation order, which
    // varied BETWEEN RUNS on identical data — the genus "×" is in both mosses and
    // flowering plants, and two identical searches could offer to browse it in either.
    rows = (await conn.runAndReadAll(
      `SELECT name, rp, taxon_group, NULL AS class_name, NULL AS order_name, NULL AS family,
              false AS has_lineage, name AS taxon, NULL AS common FROM (
         SELECT name, (min(s)).rp AS rp, (min(s)).tg AS taxon_group
         FROM (SELECT name, {'rp': rp, 'tg': taxon_group} AS s
               FROM ${await rankSource(conn)} WHERE name LIKE $q || '%')
         GROUP BY name
       )${tail}`, { q })).getRowObjects();
  }

  // Rows are in the SQL's order (higher ranks, then genus, each capped at 2 × lim — a
  // taxon can match by its own name AND a common name, so pickTaxa de-duplicates before
  // taking lim). One slot goes to the best genus whenever there is one, so "urs" shows
  // both Ursidae and Ursus; an exact match leads. pickTaxa is shared with the browser's
  // search shards (lib/search-shards/rank.ts), so both choose identically.
  const withNodes = await Promise.all(rows.map(async (r) => {
    const taxon = String(r.taxon ?? r.name);
    const rank = SUGGEST_RANKS[Number(r.rp)];
    return {
      name: String(r.name), rp: Number(r.rp), rank, taxon, common: str(r.common),
      // rank-index.parquet rows carry the lineage; fallback rows don't and pass null, so
      // the lookup still runs. Flagged explicitly rather than inferred from the columns
      // being null — a taxon with no class/order/family at all is a real, indexed row.
      nodeId: await resolveTaxonSuggestionNode(conn, rank, taxon, String(r.taxon_group),
        r.has_lineage ? { class_name: str(r.class_name), order_name: str(r.order_name), family: str(r.family) } : null),
    };
  }));
  return pickTaxa(withNodes, q, lim);
}

// ─── Credit candidates ──────────────────────────────────────────────────────

const creditSources = new Map<string, Promise<CreditSource>>();

/**
 * One group's assessed species and their published histories, for the credit
 * candidates panel. Two reads per group per warm container: assessed.parquet's
 * rows in the group, and their assessments.parquet history.
 */
export function getCreditSource(group: string): Promise<CreditSource> {
  let p = creditSources.get(group);
  if (!p) {
    p = (async () => {
      const conn = await getConn();
      const rows = (await conn.runAndReadAll(`
        SELECT id, assessment_id, scientific_name, class_name, order_name, family, iucn_category,
               CAST(assessment_date AS VARCHAR) AS assessment_date, year_published, countries
        FROM read_parquet('${parquetUri("assessed.parquet")}') WHERE taxon_group = $g`, { g: group })).getRowObjects();
      const hist = (await conn.runAndReadAll(`
        SELECT h.sis_taxon_id, h.id, h."year", h.category, h."date", h.assessors, h.reviewers, h.facilitators
        FROM read_parquet('${parquetUri("assessments.parquet")}') h
        WHERE h.sis_taxon_id IN (SELECT id FROM read_parquet('${parquetUri("assessed.parquet")}') WHERE taxon_group = $g)
        ORDER BY h.sis_taxon_id, h.seq`, { g: group })).getRowObjects();
      const history: HistoryMap = {};
      for (const h of hist) {
        (history[String(h.sis_taxon_id)] ??= []).push({
          id: Number(h.id), year: String(h.year ?? ""), category: String(h.category ?? ""), date: str(h.date),
          assessors: str(h.assessors), reviewers: str(h.reviewers), facilitators: str(h.facilitators),
        });
      }
      return {
        rows: rows.map((r) => ({
          sis_taxon_id: Number(r.id), assessment_id: Number(r.assessment_id), scientific_name: String(r.scientific_name),
          class_name: str(r.class_name), order_name: str(r.order_name), family: str(r.family),
          category: String(r.iucn_category ?? ""), assessment_date: str(r.assessment_date),
          year_published: String(r.year_published ?? ""), countries: splitList(r.countries),
        })),
        history,
      };
    })().catch((e) => { creditSources.delete(group); throw e; });
    creditSources.set(group, p);
  }
  return p;
}
