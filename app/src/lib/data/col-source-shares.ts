/**
 * A taxon's described species by the Catalogue of Life source they come from
 * (MolluscaBase, the Reptile Database, ...), for the # Described popover's
 * Source line (issue #749): how many from each, and, behind each count, the
 * species themselves, so a reader can check them against the source. Counted
 * live over species/, as the popover's live breakdown is, for any node:
 * official, SSC or a dynamic drill-down.
 */
import { ensureNeHelpers, getConn, parquetUri } from "./species-duckdb";
import { dynamicNodeFilter, isDynamicNodeId } from "@/lib/dynamic-taxon";
import { NODE_INDEX } from "@/lib/taxonomy-utils";
import { filterToSql, type NodeFilter } from "@/lib/taxonomy-sql";
import { nameColSourceShares, type ColSourceShare, type ColSourceSpeciesPage, type ColSourcesFile } from "@/lib/col-sources";
import COL_SOURCES from "@/config/col-sources.json";

/** The node's described species, as SQL over species/; null for an unknown node. */
function describedWhere(nodeId: string): string | null {
  const dynamic = isDynamicNodeId(nodeId);
  const filter: NodeFilter | undefined = dynamic ? (dynamicNodeFilter(nodeId) ?? undefined) : NODE_INDEX.get(nodeId)?.filter;
  if (!filter) return null;
  // nodeId only for a real node, as the breakdown passes it (a CoL name override is per node).
  return `described AND ${filterToSql(filter, dynamic ? undefined : nodeId)}`;
}

const SPECIES = () => `read_parquet('${parquetUri("species/**/*.parquet")}', hive_partitioning=true)`;

export async function getColSourceShares(nodeId: string): Promise<ColSourceShare[] | null> {
  const where = describedWhere(nodeId);
  if (!where) return null;
  const conn = await getConn();
  const rows = await (await conn.run(`
    SELECT source_id AS key, count(*)::INTEGER AS n FROM ${SPECIES()} WHERE ${where} GROUP BY 1`)).getRowObjects();
  return nameColSourceShares(rows.map((r) => ({ key: String(r.key), n: Number(r.n) })), COL_SOURCES as ColSourcesFile);
}

export interface ColSourceSpeciesQuery {
  /** Part of the name, any case. */
  q?: string;
  /** By name (A-Z), or by described year in `dir`, undated last. */
  sort?: "name" | "year";
  dir?: "asc" | "desc";
  offset?: number;
  limit?: number;
}

/**
 * One page of the node's described species from one source, newest first by
 * default (alphabetical put the same few genera first in every list). Paged
 * here rather than in the browser: one source can hold 90,000 species.
 */
export async function getColSourceSpecies(nodeId: string, source: string, opts: ColSourceSpeciesQuery = {}): Promise<ColSourceSpeciesPage | null> {
  const where = describedWhere(nodeId);
  if (!where) return null;
  const conn = await getConn();
  await ensureNeHelpers(conn);
  const params: Record<string, string> = { src: source };
  let filter = `${where} AND source_id = $src`;
  const q = opts.q?.trim();
  if (q) { filter += ` AND contains(lower(scientific_name), $q)`; params.q = q.toLowerCase(); }
  const dir = opts.dir === "asc" ? "ASC" : "DESC";
  const order = opts.sort === "name" ? "scientific_name" : `described_year ${dir} NULLS LAST, scientific_name`;
  const limit = Math.min(Math.max(1, opts.limit ?? 10), 100);
  const offset = Math.max(0, opts.offset ?? 0);
  const rows = (await conn.runAndReadAll(`
    WITH s AS (SELECT col_id, scientific_name, authorship, described_year FROM ${SPECIES()} WHERE ${filter})
    SELECT s.*, s.col_id IN (SELECT col_id FROM ne_assessed_col_ids) AS assessed, count(*) OVER () AS total
    FROM s ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`, params)).getRowObjects();
  const total = rows.length ? Number(rows[0].total) : 0;
  return {
    total,
    species: rows.map((r) => ({
      colId: String(r.col_id),
      name: String(r.scientific_name),
      authorship: r.authorship == null ? null : String(r.authorship),
      year: r.described_year == null ? null : Number(r.described_year),
      assessed: Boolean(r.assessed),
    })),
  };
}
