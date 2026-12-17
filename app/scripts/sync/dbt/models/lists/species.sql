/**
 * lists/species/: one row per species of each group's described list
 * (src/config/described-lists.ts, docs/specs/described-lists.md), with its
 * lineage, partitioned by taxon_group. The universe every "described" and
 * Awaiting 1st Assessment count, list and search tier is drawn from.
 *
 * Built from: taxa, list_species (link/list-species.ts), described_lists,
 * assessment_link, assessments (latest categories), paper_counts.
 *
 * Columns:
 *   row_key        the species' key: col-<col_id> for a CoL species (and a
 *                  list's species matched to one), mdd-<id> or sis-<id> for one
 *                  that isn't
 *   list           the list it comes from: col | mdd | redlist
 *   list_id        its id in that list (the CoL id, MDD's id, the SIS taxon id)
 *   col_id         the CoL species it is: GBIF records, CoL's lineage and
 *                  synonyms are reached through it. NULL for a list's species
 *                  CoL doesn't hold.
 *   scientific_name, authorship, described_year,
 *   kingdom, phylum, class_name, order_name, family, genus, extinct, in_base,
 *   systems        the realms CoL's environment puts it in (taxa), for a
 *                  realm's Not Evaluated count where CoL records nearly every
 *                  species' (lib/realms.ts's REALM_PERCENT_GROUPS)
 *   source_id      the CoL source (GSD) it comes from (taxa.source_id), named by
 *                  src/config/col-sources.json; NULL for a list's species
 *   described      the dashboard's universe (below)
 *   awaiting       described, and no assessment counts it: the Awaiting 1st
 *                  Assessment list. Every reader takes it from here.
 *   specialist_group  the SSC Specialist Group whose remit holds it, if any
 *                  (specialist_group_species)
 *   may_be_assessed  the assessed species with a doubt it may be (a candidate
 *                  not taken), or for a list's species the assessed species it
 *                  is split from, ';'-joined; NULL when none
 *   assessed_here  assessed species whose part-of records lie under it, or whose
 *                  name it holds though their citation points elsewhere:
 *                  "<name> (part of | same name)", ';'-joined; NULL when none
 *   list_doubts    a list's species with no CoL species of its own because an
 *                  assessment counts it whole: "records counted for <assessed>"
 *                  (list-species.ts); NULL otherwise
 *   openalex_works, bhl_works
 *                  literature works mentioning it, for a species no assessment
 *                  links (paper_counts; 0 otherwise: an assessed species' counts
 *                  are on assessed)
 *   col_match      how a list's species was matched to its CoL species
 *                  (list-species.ts); NULL for a CoL row, or with no CoL species
 *   sis_taxon_id   the assessment a list's species is matched to (list-species.ts);
 *                  NULL for a CoL row, whose assessments are in assessment_link
 *   taxon_group    the partition
 *
 * Decisions:
 *   - A group's list decides its rows: a CoL group's are its CoL species; a
 *     group with another list (mammals: MDD; birds: the Red List) has that
 *     list's species, and none of CoL's.
 *   - described: extant (or extinct and assessed EX or EW, which IUCN agrees
 *     with), and not excluded (seeds/domesticated-and-humans.tsv). A CoL row
 *     must also be in a curated Base source, and in a group listed by one CoL
 *     source (molluscs: MolluscaBase), from that source. This is the one
 *     definition: every reader filters on it, so no two counts can disagree
 *     about which species exist.
 *   - awaiting: a CoL row no assessment counts whole (no is or split-into
 *     link leads to it); a list's row no assessment matched (list-species.ts),
 *     which never goes through CoL.
 *   - Accepted in the XR and not demoted by the curated release (none are, against the XR's own release).
 */

WITH ex_ew_linked AS (
  SELECT DISTINCT l.col_species_id AS col_id FROM {{ source('link', 'assessment_link') }} l
  JOIN {{ source('sources', 'assessments') }} a ON a.sis_taxon_id = l.sis_taxon_id AND a.is_latest
  WHERE l.relation IN ('is', 'split into') AND a.category IN ('EX', 'EW')
),
-- The NE list's notes (docs/specs/matching.md): a flag for a species with a
-- doubt whose untaken candidate this is; a note for an assessed species whose
-- part-of records lie under it, or whose name it holds though the citation
-- settled elsewhere.
notes AS (
  SELECT l.col_species_id AS col_id,
         string_agg(DISTINCT a.scientific_name, ';' ORDER BY a.scientific_name) FILTER (l.method = 'undecided_candidate') AS may_be_assessed,
         string_agg(DISTINCT a.scientific_name || CASE WHEN l.relation = 'part of' THEN ' (part of)' ELSE ' (same name)' END, ';'
                    ORDER BY a.scientific_name || CASE WHEN l.relation = 'part of' THEN ' (part of)' ELSE ' (same name)' END)
           FILTER ((l.relation = 'part of' AND l.counted) OR l.method = 'other_group') AS assessed_here
  FROM {{ source('link', 'assessment_link') }} l
  JOIN {{ source('sources', 'assessments') }} a ON a.sis_taxon_id = l.sis_taxon_id AND a.is_latest
  WHERE l.col_species_id IS NOT NULL GROUP BY 1
),
counted_whole AS (
  SELECT col_species_id AS col_id FROM {{ source('link', 'assessment_link') }}
  WHERE relation IN ('is', 'split into') AND col_species_id IS NOT NULL
),
lists AS (SELECT * FROM {{ source('link', 'described_lists') }}),
col_rows AS (
  SELECT 'col-' || t.col_id AS row_key, 'col' AS list, t.col_id AS list_id, t.col_id, t.scientific_name, t.authorship, t.described_year,
         t.kingdom, t.phylum, t.class_name, t.order_name, t.family, t.genus, t.extinct, t.in_base, t.source_id, t.systems,
         t.in_base AND (t.extinct IS NOT TRUE OR t.col_id IN (SELECT col_id FROM ex_ew_linked)) AND t.ne_excluded IS NULL
           AND (l.col_source IS NULL OR t.source_id = l.col_source) AS described,
         n.may_be_assessed, n.assessed_here, NULL::VARCHAR AS list_doubts, t.taxon_group
  FROM {{ source('sources', 'taxa') }} t
  LEFT JOIN lists l USING (taxon_group)
  LEFT JOIN notes n USING (col_id)
  WHERE {{ col_species() }} AND (l.kind IS NULL OR l.kind = 'col-source')
),
list_rows AS (
  SELECT row_key, list, list_id, col_id, scientific_name, authorship, described_year, kingdom, phylum, class_name, order_name, family, genus,
         extinct, NULL::BOOLEAN AS in_base, NULL::VARCHAR AS source_id, systems, described,
         split_from AS may_be_assessed, NULL::VARCHAR AS assessed_here, doubts AS list_doubts, col_match, taxon_group, sis_taxon_id
  FROM {{ source('link', 'list_species') }}
)
SELECT u.row_key, u.list, u.list_id, u.col_id, u.scientific_name, u.authorship, u.described_year, u.kingdom, u.phylum, u.class_name, u.order_name,
       u.family, u.genus, u.extinct, u.in_base, u.source_id, u.systems, u.described,
       u.described AND CASE WHEN u.list = 'col' THEN u.col_id NOT IN (SELECT col_id FROM counted_whole) ELSE u.sis_taxon_id IS NULL END AS awaiting,
       g.group_id AS specialist_group,
       u.may_be_assessed, u.assessed_here, u.list_doubts,
       coalesce(papers.openalex_works, 0)::BIGINT AS openalex_works, coalesce(papers.bhl_works, 0)::BIGINT AS bhl_works,
       u.col_match, u.sis_taxon_id, u.taxon_group
FROM (SELECT *, NULL::VARCHAR AS col_match, NULL::BIGINT AS sis_taxon_id FROM col_rows UNION ALL BY NAME SELECT * FROM list_rows) u
LEFT JOIN {{ ref('specialist_group_species') }} g USING (row_key)
LEFT JOIN (
  SELECT col_id AS paper_col_id, sum(works) FILTER (source = 'openalex') AS openalex_works, sum(works) FILTER (source = 'bhl') AS bhl_works
  FROM {{ ref('paper_counts') }} WHERE col_id IS NOT NULL GROUP BY 1
) papers ON papers.paper_col_id = u.col_id
