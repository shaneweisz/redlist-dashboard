/**
 * lists/ne: one row per Not Evaluated species GBIF has records for, keyed by
 * col_id, which is also its GBIF key. Looked up by that key (the map's
 * tooltips, nearby species, search), which species/'s partitions can't prune.
 * The Not Evaluated list itself is species/'s described species no assessed
 * species counts whole, with or without records; this adds the records.
 *
 * Built from: species/, usage_owner with occurrences and occurrence_countries,
 * assessment_link, list_species, taxa, common_names.
 *
 * Columns:
 *   id, col_id, gbif_species_key   the CoL id, three times: the app reads each
 *                                  name in a different place
 *   row_key                        species/'s key for it (col-<col_id>)
 *   scientific_name, common_name, taxon_group, class_name, order_name, family, genus
 *   iucn_category                  'NE'
 *   countries                      GBIF countries of its georeferenced records
 *   gbif_all_records_countries     … of all its records
 *   gbif_georeferenced_records_count, gbif_all_records_count
 *   match_records                  where the count takes more than its own CoL
 *                                  species: each one counted, as assessed's
 *                                  match_records (JSON: id, name, authorship,
 *                                  status, species, role, records, listed_as)
 *   may_be_assessed, assessed_here  from species/
 *
 * Decisions:
 *   - Not Evaluated: species/'s awaiting rows (its one definition) with a CoL
 *     species GBIF has records for. A list's species CoL doesn't hold has no
 *     records to add.
 *   - A list's species split off an assessment that counts its CoL species
 *     (MDD's Ctenomys nattereri, a "split into" row of C. boliviensis' link):
 *     its records are those that assessment counts through that row, by
 *     usage_owner's link_usage_id. They stay the assessment's too (one owner
 *     per usage); the group totals add them once (precomputed/summaries.ts).
 *   - The other CoL species its list files under it (list_species'
 *     also_col_ids: Lamium argentatum, in WCVP L. galeobdolon
 *     subsp. argentatum): their records are its too, each named in match_records.
 *     No one else counts them: a CoL species the list doesn't hold is on no
 *     list.
 *   - Common name: iNaturalist's, else CoL's.
 */

-- A record's country is its countrycode, which GBIF fills from coordinates or
-- from what the publisher wrote, so an all-records country list is longer.
WITH also AS (
  SELECT col_id, list, unnest(string_split(also_col_ids, ';')) AS also_col_id
  FROM {{ source('link', 'list_species') }} WHERE also_col_ids IS NOT NULL AND col_id IS NOT NULL
),
owner AS (
  -- An unassessed species' usages, and a list species' split off an assessment: those counted through its split-into row.
  SELECT o.usage_key, o.col_id, o.col_id AS part FROM {{ ref('usage_owner') }} o WHERE o.col_id IS NOT NULL
  UNION ALL
  -- EXISTS, not a join: a usage stays one row however many link rows match it.
  SELECT o.usage_key, o.link_usage_id, o.link_usage_id FROM {{ ref('usage_owner') }} o
  WHERE EXISTS (SELECT 1 FROM {{ source('link', 'assessment_link') }} l
                WHERE l.sis_taxon_id = o.sis_taxon_id AND l.col_taxon_id = o.link_usage_id AND l.relation = 'split into' AND l.counted)
    AND o.link_usage_id IN (SELECT col_id FROM {{ ref('species') }} WHERE list <> 'col' AND awaiting AND col_id IS NOT NULL)
  UNION ALL
  -- The other CoL species its list files under it: unassessed, so each owns its usages.
  SELECT o.usage_key, a.col_id, a.also_col_id FROM {{ ref('usage_owner') }} o JOIN also a ON a.also_col_id = o.col_id
),
counts AS (
  SELECT o.col_id, coalesce(sum(c.n) FILTER (c.georef), 0)::BIGINT AS georef, sum(c.n)::BIGINT AS all_records
  FROM owner o JOIN {{ source('sources', 'occurrences') }} c ON c.usage_key = o.usage_key GROUP BY 1 HAVING sum(c.n) > 0
),
ne_countries AS (
  SELECT o.col_id,
         string_agg(DISTINCT c.countrycode, ';' ORDER BY c.countrycode) FILTER (c.georef) AS countries,
         string_agg(DISTINCT c.countrycode, ';' ORDER BY c.countrycode) AS all_records_countries
  FROM {{ source('sources', 'occurrence_countries') }} c JOIN owner o ON o.usage_key = c.usage_key
  GROUP BY 1
),
-- Each CoL species a count with others takes: its own first, then the others by
-- records. From owner, as the count is, so the parts add up to it.
per_species AS (
  SELECT x.col_id, x.part, coalesce(n.n, 0)::BIGINT AS n
  FROM (SELECT DISTINCT col_id, col_id AS part FROM also UNION ALL SELECT col_id, also_col_id FROM also) x
  LEFT JOIN (SELECT o.col_id, o.part, sum(c.n) AS n FROM owner o JOIN {{ source('sources', 'occurrences') }} c ON c.usage_key = o.usage_key GROUP BY 1, 2) n
    ON n.col_id = x.col_id AND n.part = x.part
),
match_records AS (
  SELECT p.col_id, to_json(list(struct_pack(id := t.col_id, name := t.scientific_name, authorship := t.authorship, status := t.status,
           species := t.scientific_name, role := CASE WHEN p.part = p.col_id THEN 'counted' ELSE 'also' END, records := p.n,
           listed_as := CASE WHEN p.part <> p.col_id THEN 'filed under this species in ' || upper(a.list) END)
           ORDER BY p.part <> p.col_id, p.n DESC, t.col_id))::VARCHAR AS records
  FROM per_species p JOIN {{ source('sources', 'taxa') }} t ON t.col_id = p.part
  JOIN (SELECT DISTINCT col_id, list FROM also) a ON a.col_id = p.col_id
  WHERE p.part = p.col_id OR p.n > 0
  GROUP BY 1 HAVING count(*) > 1
)
SELECT s.col_id AS id, s.col_id, s.row_key, s.scientific_name,
       coalesce(inat.name, col.name) AS common_name,
       s.taxon_group, s.class_name, s.order_name, s.family, s.genus, 'NE' AS iucn_category,
       c.countries, c.all_records_countries AS gbif_all_records_countries,
       s.col_id AS gbif_species_key,
       rc.georef AS gbif_georeferenced_records_count, rc.all_records AS gbif_all_records_count,
       s.may_be_assessed, s.assessed_here, mr.records AS match_records
FROM {{ ref('species') }} s
LEFT JOIN match_records mr ON mr.col_id = s.col_id
JOIN counts rc ON rc.col_id = s.col_id
LEFT JOIN ne_countries c ON c.col_id = s.col_id
LEFT JOIN {{ source('sources', 'common_names') }} col ON col.source = 'col' AND col.kind = 'display' AND col.col_id = s.col_id
LEFT JOIN {{ source('sources', 'common_names') }} inat ON inat.source = 'inat' AND inat.kind = 'display'
  AND inat.scientific_name = s.scientific_name AND inat.kingdom = {{ inat_kingdom("s.taxon_group") }}
WHERE s.awaiting
