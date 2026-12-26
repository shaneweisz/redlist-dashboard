/**
 * The names the search shards hold, as two temp tables made from the sync's search
 * indexes. build-search-shards.ts writes the shards from them, and
 * check-search-shards.ts checks the shards against them.
 *
 * Made here rather than in the sync so that a change to how names match needs no resync.
 */
import type { DuckDBConnection } from "@duckdb/node-api";
import { parquetUri } from "../../src/lib/data/species-duckdb";
import { DROPPED, SPACES } from "../../src/lib/search-shards/format";

const dropSql = (sql: string) => `regexp_replace(${sql}, '${DROPPED.replaceAll("'", "''")}', '', 'g')`;
/** foldName (lib/search-shards/format.ts), in SQL. */
export const foldSql = (sql: string) =>
  `trim(regexp_replace(${dropSql(`lower(${sql})`)}, '${SPACES}', ' ', 'g'))`;

/**
 * search_names: name-index.parquet, folded, with a common name found from any of its
 * words to its end. The index holds its later words one by one ("ground", "hornbill"),
 * so "ground hornbill" missed the Northern Ground-hornbill.
 *
 * n is the name searched; cl and sl the folded common and scientific names it ranks by;
 * hy whether it starts after a hyphen, which ranks it below one after a space: "nightjar"
 * is for the nightjars before the owlet-nightjars.
 */
export async function createSearchNames(conn: DuckDBConnection, uri = parquetUri): Promise<void> {
  const index = `read_parquet('${uri("name-index.parquet")}')`;
  // Syncs before every CoL common name was indexed have no rank_name; there each row ranks by the display name.
  const hasRankName = (await conn.runAndReadAll(`DESCRIBE SELECT * FROM ${index}`))
    .getRowObjects().some((c) => c.column_name === "rank_name");
  await conn.run(`
    CREATE OR REPLACE TEMP TABLE search_names AS
    WITH names AS (
      SELECT * EXCLUDE (name_lo), ${foldSql("name_lo")} AS n,
             ${foldSql(hasRankName ? "rank_name" : "common_name")} AS cl, ${foldSql("scientific_name")} AS sl,
             false AS hy, ${dropSql("matched_name")} AS spelt
      FROM ${index} WHERE name_kind NOT IN (3, 5)
    ), phrases AS (
      -- Kinds 3 and 5: the common name, or another one, from a later word on.
      SELECT * EXCLUDE (words, i) REPLACE (
        CASE WHEN name_kind = 1 THEN 3 ELSE 5 END AS name_kind, array_to_string(words[i:], ' ') AS n,
        -- The character before it. The name as spelt is as long as folded, but for a run of spaces.
        length(spelt) = length(n) AND spelt[length(array_to_string(words[:i - 1], ' ')) + 1] NOT IN (' ', chr(160)) AS hy)
      FROM (SELECT *, unnest(range(2, len(words) + 1)) AS i
            FROM (SELECT *, string_split(n, ' ') AS words FROM names WHERE name_kind IN (1, 4)))
    )
    SELECT * EXCLUDE (spelt) REPLACE (bool_and(hy) OVER same AS hy)
    FROM (FROM names UNION ALL BY NAME FROM phrases)
    WHERE length(n) >= 2
    -- Names that fold alike ("Ground-hornbill", "Ground Hornbill") are one: the display name's.
    WINDOW same AS (PARTITION BY assessed, id, col_id, scientific_name, n, cl)
    QUALIFY row_number() OVER (same ORDER BY name_kind, matched_name) = 1
    ORDER BY n`);
}

/**
 * other_names: scientific names that lead to a species but are in no list's name index,
 * searched only when search_names has nothing: old names, and the species awaiting
 * assessment that GBIF has no records for. Needs search_names.
 *
 * To keep the files small, an awaiting species' old subspecies and varieties are left out,
 * but for those whose species name nothing else has: CoL holds Polygonum cuspidatum, the
 * Japanese knotweed, only as its varieties. The others are found by their
 * epithet too, where no current name starts with that (it would never be read).
 */
export async function createOtherNames(conn: DuckDBConnection, uri = parquetUri): Promise<void> {
  await conn.run(`
    CREATE OR REPLACE TEMP TABLE other_names AS
    WITH current AS (SELECT * FROM search_names WHERE name_kind = 0),
    old AS (
      SELECT *, ${foldSql("synonym_name")} AS n, synonym_name AS matched_synonym
      FROM read_parquet('${uri("synonym-index.parquet")}')
    ),
    binomials AS (SELECT n FROM old WHERE len(string_split(n, ' ')) = 2 UNION SELECT n FROM current),
    awaiting AS (
      SELECT row_key, col_id, scientific_name, taxon_group, class_name, order_name, family, 'NE' AS category, false AS assessed
      FROM read_parquet('${uri("species/**/*.parquet")}', hive_partitioning = true)
      WHERE described AND awaiting
    ),
    full_names AS (SELECT * FROM (
      SELECT old.n, matched_synonym, NULL AS row_key, true AS by_epithet,
             -- Not its counts, countries or assessment: a third of the files, and the species' page loads them.
             c.id, c.assessed, c.scientific_name, c.common_name, c.taxon_group, c.category, c.class_name, c.order_name, c.family
      FROM old JOIN current c ON c.assessed AND c.id = old.sis_id
      UNION ALL BY NAME
      SELECT old.n, matched_synonym, a.*, c.common_name, false AS by_epithet
      FROM old JOIN awaiting a ON a.col_id = old.accepted_col_id
      LEFT JOIN current c ON NOT c.assessed AND c.col_id = a.col_id
      WHERE old.sis_id IS NULL AND (len(string_split(old.n, ' ')) = 2
        OR array_to_string(string_split(old.n, ' ')[:2], ' ') NOT IN (FROM binomials))
      UNION ALL BY NAME
      SELECT *, ${foldSql("scientific_name")} AS n, true AS by_epithet FROM awaiting
    ) WHERE n NOT IN (SELECT n FROM current)),
    epithets AS (SELECT DISTINCT split_part(n, ' ', 2) AS e FROM full_names WHERE by_epithet),
    -- The first current name at or after an epithet starts with it, if any does.
    unread AS (
      SELECT e FROM epithets ASOF LEFT JOIN (SELECT DISTINCT n AS name FROM search_names) ON name >= e
      WHERE name IS NULL OR NOT starts_with(name, e)
    )
    SELECT * EXCLUDE (by_epithet) FROM (
      FROM full_names
      UNION ALL BY NAME
      SELECT * REPLACE (split_part(n, ' ', 2) AS n) FROM full_names WHERE by_epithet AND split_part(n, ' ', 2) IN (FROM unread)
    )
    WHERE length(n) >= 3
    QUALIFY row_number() OVER (PARTITION BY n, id, row_key ORDER BY matched_synonym) = 1
    ORDER BY n`);
}
