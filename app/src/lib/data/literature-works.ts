/**
 * The OpenAlex works behind a species' literature count (the sync's
 * paper_works, lists/literature-works.parquet), newest first.
 */
import { getConn, parquetUri } from "./species-duckdb";

export interface LiteratureWorksQuery {
  /** The assessed species, or else the unassessed CoL species. */
  sisTaxonId?: number;
  colId?: string;
  /** The day after the assessment (YYYY-MM-DD): only the works counted as New. */
  since?: string;
  limit: number;
}

/** A counted work and its paper's date as the count has it: YYYY-MM-DD, or the year alone where that's all there is. */
export interface DatedWork {
  work: bigint;
  date: string | null;
}

/**
 * Up to `limit` work numbers (W123 → 123), newest first, and how many there are
 * in all. "Since" is decided as the count decides it: by date where a work has
 * one, else by year (a work dated only to the assessment's year isn't new).
 */
export async function getLiteratureWorks(q: LiteratureWorksQuery): Promise<{ works: bigint[]; dated: DatedWork[] }> {
  const conn = await getConn();
  const where = [q.sisTaxonId != null ? "sis_taxon_id = $sis" : "col_id = $col"];
  const params: Record<string, string | number> = q.sisTaxonId != null ? { sis: q.sisTaxonId } : { col: q.colId! };
  if (q.since) {
    where.push(`CASE WHEN publication_date IS NOT NULL
                  THEN publication_date >= CAST($since AS DATE) AND publication_date <= current_date
                  ELSE publication_year > year(CAST($since AS DATE) - INTERVAL 1 DAY) AND publication_year <= year(current_date) END`);
    params.since = q.since;
  }
  const rows = (await conn.runAndReadAll(`
    SELECT work, coalesce(CAST(publication_date AS VARCHAR), CAST(publication_year AS VARCHAR)) AS date
    FROM (SELECT DISTINCT work, publication_date, publication_year FROM '${parquetUri("literature-works.parquet")}' WHERE ${where.join(" AND ")})
    ORDER BY publication_date DESC NULLS LAST, publication_year DESC, work DESC
    LIMIT ${Math.max(1, Math.floor(q.limit))}`, params)).getRowObjects();
  const dated = rows.map((r) => ({ work: BigInt(r.work as bigint), date: (r.date as string | null) ?? null }));
  return { works: dated.map((d) => d.work), dated };
}
