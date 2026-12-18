/**
 * source_species_rows: source_species without the synonyms (a model of its own
 * so dbt's unit test, which can't take a list column, checks its rules). See
 * source_species.sql. `assessed`: on a list species more than one assessment
 * matches (MDD lumps them), their names, ';'-joined; else NULL.
 */
WITH col_shown AS (
  SELECT col_id FROM {{ ref('species') }} WHERE col_id IS NOT NULL
  UNION
  SELECT col_species_id FROM {{ source('link', 'assessment_link') }} WHERE col_species_id IS NOT NULL
  UNION
  -- The other CoL species a list files under a species awaiting assessment (lists/ne counts them).
  SELECT unnest(string_split(also_col_ids, ';')) FROM {{ source('link', 'list_species') }} WHERE also_col_ids IS NOT NULL
),
species AS (
  SELECT 'col' AS source, t.col_id AS id, t.scientific_name AS name, t.authorship, lower(t.family) AS family
  FROM {{ source('sources', 'taxa') }} t JOIN col_shown c USING (col_id)
  UNION ALL
  SELECT DISTINCT list, list_id, scientific_name, authorship, lower(family)
  FROM {{ source('link', 'list_species') }} WHERE list IS NOT NULL AND list_id IS NOT NULL
),
-- A list species more than one assessment matches (MDD lumps them): their names.
lumped AS (
  SELECT m.list AS source, m.list_id AS id,
         string_agg(a.scientific_name, ';' ORDER BY a.scientific_name) AS assessed
  FROM {{ source('link', 'list_matches') }} m JOIN {{ ref('assessed') }} a ON a.id = m.sis_taxon_id
  WHERE m.list_id IS NOT NULL
  GROUP BY ALL HAVING count(*) > 1
)
SELECT s.source, s.id, s.id AS accepted_id, s.name, s.authorship, s.family, l.assessed
FROM species s LEFT JOIN lumped l USING (source, id)
UNION ALL
SELECT 'col', t.col_id, t.species_id, NULL, NULL, NULL, NULL
FROM {{ source('sources', 'taxa') }} t JOIN col_shown c ON c.col_id = t.species_id
WHERE t.col_id <> t.species_id
