/**
 * The Reptile Database as a described list matched by name (lists/named.ts,
 * which holds the matching and its decisions): how its release
 * (inputs/reptiledb.ts) reads. Its species, the names it files under each,
 * its synonyms for the Taxonomy tab, and, for an assessment no species of it
 * is, what it makes of the name.
 *
 * The Reptile Database's own:
 *   - Its checklist files lizards, snakes and amphisbaenians as Sauria,
 *     Serpentes and Amphisbaenia. The Red List and CoL (from the same
 *     database) have one order for them, Squamata, and so does the tree. A
 *     species with no order there takes its family's.
 *   - Authorship: the checklist has no brackets for a changed combination.
 *     Where CoL holds the species under the same name by the same authors
 *     and year, CoL's form is taken, which has them (CoL's reptiles are an
 *     earlier release of this database); else the checklist's, unbracketed.
 *   - The synonyms file lists every name used for a species or one of its
 *     subspecies. A binomial is filed under the species (its epithet
 *     lowercase: Ablepharus Menestriesii); a name two species hold leads
 *     nowhere (named.ts), which also drops a name misapplied to another species.
 *   - No extinct flag: the database lists the reptiles of historical times as
 *     species like any other.
 *   - A name no species of it is: a subspecies of one (the database lists it
 *     as a trinomial under that species), else nothing is said. The synonyms
 *     may be an earlier release's than the checklist's, so a species the
 *     checklist dropped since has no row saying where it went.
 */

import type { ReptileDbInputs } from "../../inputs/reptiledb";
import { parquet } from "../../paths";
import { lit } from "../../sql";
import type { NamedList } from "./named";
import { inList } from "./shared";

const tsv = (file: string) => `read_csv(${lit(file)}, delim = '\t', header = true, quote = '', all_varchar = true)`;

/** The Reptile Database's release as a list matched by name. */
export function reptileDbList(rdb: ReptileDbInputs): NamedList {
  return {
    key: "reptiledb", name: "Reptile Database", release: rdb.version, noun: "reptiles",
    lineage: { kingdom: "animalia", phylum: "chordata", class_name: "reptilia" },
    expectedSpecies: rdb.expectedSpecies,
    async load(conn, { taxa, groups }) {
      await conn.run(`CREATE TEMP TABLE reptiledb AS
        WITH s AS (SELECT * FROM ${tsv(rdb.species)}),
        family_order AS (SELECT family, any_value("order") AS "order" FROM s WHERE "order" IS NOT NULL GROUP BY 1 HAVING count(DISTINCT "order") = 1),
        col AS (SELECT c.name, t.authorship FROM col_acc c JOIN ${parquet(taxa)} t USING (col_id) WHERE c.taxon_group IN (${inList(groups)}))
        SELECT s.id, s.name,
               CASE WHEN lower(replace(replace(col.authorship, '(', ''), ')', '')) = lower(s.author || ', ' || s.year) THEN col.authorship
                    WHEN s.author IS NULL THEN NULL ELSE s.author || coalesce(', ' || s.year, '') END AS authorship,
               TRY_CAST(s.year AS INTEGER) AS described_year,
               CASE WHEN lower(coalesce(s."order", f."order")) IN ('sauria', 'serpentes', 'amphisbaenia') THEN 'squamata'
                    ELSE lower(coalesce(s."order", f."order")) END AS order_name,
               lower(s.family) AS family, lower(split_part(s.name, ' ', 1)) AS genus,
               false AS extinct, false AS domestic, NULL::VARCHAR AS notes
        FROM s LEFT JOIN family_order f USING (family) LEFT JOIN col ON col.name = s.name`);
      // Every synonym row, under the species it is filed under: its current name's first two words (a subspecies is its species').
      await conn.run(`CREATE TEMP TABLE reptiledb_syn AS
        SELECT m.id, m.name AS sp, x.name, string_split(x.name, ' ') AS w FROM (
          SELECT DISTINCT trim(regexp_replace(synonym, '\\s+', ' ', 'g')) AS name,
                 split_part(trim(current_name), ' ', 1) || ' ' || split_part(trim(current_name), ' ', 2) AS sp
          FROM ${tsv(rdb.synonyms)}) x JOIN reptiledb m ON m.name = x.sp`);
      await conn.run(`CREATE TEMP TABLE reptiledb_names AS
        SELECT DISTINCT id, w[1] || ' ' || lower(w[2]) AS name FROM reptiledb_syn
        WHERE len(w) = 2 AND regexp_matches(w[1], '^[A-Z][a-z]+$') AND regexp_matches(lower(w[2]), '^[a-z-]+$') AND w[1] || ' ' || lower(w[2]) <> sp`);
    },
    // Each species' synonyms as the database writes them: binomials and trinomials, its own name, its
    // nominate subspecies and what isn't a name ("sp nov") left out. The file gives no author or year.
    // Epithets lowercase, as names are written now (the database keeps an old capital: Phrynocephalus Pallasii).
    synonyms: `SELECT DISTINCT 'reptiledb' AS list, id AS list_id, shown AS name, NULL::VARCHAR AS authorship, NULL::INTEGER AS year
      FROM (SELECT *, w[1] || ' ' || lower(array_to_string(w[2:], ' ')) AS shown FROM reptiledb_syn)
      WHERE len(w) IN (2, 3) AND regexp_matches(name, '^[A-Z][a-z]+( [A-Za-z-]+){1,2}$') AND NOT regexp_matches(name, ' (sp|spp|nov|cf|aff|var|ssp|subsp)( |$)')
        AND shown <> sp AND shown <> sp || ' ' || split_part(sp, ' ', 2)`,
    // A subspecies of a species: the database lists the assessment's genus and epithet as a trinomial under it.
    notes: `SELECT u.sis, 1 AS rank, 'subspecies of' AS note, s.sp, s.id FROM u JOIN reptiledb_syn s ON len(s.w) = 3 AND s.w[1] = u.g AND lower(s.w[3]) = u.e`,
  };
}
