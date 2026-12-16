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
 *   checklist     a CoL species': the source CoL takes it from (src/config/col-sources.json)
 *   notes, notes_citation
 *                 a list species': the list's taxonomy notes and the works they
 *                 cite ('|'-separated); MDD's
 *   col_id, col_name, col_authorship, col_checklist, col_counted_for
 *                 a list species': the CoL species it was matched to, for its
 *                 GBIF records, CoL's source for it, and the assessments that
 *                 count that CoL species' records (';'-joined), so a reader can
 *                 set the list's view beside CoL's where they disagree
 *
 * Decisions:
 *   - A species' own row carries everything; every other CoL usage under a
 *     shown species gets a row naming its species (accepted_id) and nothing
 *     else, so a group of counted records that doesn't include the species'
 *     own name still finds it, with a second read.
 *   - Sorted by source and id when written, in small row groups, so a lookup
 *     reads about one.
 *   - "Counted for": an assessment whose link counts the CoL species whole
 *     (relation is or split into), as # Described counts them.
 */
WITH lists AS (
  SELECT source, accepted_id,
         list({'name': name, 'authorship': authorship, 'ambiguous': status = 'ambiguous synonym'} ORDER BY year NULLS LAST, name) AS synonyms
  FROM {{ ref('synonyms') }}
  GROUP BY ALL
),
rows AS (SELECT * FROM {{ ref('source_species_rows') }}),
counted_for AS (
  SELECT k.col_species_id AS col_id, string_agg(DISTINCT a.scientific_name, ';' ORDER BY a.scientific_name) AS names
  FROM {{ source('link', 'assessment_link') }} k JOIN {{ ref('assessed') }} a ON a.id = k.sis_taxon_id
  WHERE k.relation IN ('is', 'split into') AND k.col_species_id IS NOT NULL
  GROUP BY 1
),
list_extra AS (
  SELECT DISTINCT ls.list AS source, ls.list_id AS id, ls.notes, ls.notes_citation,
         ls.col_id, t.scientific_name AS col_name, t.authorship AS col_authorship, t.source_id AS col_checklist, cf.names AS col_counted_for
  FROM {{ source('link', 'list_species') }} ls
  LEFT JOIN {{ source('sources', 'taxa') }} t ON t.col_id = ls.col_id
  LEFT JOIN counted_for cf ON cf.col_id = ls.col_id
  WHERE ls.list IS NOT NULL AND ls.list_id IS NOT NULL
)
-- A species' own row, with its synonyms; then the rows pointing to it.
SELECT r.*, l.synonyms, CASE WHEN r.source = 'col' THEN t.source_id END AS checklist,
       x.notes, x.notes_citation, x.col_id, x.col_name, x.col_authorship, x.col_checklist, x.col_counted_for
FROM rows r
LEFT JOIN lists l ON l.source = r.source AND l.accepted_id = r.id
LEFT JOIN {{ source('sources', 'taxa') }} t ON r.source = 'col' AND t.col_id = r.id
LEFT JOIN list_extra x ON x.source = r.source AND x.id = r.id
WHERE r.id = r.accepted_id
UNION ALL
SELECT r.*, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL
FROM rows r
WHERE r.id <> r.accepted_id
