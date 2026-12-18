/**
 * search/synonym-index: one row per old name that leads to a described
 * species, so a search for it finds the current species.
 *
 * Built from: taxonomy/taxa, species/, species_claims, assessment_link,
 * list_species, lists/assessed.
 *
 * Columns:
 *   synonym_name, synonym_name_lower
 *                    a CoL synonym, a list's name for a species it holds
 *                    that its assessment names otherwise, or a CoL species
 *                    the assessment counts whole beside its own
 *   accepted_name, accepted_col_id, taxon_group
 *                    where it leads: an assessed species by its assessment's
 *                    name, else the species awaiting assessment; and the CoL
 *                    species it was reached through
 *   sis_id           the assessment, else NULL (awaiting)
 *   category         its category, 'NE' when it awaits a first assessment
 *
 * Decisions:
 *   - An assessment's old names are the CoL synonyms of every CoL species it
 *     reaches: the CoL species of each species it claims (species_claims; a
 *     lump's assessments each keep the lump's), and each its own link reaches
 *     whole (is, split into). A species awaiting assessment's are its own CoL
 *     species'. No reader asks which list a row is from.
 *   - A list's own name for a species it holds, where the assessment claiming
 *     it names it otherwise (MDD's Saguinus tripartitus for the Red List's
 *     Leontocebus tripartitus): search/name-index holds an assessed species by
 *     its assessment's name only.
 *   - The accepted name of a CoL species an assessment counts whole beside
 *     its own (a split-into link row: Corvus cornix for Corvus corone): the
 *     species is on no list, so only this finds it.
 *   - Sorted by synonym_name_lower when written, so a prefix search reads about
 *     one row group.
 */
WITH routes AS (
  SELECT s.col_id, c.sis_taxon_id AS sis_id, false AS awaiting, NULL::VARCHAR AS name, s.taxon_group
  FROM {{ ref('species_claims') }} c JOIN {{ ref('species') }} s USING (row_key)
  WHERE s.described AND s.col_id IS NOT NULL
  UNION
  SELECT l.col_species_id, a.id, false, NULL, a.taxon_group
  FROM {{ source('link', 'assessment_link') }} l JOIN {{ ref('assessed') }} a ON a.id = l.sis_taxon_id
  WHERE l.relation IN ('is', 'split into') AND l.col_species_id IS NOT NULL
  UNION
  SELECT col_id, NULL, true, scientific_name, taxon_group FROM {{ ref('species') }} WHERE awaiting AND col_id IS NOT NULL
),
names AS (
  SELECT syn.scientific_name AS synonym_name, r.col_id, r.taxon_group, r.sis_id, r.awaiting, r.name
  FROM {{ ref('app_taxa') }} syn JOIN routes r ON r.col_id = syn.parent_id
  WHERE syn.status = 'synonym'
  UNION
  SELECT s.scientific_name, s.col_id, s.taxon_group, c.sis_taxon_id, false, NULL
  FROM {{ source('link', 'list_species') }} s JOIN {{ ref('species_claims') }} c USING (row_key)
  WHERE s.described
  UNION
  -- A CoL species an assessment counts whole beside its own (split into: the hooded
  -- crow, Corvus cornix, under Corvus corone) is on no list, so its accepted name leads to the assessment.
  SELECT t.scientific_name, l.col_species_id, a.taxon_group, a.id, false, NULL
  FROM {{ source('link', 'assessment_link') }} l JOIN {{ ref('assessed') }} a ON a.id = l.sis_taxon_id
  JOIN {{ ref('app_taxa') }} t ON t.col_id = l.col_species_id
  WHERE l.relation = 'split into'
  UNION
  -- The other CoL species a list files under a species awaiting assessment (lists/ne
  -- counts them for it): its accepted name and its synonyms lead to that species.
  SELECT t.scientific_name, s.col_id, s.taxon_group, NULL, true, s.scientific_name
  FROM (SELECT col_id, unnest(string_split(also_col_ids, ';')) AS also_col_id
        FROM {{ source('link', 'list_species') }} WHERE also_col_ids IS NOT NULL AND col_id IS NOT NULL) x
  JOIN {{ ref('species') }} s ON s.col_id = x.col_id AND s.awaiting
  JOIN {{ ref('app_taxa') }} t ON t.col_id = x.also_col_id OR (t.parent_id = x.also_col_id AND t.status = 'synonym')
)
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
  -- An assessment not on lists/assessed (none should be) routes nowhere: leave it out.
  AND (n.awaiting OR a.id IS NOT NULL)
