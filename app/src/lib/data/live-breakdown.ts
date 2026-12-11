/**
 * The "# Described Species" popover's breakdown (col-breakdown.ts) for a
 * dynamic taxonomic-drilldown node (dynamic-taxon.ts), computed when the
 * popover opens; official and SSC nodes have theirs precomputed by the sync.
 */
import { getConn, parquetUri, ensureNeHelpers } from "./species-duckdb";
import { ensureVernacularNamesLoaded } from "./vernacular-names";
import {
  computeBreakdownEntry,
  type BreakdownEntry,
  type BreakdownQueryContext,
} from "./col-breakdown";
import { dynamicNodeFilter, isDynamicNodeId, dynamicNodeMatchValue, parseDynamicNodeId } from "@/lib/dynamic-taxon";
import { NODE_INDEX } from "@/lib/taxonomy-utils";
import { sqlLit, type NodeFilter } from "@/lib/taxonomy-sql";

/**
 * Resolves each (rank, name) pair to its Catalogue of Life accepted taxon id via
 * taxa.parquet — the same match rule scripts/sync/precomputed/col-taxon-ids.ts uses to
 * build the precomputed static-tree snapshot (COL_TAXON_IDS in
 * col-taxon-ids.json), just run live for names that snapshot can't cover: a
 * dynamic node's own ancestor chain (e.g. "Genus: Chaetodipus") is reached
 * purely through live order/family/genus enumeration, never referenced by any
 * static SpeciesFilter, so it's never in that build-time snapshot. Cheap point
 * lookups (a handful of names per popover).
 */
async function resolveLiveColTaxonIds(
  conn: Awaited<ReturnType<typeof getConn>>,
  taxaPath: string,
  pairs: { rank: string; name: string }[],
): Promise<Record<string, string>> {
  if (!pairs.length) return {};
  const values = pairs.map((p) => `(${sqlLit(p.rank)}, ${sqlLit(p.name.toLowerCase())})`).join(", ");
  const rows = await (await conn.run(`
    WITH pairs(rank, name) AS (VALUES ${values})
    SELECT p.rank AS rank, p.name AS name, b.col_id AS col_id
    FROM pairs p
    JOIN read_parquet('${taxaPath}') b ON b.rank = p.rank AND lower(b.scientific_name) = p.name AND b.status = 'accepted'
  `)).getRowObjects();
  const map: Record<string, string> = {};
  for (const r of rows) map[`${r.rank}:${r.name}`] = String(r.col_id);
  return map;
}

/**
 * One breakdown entry for a dynamic node's own (whole) filter — mirrors
 * precomputed/summaries.ts's isExcludeOnlyCatchAll case (a single bucket keyed by
 * the node's own name), since a dynamic node's live-enumerated siblings are
 * already each their own separate node/request, not multiple names under one
 * parent the way a static multi-name SSC group is.
 */
export async function getLiveBreakdown(nodeId: string): Promise<{ breakdown: BreakdownEntry } | null> {
  const filter: NodeFilter | undefined = isDynamicNodeId(nodeId) ? (dynamicNodeFilter(nodeId) ?? undefined) : NODE_INDEX.get(nodeId)?.filter;
  if (!filter) return null;

  ensureVernacularNamesLoaded();
  const conn = await getConn();
  await ensureNeHelpers(conn); // ne_assessed_col_ids
  const ctx: BreakdownQueryContext = {
    conn,
    speciesGlob: parquetUri("species/**/*.parquet"),
    assessedPath: parquetUri("assessed.parquet"),
    assessedCidsTable: "ne_assessed_col_ids",
  };
  // The raw matchable value ("muridae"), not the display name ("Muridae (mice)"):
  // it becomes BreakdownEntry.name, which the species panel compares with a
  // row's own family/order_name, so a display name would match nothing.
  const name = isDynamicNodeId(nodeId) ? dynamicNodeMatchValue(nodeId) : (NODE_INDEX.get(nodeId)?.name ?? nodeId);
  return { breakdown: await computeBreakdownEntry(ctx, name, filter, isDynamicNodeId(nodeId) ? undefined : nodeId) };
}

/**
 * CoL taxon ids for every real (non-Unclassified) segment of a dynamic node's
 * own ancestor chain (e.g. "rodentia"/"heteromyidae"/"chaetodipus"), resolved
 * live via resolveLiveColTaxonIds. Separate from getLiveBreakdown so the
 * ancestor-chain links light up without waiting for the counts. Throws if taxa.parquet can't be read: the route answers with an
 * empty map (unlinked plain text) but, knowing it was a failure, uncached.
 */
export async function getLiveColTaxonIds(nodeId: string): Promise<Record<string, string>> {
  if (!isDynamicNodeId(nodeId)) return {};
  const segments = parseDynamicNodeId(nodeId)?.segments ?? [];
  const pairs = segments.filter((s) => s.value !== "").map((s) => ({ rank: s.rank, name: s.value }));
  if (!pairs.length) return {};
  const conn = await getConn();
  return resolveLiveColTaxonIds(conn, parquetUri("taxa.parquet"), pairs);
}
