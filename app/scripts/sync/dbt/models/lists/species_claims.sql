/**
 * lists/species_claims: which assessments count which described species, one
 * row per pair: the one answer every reader takes (species/'s awaiting,
 * assessed's described_role and lumps, the synonym index). docs/specs/species-claims.md.
 *
 * Built from: list_matches, list_species (link/list-species.ts), assessment_link, taxa, described_lists.
 *
 * Columns:
 *   sis_taxon_id   the assessment
 *   row_key        the species: species/'s key
 *
 * Decisions:
 *   - An assessment claims the species its group's list's builder matched it
 *     to (list_matches: MDD's, several assessments for a lump; the Red List's
 *     own, each assessment its own row), and, where the CoL species' group
 *     counts by CoL (no list of its own, or one CoL source), the CoL species
 *     its link reaches whole (is, split into). In a group with its own list a
 *     CoL link is only a route to CoL's names and records: a list species
 *     reuses its CoL species' key, and the list's match decides.
 *   - The group is the CoL species', not the assessment's: a link across
 *     groups never claims another list's row.
 *   - From the link stage's tables only, so species/ can read it. A claim may
 *     name a key species/ has no row for (a CoL species outside the described
 *     set); readers join species/.
 *   - A species nothing claims awaits a first assessment.
 */
SELECT m.sis_taxon_id, s.row_key
FROM {{ source('link', 'list_matches') }} m
JOIN {{ source('link', 'list_species') }} s USING (list, list_id)
UNION
SELECT l.sis_taxon_id, 'col-' || l.col_species_id
FROM {{ source('link', 'assessment_link') }} l
JOIN {{ source('sources', 'taxa') }} t ON t.col_id = l.col_species_id
LEFT JOIN {{ source('link', 'described_lists') }} d ON d.taxon_group = t.taxon_group
WHERE l.relation IN ('is', 'split into') AND (d.kind IS NULL OR d.kind = 'col-source')
