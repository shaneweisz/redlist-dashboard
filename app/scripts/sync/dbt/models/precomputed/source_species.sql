/**
 * taxonomy/source_species: each source's species as the Taxonomy tab shows
 * them, with their family and synonyms, so the tab's lookup is one read.
 *
 * Built from: source_species_rows, synonyms.
 *
 * Columns:
 *   source        'col' or a group's own list ('mdd')
 *   id            what the tab asks for: a CoL record id (any usage of a
 *                 species the app shows), or the list's id
 *   accepted_id   the species it is: the id itself, or for a CoL synonym or
 *                 subspecies, the species CoL files it under
 *   name, authorship, family   the species' (family lowercase, as every
 *                 source keeps it); NULL on a row pointing to its species
 *   synonyms      the species' synonyms, oldest first: name, authorship,
 *                 ambiguous (CoL's ambiguous synonyms)
 *
 * Decisions:
 *   - A species' own row carries everything; every other CoL usage under a
 *     shown species gets a row naming its species (accepted_id) and nothing
 *     else, so a group of counted records that doesn't include the species'
 *     own name still finds it, with a second read.
 *   - Sorted by source and id when written, in small row groups, so a lookup
 *     reads about one.
 */
WITH lists AS (
  SELECT source, accepted_id,
         list({'name': name, 'authorship': authorship, 'ambiguous': status = 'ambiguous synonym'} ORDER BY year NULLS LAST, name) AS synonyms
  FROM {{ ref('synonyms') }}
  GROUP BY ALL
),
rows AS (SELECT * FROM {{ ref('source_species_rows') }})
-- A species' own row, with its synonyms; then the rows pointing to it.
SELECT r.*, l.synonyms
FROM rows r LEFT JOIN lists l ON l.source = r.source AND l.accepted_id = r.id
WHERE r.id = r.accepted_id
UNION ALL
SELECT r.*, NULL
FROM rows r
WHERE r.id <> r.accepted_id
