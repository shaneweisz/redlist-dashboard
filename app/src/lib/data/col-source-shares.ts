/**
 * A taxon's described species by the Catalogue of Life source they come from
 * (MolluscaBase, the Reptile Database, ...), for the # Described popover's
 * Source line (issue #749). Counted live over species/, as the popover's live
 * breakdown is, for any node: official, SSC or a dynamic drill-down.
 */
import { getConn, parquetUri } from "./species-duckdb";
import { dynamicNodeFilter, isDynamicNodeId } from "@/lib/dynamic-taxon";
import { NODE_INDEX } from "@/lib/taxonomy-utils";
import { filterToSql, type NodeFilter } from "@/lib/taxonomy-sql";
import { nameColSourceShares, type ColSourceShare, type ColSourcesFile } from "@/lib/col-sources";
import COL_SOURCES from "@/config/col-sources.json";

export async function getColSourceShares(nodeId: string): Promise<ColSourceShare[] | null> {
  const dynamic = isDynamicNodeId(nodeId);
  const filter: NodeFilter | undefined = dynamic ? (dynamicNodeFilter(nodeId) ?? undefined) : NODE_INDEX.get(nodeId)?.filter;
  if (!filter) return null;
  const conn = await getConn();
  // nodeId only for a real node, as the breakdown passes it (a CoL name override is per node).
  const rows = await (await conn.run(`
    SELECT source_id AS key, count(*)::INTEGER AS n
    FROM read_parquet('${parquetUri("species/**/*.parquet")}', hive_partitioning=true)
    WHERE described AND ${filterToSql(filter, dynamic ? undefined : nodeId)}
    GROUP BY 1`)).getRowObjects();
  return nameColSourceShares(rows.map((r) => ({ key: String(r.key), n: Number(r.n) })), COL_SOURCES as ColSourcesFile);
}
