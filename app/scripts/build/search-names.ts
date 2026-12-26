/**
 * The names the search shards hold, as two temp tables made from the sync's search
 * indexes. build-search-shards.ts writes the shards from them, and
 * check-search-shards.ts checks the shards against them.
 *
 * Made here rather than in the sync so that a change to how names match needs no resync.
 */
import type { DuckDBConnection } from "@duckdb/node-api";
import { parquetUri } from "../../src/lib/data/species-duckdb";
import { APOSTROPHES, SPACES } from "../../src/lib/search-shards/format";

/** foldName (lib/search-shards/format.ts), in SQL. */
export const foldSql = (sql: string) =>
  `trim(regexp_replace(regexp_replace(lower(${sql}), '${APOSTROPHES}', '''', 'g'), '${SPACES}', ' ', 'g'))`;

/**
 * search_names: name-index.parquet, folded, with a common name found from any of its
 * words to its end. The index holds its later words one by one ("ground", "hornbill"),
 * so "ground hornbill" missed the Northern Ground-hornbill.
 *
 * n is the name searched; cl and sl the folded common and scientific names it ranks by.
 */
export async function createSearchNames(conn: DuckDBConnection): Promise<void> {
  const index = `read_parquet('${parquetUri("name-index.parquet")}')`;
  // Syncs before every CoL common name was indexed have no rank_name; there each row ranks by the display name.
  const hasRankName = (await conn.runAndReadAll(`DESCRIBE SELECT * FROM ${index}`))
    .getRowObjects().some((c) => c.column_name === "rank_name");
  await conn.run(`
    CREATE OR REPLACE TEMP TABLE search_names AS
    WITH names AS (
      SELECT * EXCLUDE (name_lo), ${foldSql("name_lo")} AS n,
             ${foldSql(hasRankName ? "rank_name" : "common_name")} AS cl, ${foldSql("scientific_name")} AS sl
      FROM ${index} WHERE name_kind NOT IN (3, 5)
    ), phrases AS (
      -- Kinds 3 and 5: the common name, or another one, from a later word on.
      SELECT * EXCLUDE (words, i) REPLACE (
        CASE WHEN name_kind = 1 THEN 3 ELSE 5 END AS name_kind, array_to_string(words[i:], ' ') AS n)
      FROM (SELECT *, unnest(range(2, len(words) + 1)) AS i
            FROM (SELECT *, string_split(n, ' ') AS words FROM names WHERE name_kind IN (1, 4)))
    )
    SELECT * FROM (FROM names UNION ALL BY NAME FROM phrases)
    WHERE length(n) >= 2
    -- Names that fold alike ("Ground-hornbill", "Ground Hornbill") are one: the display name's.
    QUALIFY row_number() OVER (PARTITION BY assessed, id, col_id, scientific_name, n, cl ORDER BY name_kind, matched_name) = 1
    ORDER BY n`);
}

/**
 * other_names: scientific names that lead to a species but are in no list's name index,
 * searched only when search_names has nothing. The old names of assessed species, and
 * the species awaiting assessment that GBIF has no records for. Needs search_names.
 */
export async function createOtherNames(conn: DuckDBConnection): Promise<void> {
  await conn.run(`
    CREATE OR REPLACE TEMP TABLE other_names AS
    WITH current AS (SELECT * FROM search_names WHERE name_kind = 0)
    SELECT * FROM (
      SELECT ${foldSql("s.synonym_name")} AS n, s.synonym_name AS matched_synonym, NULL AS row_key,
             -- Not its counts, countries or assessment: a third of the files, and the species' page loads them.
             c.id, c.assessed, c.scientific_name, c.common_name, c.taxon_group, c.category, c.class_name, c.order_name, c.family
      FROM read_parquet('${parquetUri("synonym-index.parquet")}') s
      JOIN current c ON c.assessed AND c.id = s.sis_id
      UNION ALL BY NAME
      SELECT ${foldSql("scientific_name")} AS n, row_key, col_id, scientific_name, taxon_group,
             class_name, order_name, family, 'NE' AS category, false AS assessed
      FROM read_parquet('${parquetUri("species/**/*.parquet")}', hive_partitioning = true)
      WHERE described AND awaiting
    )
    WHERE length(n) >= 3 AND n NOT IN (SELECT n FROM current)
    QUALIFY row_number() OVER (PARTITION BY n, id, row_key ORDER BY matched_synonym) = 1
    ORDER BY n`);
}
