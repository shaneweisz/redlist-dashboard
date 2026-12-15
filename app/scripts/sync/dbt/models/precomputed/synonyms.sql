/**
 * taxonomy/synonyms: each species' synonyms as each source gives them, for the
 * Taxonomy tab, which lists them under the species they are synonyms of.
 *
 * Built from: taxonomy/taxa, species/, assessment_link, link/list_synonyms.
 *
 * Columns:
 *   source        'col' or a group's own list ('mdd')
 *   accepted_id   the species they are synonyms of: a CoL id, or the list's id
 *   name, authorship
 *   year          the year in the authorship, to list them oldest first
 *   status        CoL's ('synonym', 'ambiguous synonym'); NULL for a list's
 *
 * Decisions:
 *   - CoL: the synonyms of the species the app shows, the described species
 *     (species/) and those an assessment's link counts (assessment_link), not
 *     every accepted name's. Misapplied names aren't synonyms, so left out.
 *   - A list's synonyms as it gives them (link/list-species.ts): MDD's,
 *     including a species' own original combination where it differs.
 *   - Sorted by source and accepted_id when written, in small row groups, so a
 *     lookup of one species reads about one.
 */
WITH col_shown AS (
  SELECT col_id FROM {{ ref('species') }} WHERE col_id IS NOT NULL
  UNION
  SELECT col_species_id FROM {{ source('link', 'assessment_link') }} WHERE col_species_id IS NOT NULL
)
SELECT 'col' AS source, t.parent_id AS accepted_id, t.scientific_name AS name, t.authorship,
       TRY_CAST(regexp_extract(t.authorship, '(1[5-9][0-9]{2}|20[0-9]{2})', 1) AS INTEGER) AS year, t.status
FROM {{ ref('app_taxa') }} t
JOIN col_shown c ON c.col_id = t.parent_id
WHERE t.status IN ('synonym', 'ambiguous synonym')
UNION ALL
SELECT list, list_id, name, authorship, year, NULL
FROM {{ source('link', 'list_synonyms') }}
