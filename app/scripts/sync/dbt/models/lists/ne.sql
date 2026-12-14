/**
 * lists/ne: one row per Not Evaluated species GBIF has records for, keyed by
 * col_id, which is also its GBIF key. Looked up by that key (the map's
 * tooltips, nearby species, search), which species/'s partitions can't prune.
 * The Not Evaluated list itself is species/'s described species no assessed
 * species counts whole, with or without records; this adds the records.
 *
 * Built from: species/, record_counts, occurrence_countries
 * with usage_owner, common_names.
 *
 * Columns:
 *   id, col_id, gbif_species_key   the CoL id, three times: the app reads each
 *                                  name in a different place
 *   row_key                        species/'s key for it (col-<col_id>)
 *   scientific_name, common_name, taxon_group, class_name, order_name, family
 *   iucn_category                  'NE'
 *   countries                      GBIF countries of its georeferenced records
 *   gbif_all_records_countries     … of all its records
 *   gbif_georeferenced_records_count, gbif_all_records_count
 *   may_be_assessed, assessed_here  from species/
 *
 * Decisions:
 *   - Not Evaluated: species/'s awaiting rows (its one definition) with a CoL
 *     species GBIF has records for. A list's species CoL doesn't hold has no
 *     records to add.
 *   - Common name: iNaturalist's, else CoL's.
 */

-- A record's country is its countrycode, which GBIF fills from coordinates or
-- from what the publisher wrote, so an all-records country list is longer.
WITH ne_countries AS (
  SELECT o.col_id,
         string_agg(DISTINCT c.countrycode, ';' ORDER BY c.countrycode) FILTER (c.georef) AS countries,
         string_agg(DISTINCT c.countrycode, ';' ORDER BY c.countrycode) AS all_records_countries
  FROM {{ source('sources', 'occurrence_countries') }} c JOIN {{ ref('usage_owner') }} o ON o.usage_key = c.usage_key
  WHERE o.col_id IS NOT NULL GROUP BY 1
)
SELECT s.col_id AS id, s.col_id, s.row_key, s.scientific_name,
       coalesce(inat.name, col.name) AS common_name,
       s.taxon_group, s.class_name, s.order_name, s.family, 'NE' AS iucn_category,
       c.countries, c.all_records_countries AS gbif_all_records_countries,
       s.col_id AS gbif_species_key,
       rc.georef AS gbif_georeferenced_records_count, rc.all_records AS gbif_all_records_count,
       s.may_be_assessed, s.assessed_here
FROM {{ ref('species') }} s
JOIN {{ ref('record_counts') }} rc ON rc.col_id = s.col_id
LEFT JOIN ne_countries c ON c.col_id = s.col_id
LEFT JOIN {{ source('sources', 'common_names') }} col ON col.source = 'col' AND col.kind = 'display' AND col.col_id = s.col_id
LEFT JOIN {{ source('sources', 'common_names') }} inat ON inat.source = 'inat' AND inat.kind = 'display'
  AND inat.scientific_name = s.scientific_name AND inat.kingdom = {{ inat_kingdom("s.taxon_group") }}
WHERE s.awaiting
