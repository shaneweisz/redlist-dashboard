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

/** The epithet without its gender: "mitis" and "mite" are one. */
const epithetSql = (sql: string) => `regexp_replace(split_part(${foldSql(sql)}, ' ', 2), '(us|um|a|is|e|er|ra|rum)$', '')`;

/**
 * other_names: scientific names that lead to a species but are in no list's name index,
 * searched only when search_names has nothing: old names, and the species awaiting
 * assessment that GBIF has no records for. Needs search_names.
 *
 * - A name CoL holds only as its subspecies or varieties is added without them, for each
 *   species they are of: Polygonum cuspidatum, the Japanese knotweed.
 * - To keep the files small, an awaiting species' old subspecies and varieties are
 *   otherwise left out. The rest are found by their epithet too, where no current name
 *   starts with that (it would never be read).
 *
 * A virus's name can have any number of words, and is always whole.
 *
 * o orders the species one name leads to: its own; the one whose nominate variety it is
 * ("var. cuspidatum"); one that kept the epithet; an assessed one; the most recorded.
 */
export async function createOtherNames(conn: DuckDBConnection, uri = parquetUri): Promise<void> {
  await conn.run(`
    CREATE OR REPLACE TEMP TABLE other_names AS
    WITH current AS (SELECT * FROM search_names WHERE name_kind = 0),
    old AS (
      -- words: of the name as written ("bursa-pastoris" is one), less a subgenus and a hybrid's ×.
      SELECT *, len(words) > 2 AND NOT regexp_matches(matched_synonym, '(?i)(virus|viroid|satellite|phage)( |$)') AS below_species
      FROM (SELECT *, ${foldSql("synonym_name")} AS n, synonym_name AS matched_synonym, string_split(trim(regexp_replace(
               regexp_replace(synonym_name, '\\([^)]*\\)|×', ' ', 'g'), '\\s+', ' ', 'g')), ' ') AS words
      FROM read_parquet('${uri("synonym-index.parquet")}'))
    ),
    awaiting AS (
      SELECT ${foldSql("scientific_name")} AS n, row_key, col_id, scientific_name, taxon_group, class_name, order_name, family
      FROM read_parquet('${uri("species/**/*.parquet")}', hive_partitioning = true)
      WHERE described AND awaiting
    ),
    binomials AS (
      SELECT ${foldSql("array_to_string(words, ' ')")} AS n FROM old WHERE NOT below_species
      UNION SELECT n FROM current UNION SELECT n FROM awaiting
    ),
    bare AS (
      SELECT * REPLACE (${foldSql("matched_synonym")} AS n), words[-1] = words[2] AS nominate
      FROM (SELECT * REPLACE (array_to_string(words[:2], ' ') AS matched_synonym) FROM old WHERE below_species)
      WHERE ${foldSql("matched_synonym")} NOT IN (FROM binomials)
    ),
    leads AS (
      SELECT n, matched_synonym, sis_id, accepted_col_id, false AS nominate, sis_id IS NOT NULL AS by_epithet
      FROM old WHERE sis_id IS NOT NULL OR NOT below_species
      UNION ALL BY NAME
      SELECT n, matched_synonym, sis_id, accepted_col_id, nominate, false AS by_epithet FROM bare
    ),
    full_names AS (SELECT * FROM (
      -- Not a species' countries or assessment: they are a third of the files, and its page loads them.
      SELECT l.n, matched_synonym, nominate, by_epithet, c.gbif_georeferenced_records_count AS records,
             c.id, true AS assessed, c.scientific_name, c.common_name, c.taxon_group, c.category, c.class_name, c.order_name, c.family
      FROM leads l JOIN current c ON c.assessed AND c.id = l.sis_id
      UNION ALL BY NAME
      SELECT l.n, matched_synonym, nominate, by_epithet, c.gbif_georeferenced_records_count AS records,
             a.* EXCLUDE (n), c.common_name, 'NE' AS category, false AS assessed
      FROM leads l JOIN awaiting a ON l.sis_id IS NULL AND a.col_id = l.accepted_col_id
      LEFT JOIN current c ON NOT c.assessed AND c.col_id = a.col_id
      UNION ALL BY NAME
      SELECT *, false AS nominate, true AS by_epithet, 'NE' AS category, false AS assessed FROM awaiting
    ) WHERE n NOT IN (SELECT n FROM current)),
    epithets AS (SELECT DISTINCT split_part(n, ' ', 2) AS e FROM full_names WHERE by_epithet),
    -- The first current name at or after an epithet starts with it, if any does.
    unread AS (
      SELECT e FROM epithets ASOF LEFT JOIN (SELECT DISTINCT n AS name FROM search_names) ON name >= e
      WHERE name IS NULL OR NOT starts_with(name, e)
    ),
    -- Each species once under a name.
    names AS (
      SELECT * FROM (
        FROM full_names
        UNION ALL BY NAME
        SELECT * REPLACE (split_part(n, ' ', 2) AS n) FROM full_names WHERE by_epithet AND split_part(n, ' ', 2) IN (FROM unread)
      )
      WHERE length(n) >= 3
      QUALIFY row_number() OVER (PARTITION BY n, id, row_key ORDER BY matched_synonym IS NOT NULL, nominate DESC, matched_synonym) = 1
    )
    SELECT * EXCLUDE (nominate, by_epithet, records), row_number() OVER (PARTITION BY n ORDER BY
        matched_synonym IS NOT NULL, nominate DESC,
        ${epithetSql("scientific_name")} = ${epithetSql("matched_synonym")} DESC,
        assessed DESC, coalesce(records, 0) DESC, id, row_key) AS o
    FROM names ORDER BY n, o`);
}
