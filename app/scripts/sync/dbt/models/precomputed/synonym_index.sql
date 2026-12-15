/**
 * search/synonym-index: one row per CoL synonym of a described species, so a
 * search for an old name finds the current species.
 *
 * Built from: taxonomy/taxa, species/, assessment_link, lists/assessed.
 *
 * Columns:
 *   synonym_name, synonym_name_lower
 *   accepted_name, accepted_col_id, taxon_group
 *                    the described species it is a synonym of
 *   sis_id           the assessed species that counts it (a CoL species' is or
 *                    split-into link; a list's species' own match), else NULL
 *   category         its category, 'NE' when it awaits a first assessment
 *
 * Decisions:
 *   - Only synonyms of described species, so a hit routes like a direct one: to
 *     the assessed species, or to the Awaiting 1st Assessment list (awaiting,
 *     the rule that list is drawn by).
 *   - The species whose own link it is, not one merely covering it; the lowest
 *     SIS id when two share it, so a rebuild picks the same one.
 *   - Sorted by synonym_name_lower when written, so a prefix search reads about
 *     one row group.
 */
WITH assessed_link AS (
  SELECT col_species_id AS col_id, arg_min(sis_taxon_id, [CASE WHEN role = 'covered' THEN 1 ELSE 0 END, sis_taxon_id]) AS sis_id
  FROM {{ source('link', 'assessment_link') }} WHERE relation IN ('is', 'split into') GROUP BY col_species_id
)
SELECT syn.scientific_name AS synonym_name,
       lower(syn.scientific_name) AS synonym_name_lower,
       acc.scientific_name AS accepted_name,
       acc.col_id AS accepted_col_id,
       acc.taxon_group AS taxon_group,
       CASE WHEN acc.awaiting THEN NULL WHEN acc.list = 'col' THEN al.sis_id ELSE acc.sis_taxon_id END AS sis_id,
       CASE WHEN acc.awaiting THEN 'NE' ELSE a.iucn_category END AS category
FROM {{ ref('app_taxa') }} syn
JOIN {{ ref('species') }} acc ON acc.col_id = syn.parent_id
LEFT JOIN assessed_link al ON al.col_id = acc.col_id AND acc.list = 'col'
LEFT JOIN {{ ref('assessed') }} a ON a.id = CASE WHEN acc.list = 'col' THEN al.sis_id ELSE acc.sis_taxon_id END
WHERE syn.status = 'synonym'
  AND acc.described
  AND lower(syn.scientific_name) <> lower(acc.scientific_name)
  -- An assessed species whose assessment isn't on lists/assessed (none should be) routes nowhere: leave it out.
  AND (acc.awaiting OR a.id IS NOT NULL)
