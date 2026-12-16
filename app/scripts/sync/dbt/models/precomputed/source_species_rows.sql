/**
 * source_species_rows: source_species without the synonyms (a model of its own
 * so dbt's unit test, which can't take a list column, checks its rules). See
 * source_species.sql.
 */
WITH col_shown AS (
  SELECT col_id FROM {{ ref('species') }} WHERE col_id IS NOT NULL
  UNION
  SELECT col_species_id FROM {{ source('link', 'assessment_link') }} WHERE col_species_id IS NOT NULL
),
species AS (
  SELECT 'col' AS source, t.col_id AS id, t.scientific_name AS name, t.authorship, lower(t.family) AS family
  FROM {{ source('sources', 'taxa') }} t JOIN col_shown c USING (col_id)
  UNION ALL
  SELECT DISTINCT list, list_id, scientific_name, authorship, lower(family)
  FROM {{ source('link', 'list_species') }} WHERE list IS NOT NULL AND list_id IS NOT NULL
)
SELECT source, id, id AS accepted_id, name, authorship, family FROM species
UNION ALL
SELECT 'col', t.col_id, t.species_id, NULL, NULL, NULL
FROM {{ source('sources', 'taxa') }} t JOIN col_shown c ON c.col_id = t.species_id
WHERE t.col_id <> t.species_id
