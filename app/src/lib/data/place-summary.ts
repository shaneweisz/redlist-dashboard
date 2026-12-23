/**
 * A place's species by the dashboard's lists (lib/place-summary.ts): one
 * query over the assessed and awaiting lists for the keys GBIF returned.
 */
import { getConn, parquetUri } from "@/lib/data/species-duckdb";
import { sqlLit } from "@/lib/taxonomy-sql";
import type { PlaceSummary } from "@/lib/place-summary";

export async function placeSummary(keys: readonly string[]): Promise<PlaceSummary> {
  if (!keys.length) return { groups: {}, listed: 0 };
  const conn = await getConn();
  const rows = (await conn.runAndReadAll(`
    WITH k AS (SELECT unnest([${keys.map((key) => sqlLit(String(key))).join(",")}]) AS key),
    -- As the browser applies the place: a row with no link to GBIF's records matches none.
    a AS (SELECT taxon_group AS g, gbif_species_key AS key, iucn_category IN ('CR', 'EN', 'VU') AS threatened
          FROM read_parquet('${parquetUri("assessed.parquet")}')
          WHERE gbif_species_key IN (SELECT key FROM k) AND count_note IS DISTINCT FROM 'unlinked'),
    n AS (SELECT taxon_group AS g, gbif_species_key AS key
          FROM read_parquet('${parquetUri("ne.parquet")}') WHERE gbif_species_key IN (SELECT key FROM k))
    SELECT g, 'assessed' AS kind, count(*) AS c, count(*) FILTER (threatened) AS t FROM a GROUP BY 1
    UNION ALL SELECT g, 'awaiting', count(*), 0 FROM n GROUP BY 1
    UNION ALL SELECT NULL, 'listed', count(DISTINCT key), 0 FROM (SELECT key FROM a UNION ALL SELECT key FROM n)`)).getRowObjects();
  const summary: PlaceSummary = { groups: {}, listed: 0 };
  for (const row of rows) {
    if (row.kind === "listed") { summary.listed = Number(row.c); continue; }
    const counts = (summary.groups[String(row.g)] ??= [0, 0, 0]);
    if (row.kind === "assessed") { counts[0] = Number(row.c); counts[1] = Number(row.t); }
    else counts[2] = Number(row.c);
  }
  return summary;
}
