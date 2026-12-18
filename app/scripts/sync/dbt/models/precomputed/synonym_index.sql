/**
 * search/synonym-index: one row per CoL synonym of a described species, so a
 * search for an old name finds the current species.
 *
 * Built from: taxonomy/taxa, species/, assessment_link, lists/assessed.
 *
 * Columns:
 *   synonym_name, synonym_name_lower
 *                    a CoL synonym, or a list's name for an assessed species
 *                    the assessment names otherwise
 *   accepted_name, accepted_col_id, taxon_group
 *                    the described species it is a synonym of (an assessed
 *                    one by its assessment's name)
 *   sis_id           the assessed species that counts it (a CoL species' is or
 *                    split-into link; a list's species' own match, or in a
 *                    list group any assessment's is or split-into link), else NULL
 *   category         its category, 'NE' when it awaits a first assessment
 *
 * Decisions:
 *   - Only synonyms of described species, or (in a group with its own list) of
 *     a CoL species an assessment links, so a hit routes like a direct one: to
 *     the assessed species, or to the Awaiting 1st Assessment list (awaiting,
 *     the rule that list is drawn by).
 *   - In a CoL group, the species whose own link it is, not one merely
 *     covering it; the lowest SIS id when two share it, so a rebuild picks the
 *     same one. In a list group, every assessment linking it: a lump's
 *     assessments each keep their old names.
 *   - Sorted by synonym_name_lower when written, so a prefix search reads about
 *     one row group.
 */
WITH assessed_link AS (
  SELECT col_species_id AS col_id, arg_min(sis_taxon_id, [CASE WHEN role = 'covered' THEN 1 ELSE 0 END, sis_taxon_id]) AS sis_id
  FROM {{ source('link', 'assessment_link') }} WHERE relation IN ('is', 'split into') GROUP BY col_species_id
),
list_groups AS (SELECT DISTINCT taxon_group FROM {{ ref('species') }} WHERE list <> 'col'),
-- Where a synonym leads: a CoL species of the group's list (to its assessment,
-- or to the Awaiting list), or, in a group with another list, a CoL species an
-- assessment links (is, split into) to that assessment. Its list row may hold
-- no CoL species, or one CoL counts as a synonym, and a lumped assessment has
-- no row of its own.
targets AS (
  SELECT acc.col_id, acc.scientific_name AS name, acc.taxon_group, acc.awaiting,
         CASE WHEN acc.awaiting THEN NULL WHEN acc.list = 'col' THEN al.sis_id ELSE acc.sis_taxon_id END AS sis_id
  FROM {{ ref('species') }} acc
  LEFT JOIN assessed_link al ON al.col_id = acc.col_id AND acc.list = 'col'
  WHERE acc.described AND acc.col_id IS NOT NULL
  UNION
  SELECT l.col_species_id, NULL, a.taxon_group, false, a.id
  FROM {{ source('link', 'assessment_link') }} l
  JOIN {{ ref('assessed') }} a ON a.id = l.sis_taxon_id
  JOIN list_groups USING (taxon_group)
  WHERE l.relation IN ('is', 'split into') AND l.col_species_id IS NOT NULL
),
names AS (
  SELECT syn.scientific_name AS synonym_name, t.col_id, t.taxon_group, t.sis_id, t.awaiting, t.name
  FROM {{ ref('app_taxa') }} syn JOIN targets t ON t.col_id = syn.parent_id
  WHERE syn.status = 'synonym'
  UNION
  -- A list's own name for an assessed species, where the assessment uses another
  -- (search/name-index holds an assessed species by the assessment's name).
  SELECT s.scientific_name, s.col_id, s.taxon_group, s.sis_taxon_id, false, NULL
  FROM {{ ref('species') }} s
  WHERE s.list <> 'col' AND s.described AND s.sis_taxon_id IS NOT NULL
)
-- An assessed species is named as search/name-index names it: by its assessment.
SELECT DISTINCT n.synonym_name,
       lower(n.synonym_name) AS synonym_name_lower,
       CASE WHEN n.awaiting THEN n.name ELSE a.scientific_name END AS accepted_name,
       n.col_id AS accepted_col_id,
       n.taxon_group,
       n.sis_id,
       CASE WHEN n.awaiting THEN 'NE' ELSE a.iucn_category END AS category
FROM names n
LEFT JOIN {{ ref('assessed') }} a ON a.id = n.sis_id
WHERE lower(n.synonym_name) <> lower(CASE WHEN n.awaiting THEN n.name ELSE a.scientific_name END)
  -- An assessed species whose assessment isn't on lists/assessed (none should be) routes nowhere: leave it out.
  AND (n.awaiting OR a.id IS NOT NULL)
