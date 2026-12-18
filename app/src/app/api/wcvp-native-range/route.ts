import { NextRequest, NextResponse } from "next/server";
import { CACHE_5M } from "@/lib/cache-headers";
import { apiError } from "@/lib/api-response";
import { getConn, parquetUri } from "@/lib/data/species-duckdb";

/**
 * A vascular plant's native countries (ISO 3166-1 alpha-2) in Kew's World
 * Checklist of Vascular Plants: the "POWO" native-range source in
 * OccurrenceMapRow.tsx, beside the Red List's own (`s.countries`).
 *
 * The plant is found by the sync's match, never by a bare name (plants have
 * homonyms; docs/specs/described-lists.md, "Matching: WCVP"):
 *   ?sis=   an assessed species: the WCVP species its assessment matches. One
 *           WCVP holds as a subspecies, a variety or a synonym of a wider
 *           species gets that species, whose range is the wider.
 *   ?name=  a species with no global assessment (awaiting one, or assessed
 *           for a region only, when ?sis= finds no row): the accepted taxon
 *           of that name, else the one species WCVP holds it as a synonym of;
 *           none if several have it.
 *
 * Returns `countries` (null when WCVP has none), `powoId` (the taxon's page:
 * https://powo.science.kew.org/taxon/urn:lsid:ipni.org:names:{powoId}) and
 * `name`, the WCVP taxon the countries are of.
 */
export async function GET(request: NextRequest) {
  const sis = request.nextUrl.searchParams.get("sis");
  const name = request.nextUrl.searchParams.get("name");
  if ((sis && !/^\d{1,12}$/.test(sis)) || (name && name.length > 200) || (!sis && !name)) {
    return NextResponse.json({ error: "sis or name parameter is required" }, { status: 400 });
  }
  try {
    const conn = await getConn();
    const native = `read_parquet('${parquetUri("native-countries.parquet")}')`;
    let rows: Record<string, unknown>[] = [];
    const assessed = sis ? Number((await conn.runAndReadAll(
      `SELECT count(*) AS n FROM read_parquet('${parquetUri("assessed.parquet")}') WHERE id = $sis`, { sis: Number(sis) })).getRowObjects()[0].n) > 0 : false;
    if (assessed) {
      rows = (await conn.runAndReadAll(
        `SELECT n.list_id, n.name, n.countries FROM ${native} n
         JOIN (SELECT coalesce(list_id, CASE WHEN list_note IN ('subspecies of', 'synonym of') THEN split_part(list_related_ids, ';', 1) END) AS list_id
               FROM read_parquet('${parquetUri("assessed.parquet")}') WHERE id = $sis) a USING (list_id)`,
        { sis: Number(sis) })).getRowObjects();
    } else if (name) {
      rows = (await conn.runAndReadAll(`SELECT list_id, name, countries FROM ${native} WHERE name = $name`, { name })).getRowObjects();
      if (rows.length === 0) {
        rows = (await conn.runAndReadAll(
          `SELECT n.list_id, n.name, n.countries FROM ${native} n
           JOIN (SELECT DISTINCT list_id FROM read_parquet('${parquetUri("list_synonyms.parquet")}') WHERE list = 'wcvp' AND name = $name) s USING (list_id)`,
          { name })).getRowObjects();
      }
      if (rows.length > 1) rows = [];
    }
    // A DuckDB LIST comes back as { items: [...] }.
    const r = rows[0] as { list_id: string; name: string; countries: { items: string[] } | null } | undefined;
    return NextResponse.json({ countries: r?.countries?.items ?? null, powoId: r?.list_id ?? null, name: r?.name ?? null }, { headers: CACHE_5M });
  } catch (error) {
    return apiError("wcvp-native-range", error, { message: "Native range lookup failed" });
  }
}
