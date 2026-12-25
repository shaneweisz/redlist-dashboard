/**
 * lists/species/: one row per species of each group's described list
 * (src/config/described-lists.ts, docs/specs/described-lists.md), with its
 * lineage, partitioned by taxon_group. The universe every "described" and
 * Awaiting 1st Assessment count, list and search tier is drawn from.
 *
 * Built from: taxa, list_species (link/list-species.ts), described_lists,
 * assessment_link, assessments (latest categories), paper_counts, usage_owner
 * and occurrences (the records counted elsewhere).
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
 *   kingdom, phylum, class_name, order_name, family, extinct, in_base,
 *   genus          the first word of its name, lower case: the genus the tree
 *                  files it in (not the list's parent genus, which some rows lack)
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
 *                  not taken), ';'-joined; NULL when none (CoL's species only)
 *   assessed_here  assessed species whose part-of records lie under it, or whose
 *                  name it holds though their citation points elsewhere:
 *                  "<name> (part of | same name)", ';'-joined; NULL when none
 *   counted_elsewhere  for an awaiting species: the records under its CoL
 *                  species, and any others its list files under it, that an
 *                  assessed species owns through a part-of record, so they
 *                  aren't in its count (JSON: name, year, records, one entry per
 *                  owner, most records first; year is that owner's assessment
 *                  date's). All records. NULL when none, and for a species an
 *                  assessment claims (assessed has that one's). Here and not
 *                  on lists/ne, which leaves out a species with no records of
 *                  its own: the one that lost them all (Aides namaqua)
 *                  (macros/counted_elsewhere.sql)
 *   openalex_works, bhl_works
 *                  literature works mentioning it, for a species no assessment
 *                  links (paper_counts; 0 otherwise: an assessed species' counts
 *                  are on assessed)
 *   col_match      how a list's species was matched to its CoL species
 *                  (list-species.ts); NULL for a CoL row, or with no CoL species
 *   native_countries  the countries its list gives as its native range, ISO
 *                  codes ';'-joined (list_species; WCVP's distribution). A
 *                  WCVP species awaiting assessment has these as its countries
 *                  and no others; other lists' have GBIF's (lists/ne)
 *   native_one_area  whether that range is a single WCVP area, which may span
 *                  countries (Borneo): endemic, though to no one country
 *                  (list_species). NULL for other lists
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
 *   - awaiting: nothing claims it (lists/species_claims: a list's match, or in
 *     a group counted by CoL an is or split-into link).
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
-- A list's species: an assessed species no species of the list matches, whose
-- records under its own name lie in this one's CoL species. The two may be one
-- species under spellings the name steps don't join (Fowlea melanozostus,
-- assessed, and the Reptile Database's F. melanzosta).
list_notes AS (
  SELECT l.col_species_id AS col_id,
         string_agg(DISTINCT a.scientific_name || ' (part of)', ';' ORDER BY a.scientific_name || ' (part of)') AS assessed_here
  FROM {{ source('link', 'assessment_link') }} l
  JOIN {{ source('sources', 'assessments') }} a ON a.sis_taxon_id = l.sis_taxon_id AND a.is_latest
  JOIN {{ source('link', 'list_matches') }} m ON m.sis_taxon_id = l.sis_taxon_id AND m.list_match = 'no match'
  WHERE l.col_species_id IS NOT NULL AND l.relation = 'part of' AND l.counted GROUP BY 1
),
lists AS (SELECT * FROM {{ source('link', 'described_lists') }}),
col_rows AS (
  SELECT 'col-' || t.col_id AS row_key, 'col' AS list, t.col_id AS list_id, t.col_id, t.scientific_name, t.authorship, t.described_year,
         t.kingdom, t.phylum, t.class_name, t.order_name, t.family, t.genus, t.extinct, t.in_base, t.source_id, t.systems,
         t.in_base AND (t.extinct IS NOT TRUE OR t.col_id IN (SELECT col_id FROM ex_ew_linked)) AND t.ne_excluded IS NULL
           AND (l.col_source IS NULL OR t.source_id = l.col_source) AS described,
         n.may_be_assessed, n.assessed_here, t.taxon_group
  FROM {{ source('sources', 'taxa') }} t
  LEFT JOIN lists l USING (taxon_group)
  LEFT JOIN notes n USING (col_id)
  WHERE {{ col_species() }} AND (l.kind IS NULL OR l.kind = 'col-source')
),
list_rows AS (
  SELECT row_key, list, list_id, ls.col_id, scientific_name, authorship, described_year, kingdom, phylum, class_name, order_name, family, genus,
         extinct, NULL::BOOLEAN AS in_base, NULL::VARCHAR AS source_id, systems, described,
         NULL::VARCHAR AS may_be_assessed, n.assessed_here, col_match, native_countries, native_one_area, taxon_group
  FROM {{ source('link', 'list_species') }} ls
  LEFT JOIN list_notes n ON n.col_id = ls.col_id
),
-- The CoL species a row's count is made of: its own, and any others its list files under it (lists/ne counts the same).
count_species AS (
  SELECT row_key AS holder, NULL::BIGINT AS sis, col_id AS species_id FROM col_rows
  UNION
  SELECT row_key, NULL::BIGINT, col_id FROM list_rows WHERE col_id IS NOT NULL
  UNION
  SELECT row_key, NULL::BIGINT, unnest(string_split(also_col_ids, ';')) FROM {{ source('link', 'list_species') }}
  WHERE also_col_ids IS NOT NULL AND col_id IS NOT NULL
)
SELECT u.row_key, u.list, u.list_id, u.col_id, u.scientific_name, u.authorship, u.described_year, u.kingdom, u.phylum, u.class_name, u.order_name,
       u.family, lower(split_part(u.scientific_name, ' ', 1)) AS genus, u.extinct, u.in_base, u.source_id, u.systems, u.described,
       u.described AND claimed.row_key IS NULL AS awaiting,
       g.group_id AS specialist_group,
       u.may_be_assessed, u.assessed_here,
       -- An awaiting species' only: a claimed one's records are its assessment's, which has its own.
       CASE WHEN awaiting THEN elsewhere.counted_elsewhere END AS counted_elsewhere,
       coalesce(papers.openalex_works, 0)::BIGINT AS openalex_works, coalesce(papers.bhl_works, 0)::BIGINT AS bhl_works,
       u.col_match, u.native_countries, u.native_one_area, u.taxon_group
FROM (SELECT *, NULL::VARCHAR AS col_match, NULL::VARCHAR AS native_countries, NULL::BOOLEAN AS native_one_area FROM col_rows UNION ALL BY NAME SELECT * FROM list_rows) u
LEFT JOIN {{ ref('specialist_group_species') }} g USING (row_key)
LEFT JOIN (SELECT DISTINCT row_key FROM {{ ref('species_claims') }}) claimed ON claimed.row_key = u.row_key
LEFT JOIN (
  SELECT col_id AS paper_col_id, sum(works) FILTER (source = 'openalex') AS openalex_works, sum(works) FILTER (source = 'bhl') AS bhl_works
  FROM {{ ref('paper_counts') }} WHERE col_id IS NOT NULL GROUP BY 1
) papers ON papers.paper_col_id = u.col_id
LEFT JOIN {{ counted_elsewhere('count_species') }} elsewhere ON elsewhere.holder = u.row_key
