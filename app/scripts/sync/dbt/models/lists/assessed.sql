/**
 * lists/assessed: one row per assessed species: its latest assessment, its GBIF
 * key and counts, its latest credits.
 *
 * Built from: assessments (latest), rank_aliases, record_counts, paper_counts, lists/assessments (how many
 * years it was assessed in), common_names, assessment_link, usage_owner and occurrences (the
 * match records' shares, and the records counted elsewhere).
 *
 * Columns:
 *   id                       the SIS taxon id
 *   scientific_name, common_name, taxon_group
 *   class_name, order_name, family
 *                            where the tree files it: those of the described
 *                            species it counts (filed, below), rank by rank
 *                            (a class or order by its one name in rank_aliases),
 *                            and the Red List's where the list gives none or it
 *                            counts none (docs/specs/described-lists.md, "The
 *                            tree follows the list")
 *   genus                    the genus the tree files it in: the first word of the name of the list
 *                            species it counts, else of its own name; lower case
 *   redlist_class, redlist_order, redlist_family
 *                            the Red List's own
 *   iucn_category, assessment_id, assessment_date, year_published, criteria,
 *   population_trend, movement_pattern, possibly_extinct, possibly_extinct_in_the_wild
 *   countries, fao_areas, systems, growth_forms, threat_codes, habitat_codes
 *                            lists, ';'-joined (the app's filter SQL reads them so)
 *   gbif_species_key         see record_counts
 *   count_note               'unlinked' when it is linked to no CoL species, so
 *                            no records are counted; 'flagged' when the species
 *                            has doubts (match_doubts), or counts only other CoL
 *                            names; else NULL
 *   match_doubts             its doubts, ';'-joined (docs/specs/matching.md); NULL when none
 *   match_note               for a match that isn't plain: how it was matched or why
 *                            it is in doubt, in sentences (the Taxonomy tab's account)
 *   match_records            for a match that isn't plain: the CoL records it is
 *                            about (JSON: id, name, authorship, status,
 *                            species, role), from assessment_link, plus each counted
 *                            record's share of the all-records count (records), and
 *                            the CoL species holding the rest of the count, if any
 *   redlist_authority        the Red List's authority for its name
 *   redlist_synonyms         the Red List synonyms the link was made from (sources'
 *                            synonyms: binomials one species claims, so no
 *                            infraspecific names), each with its authors
 *                            (JSON: name, authority, the authors '; '-joined or
 *                            null); NULL when none
 *   taxonomic_notes          the latest assessment's taxonomic notes, plain text
 *   col_name, col_authorship a plain match's CoL record (no match_records): its
 *                            name only where CoL spells it otherwise, and its
 *                            authorship; the Taxonomy tab shows both with no lookup
 *   col_record_id            that record's id, only where there's no
 *                            gbif_species_key (a linked species with no records)
 *   match_other_names        how many other CoL names' records count for it too
 *                            (covered rows that count), 0 when none
 *   match_case               how CoL holds it, in one word, from the link's primary
 *                            row (docs/specs/matching.md, "Cases"): same name |
 *                            different genus | renamed | lumped | split |
 *                            another assessment | no match
 *   counted_elsewhere        the records under the CoL species it counts whole that
 *                            another assessed species owns through a part-of
 *                            record, so they aren't in its count (JSON: name,
 *                            year, records, one entry per owner, most records
 *                            first; year is that owner's assessment date's). All
 *                            records. NULL when none: one counted only by part-of
 *                            records has none (macros/counted_elsewhere.sql)
 *   gbif_georeferenced_records_count, gbif_all_records_count
 *   gbif_georeferenced_records_since_assessment, gbif_all_records_since_assessment
 *   openalex_works, openalex_works_since_assessment, bhl_works, bhl_works_since_assessment
 *                            literature works mentioning it (paper_counts)
 *   latest_assessors, latest_reviewers, latest_facilitators, latest_contributors,
 *   latest_institutions
 *   assessment_count         years with a published assessment
 *   specialist_group         the SSC Specialist Group whose remit holds it, if any
 *   list_match               for a group whose described list is matched to the Red
 *                            List (MDD, src/config/described-lists.ts): how it was
 *                            matched (link/list-species.ts), 'no match' when no
 *                            list species is it; NULL for other groups
 *   list_id, list_name, list_authorship
 *                            the list's species it matches (MDD's id and name)
 *   list_note, list_related  for one no list species is: what the list makes of
 *                            its name ('subspecies of' | 'split into' | 'nomen
 *                            dubium') and the list species named (';'-joined),
 *   list_related_ids         and their ids there, in the same order
 *   described_role           how it adds to # Described (species/'s described
 *                            species). An assessment claims the list species it
 *                            matches (MDD), itself (the Red List's list), or the
 *                            CoL species its link counts whole. 'lumped': it
 *                            claims a species other assessments claim too (MDD
 *                            holds them as one); 'counts': it claims species no
 *                            other does; 'none': it claims none. No assessment of
 *                            a lump is picked as the one counting it: each is
 *                            'lumped' alike.
 *   described_extra          species it alone claims beyond the one its role
 *                            counts ('counts': beyond its first, a CoL split
 *                            counted whole; 'lumped': all of them, since the
 *                            lump's species is counted apart)
 *   described_lumps          for a 'lumped' one, the species/ row_keys it shares
 *                            (';'-joined). Per node: described = assessed − none
 *                            − lumped + distinct described_lumps + extra +
 *                            awaiting, but for species the list places in
 *                            another node (specialist_group_species).
 *   described_lump_names     the names of those species, in described_lumps'
 *                            order (MDD's, for a mammal): what the list's lump
 *                            headings say
 *
 * Decisions:
 *   - Common name: IUCN's, else iNaturalist's.
 *   - A species with no GBIF records counts 0, and still has a since-assessment
 *     window (0) unless its assessment has none. Likewise for works.
 */

{%- set today = "DATE '" ~ var('sync_date') ~ "'" %}


-- Each counted match record's share of the count (all records): the records under it, and
-- under any usage below it (a subspecies, a synonym) that no closer listed record claims.
-- What no listed record claims is listed too, one record per CoL species it falls under,
-- largest first, so every record counted is under a named CoL record.
WITH RECURSIVE note AS (
  SELECT sis_taxon_id AS sis,
         from_json(match_records, '[{"id":"VARCHAR","name":"VARCHAR","authorship":"VARCHAR","status":"VARCHAR","species":"VARCHAR","role":"VARCHAR","listed_as":"VARCHAR"}]') AS recs
  FROM {{ source('link', 'assessment_link') }} WHERE role = 'primary' AND match_records IS NOT NULL
),
listed AS (SELECT DISTINCT sis, r.id FROM note, unnest(recs) t(r) WHERE r.role <> 'not'),
-- Each counted usage and its records, then the usages above it, as deep as usage_owner reaches.
counted AS (
  SELECT o.sis_taxon_id AS sis, o.usage_key, sum(c.n)::BIGINT AS n
  FROM {{ ref('usage_owner') }} o JOIN {{ source('sources', 'occurrences') }} c ON c.usage_key = o.usage_key
  WHERE o.sis_taxon_id IN (SELECT sis FROM note) GROUP BY ALL
),
up(sis, usage_key, anc, depth) AS (
  SELECT sis, usage_key, usage_key, 0 FROM counted
  UNION ALL
  SELECT u.sis, u.usage_key, t.parent_id, u.depth + 1
  FROM up u JOIN {{ source('sources', 'taxa') }} t ON t.col_id = u.anc WHERE u.depth < 3 AND t.parent_id IS NOT NULL
),
nearest AS (SELECT u.sis, u.usage_key, arg_min(u.anc, u.depth) AS id FROM up u JOIN listed l ON l.sis = u.sis AND l.id = u.anc GROUP BY ALL),
per_record AS (
  SELECT sis, map(list(id), list(n)) AS n
  FROM (SELECT x.sis, x.id, sum(c.n)::BIGINT AS n FROM nearest x JOIN counted c USING (sis, usage_key) GROUP BY ALL)
  GROUP BY sis
),
-- The rest, by the CoL species each usage falls under.
unlisted AS (
  SELECT g.sis, list({'id': g.id, 'name': t.scientific_name, 'authorship': t.authorship, 'status': t.status,
                      'species': NULL::VARCHAR, 'role': 'also', 'listed_as': NULL::VARCHAR, 'records': g.n} ORDER BY g.n DESC, g.id) AS recs
  FROM (SELECT c.sis, coalesce(t.species_id, c.usage_key) AS id, sum(c.n)::BIGINT AS n
        FROM counted c LEFT JOIN {{ source('sources', 'taxa') }} t ON t.col_id = c.usage_key
        WHERE NOT EXISTS (SELECT 1 FROM nearest x WHERE x.sis = c.sis AND x.usage_key = c.usage_key) GROUP BY ALL) g
  LEFT JOIN {{ source('sources', 'taxa') }} t ON t.col_id = g.id
  GROUP BY g.sis
),
-- The described species (species/) each assessment counts (lists/species_claims).
claims AS (
  SELECT c.sis_taxon_id AS sis, c.row_key
  FROM {{ ref('species_claims') }} c JOIN {{ ref('species') }} s USING (row_key) WHERE s.described
),
-- What each assessment claims: species it alone claims, and those it shares (a lump).
claimants AS (SELECT row_key, count(DISTINCT sis) AS n FROM claims GROUP BY 1),
-- (claims is a UNION, so an assessment claims a species once: the two lists line up.)
claim_roles AS (
  SELECT c.sis, count(DISTINCT c.row_key) FILTER (n.n = 1) AS sole,
         string_agg(c.row_key, ';' ORDER BY c.row_key) FILTER (n.n > 1) AS lumps,
         string_agg(s.scientific_name, ';' ORDER BY c.row_key) FILTER (n.n > 1) AS lump_names
  FROM claims c JOIN claimants n USING (row_key) JOIN {{ ref('species') }} s USING (row_key)
  GROUP BY 1
),
-- Where the list files it: the described species it claims, in its own group. Of several (a CoL
-- split it counts whole), the one of its own name, else the first by row key.
filed AS (
  SELECT c.sis, arg_min(s, (s.scientific_name <> a.scientific_name, s.row_key)) AS s
  FROM claims c JOIN {{ ref('species') }} s USING (row_key)
  JOIN {{ source('sources', 'assessments') }} a ON a.sis_taxon_id = c.sis AND a.is_latest
  WHERE s.taxon_group = a.taxon_group
  GROUP BY 1
),
-- The CoL species each assessment counts whole (usage_owner's rule 2 reads the same rows).
whole AS (
  SELECT DISTINCT sis_taxon_id AS holder, sis_taxon_id AS sis, col_taxon_id AS species_id
  FROM {{ source('link', 'assessment_link') }} WHERE counts = 'the whole CoL species' AND col_taxon_id IS NOT NULL
),
match_records AS (
  -- listed_as is written only where a record has one (a checklist's name).
  SELECT note.sis, replace(to_json(list_concat(
           list_transform(note.recs, lambda r: struct_insert(r, records := CASE WHEN r.role <> 'not' THEN coalesce(p.n[r.id], 0) END)),
           coalesce(u.recs, [])))::VARCHAR, '"listed_as":null,', '') AS records
  FROM note LEFT JOIN per_record p USING (sis) LEFT JOIN unlisted u USING (sis)
)

SELECT latest.sis_taxon_id AS id, latest.scientific_name,
       coalesce(nullif(latest.common_name, ''), inat.name, latest.common_name) AS common_name,
       latest.taxon_group,
       -- A class or order named another way (by the list, or by the Red List where its own stays) is written by the one name the tree shows
       -- (rank_aliases: Teleostei as Actinopterygii), so a node's id and a link by that name hold.
       coalesce(class_alias.name, filed.s.class_name, latest.class_name) AS class_name,
       coalesce(order_alias.name, filed.s.order_name, latest.order_name) AS order_name,
       coalesce(filed.s.family, latest.family) AS family,
       -- The genus of the list's name for it (Sorbus aria's species is Aria edulis: aria), else of its own.
       lower(split_part(coalesce(filed.s.scientific_name, latest.scientific_name), ' ', 1)) AS genus,
       latest.class_name AS redlist_class, latest.order_name AS redlist_order, latest.family AS redlist_family,
       latest.category AS iucn_category, latest.assessment_id,
       CAST(latest.assessment_date AS VARCHAR) AS assessment_date, latest.year_published,
       {{ semicolon_list("latest.countries") }} AS countries,
       {{ semicolon_list("latest.fao_areas") }} AS fao_areas,
       gbif.gbif_species_key,
       -- A species with no link of its own can still count other CoL names' records (a Red List synonym CoL holds as a species): that count is shown, flagged.
       CASE WHEN link.col_species_id IS NULL AND other.n IS NULL THEN 'unlinked'
            WHEN link.col_species_id IS NULL OR link.doubts IS NOT NULL THEN 'flagged' END AS count_note,
       link.doubts AS match_doubts, link.match_note, mr.records AS match_records,
       -- The Red List's names as the link read them, for every species: the Taxonomy tab's left column.
       latest.authority AS redlist_authority,
       latest.taxonomic_notes,
       -- A plain match lists no records: the one it counts through, by name (only where CoL spells it
       -- otherwise) and authorship, so the Taxonomy tab needs no lookup.
       CASE WHEN mr.sis IS NULL AND colrec.scientific_name <> latest.scientific_name THEN colrec.scientific_name END AS col_name,
       CASE WHEN mr.sis IS NULL THEN colrec.authorship END AS col_authorship,
       -- The record's id where the count names none: a linked species with no GBIF records has no gbif_species_key.
       CASE WHEN mr.sis IS NULL AND gbif.gbif_species_key IS NULL THEN coalesce(link.col_taxon_id, link.col_species_id) END AS col_record_id,
       CASE WHEN len(latest.synonyms) > 0 THEN to_json([{'name': regexp_replace(trim(x.name), '\s+', ' ', 'g'),
         'authority': nullif(array_to_string(x.authors, '; '), '')} FOR x IN latest.synonyms])::VARCHAR END AS redlist_synonyms,
       coalesce(other.n, 0)::INTEGER AS match_other_names,
       link.match_case,
       elsewhere.counted_elsewhere,
       coalesce(gbif.georef, 0) AS gbif_georeferenced_records_count,
       coalesce(gbif.all_records, 0) AS gbif_all_records_count,
       CASE WHEN gbif.sis_taxon_id IS NOT NULL THEN gbif.georef_since
            WHEN latest.assessment_date IS NOT NULL AND CAST(latest.assessment_date AS DATE) < {{ today }} THEN 0 END
         AS gbif_georeferenced_records_since_assessment,
       CASE WHEN gbif.sis_taxon_id IS NOT NULL THEN gbif.all_since
            WHEN latest.assessment_date IS NOT NULL AND CAST(latest.assessment_date AS DATE) < {{ today }} THEN 0 END
         AS gbif_all_records_since_assessment,
       {%- for src in ['openalex', 'bhl'] %}
       coalesce({{ src }}.works, 0)::BIGINT AS {{ src }}_works,
       CASE WHEN {{ src }}.sis_taxon_id IS NOT NULL THEN {{ src }}.works_since_assessment
            WHEN latest.assessment_date IS NOT NULL AND CAST(latest.assessment_date AS DATE) < {{ today }} THEN 0 END
         AS {{ src }}_works_since_assessment,
       {%- endfor %}
       latest.population_trend, {{ semicolon_list("latest.systems") }} AS systems, {{ semicolon_list("latest.growth_forms") }} AS growth_forms,
       latest.movement_pattern, latest.possibly_extinct, latest.possibly_extinct_in_the_wild, latest.criteria,
       {{ semicolon_list("latest.threat_codes") }} AS threat_codes, {{ semicolon_list("latest.habitat_codes") }} AS habitat_codes,
       latest.assessors AS latest_assessors, latest.reviewers AS latest_reviewers, latest.facilitators AS latest_facilitators,
       latest.contributors AS latest_contributors, latest.institutions AS latest_institutions,
       coalesce(history.n, 1)::BIGINT AS assessment_count,
       sg.group_id AS specialist_group,
       -- Its group's own described list, where it is matched to one (not the Red List's own, nor a CoL source's): how, and the species it matches.
       CASE WHEN dl.kind NOT IN ('redlist', 'col-source') THEN coalesce(lm.list_match, 'no match') END AS list_match,
       lm.list_id, lm.list_name, lm.list_authorship, lm.list_note, lm.list_related, lm.list_related_ids,
       -- How it adds to # Described (species/'s described): in a lump, counts species alone, or none.
       CASE WHEN cr.lumps IS NOT NULL THEN 'lumped' WHEN cr.sole > 0 THEN 'counts' ELSE 'none' END AS described_role,
       CASE WHEN cr.lumps IS NOT NULL THEN coalesce(cr.sole, 0) ELSE greatest(coalesce(cr.sole, 0) - 1, 0) END::INTEGER AS described_extra,
       cr.lumps AS described_lumps,
       cr.lump_names AS described_lump_names
FROM {{ source('sources', 'assessments') }} latest
LEFT JOIN {{ ref('specialist_group_species') }} sg ON sg.sis_taxon_id = latest.sis_taxon_id
LEFT JOIN {{ ref('record_counts') }} gbif ON gbif.sis_taxon_id = latest.sis_taxon_id
{%- for src in ['openalex', 'bhl'] %}
LEFT JOIN {{ ref('paper_counts') }} {{ src }} ON {{ src }}.source = '{{ src }}' AND {{ src }}.sis_taxon_id = latest.sis_taxon_id
{%- endfor %}
LEFT JOIN {{ source('link', 'assessment_link') }} link ON link.sis_taxon_id = latest.sis_taxon_id AND link.role = 'primary'
LEFT JOIN match_records mr ON mr.sis = latest.sis_taxon_id
LEFT JOIN {{ counted_elsewhere('whole') }} elsewhere ON elsewhere.holder = latest.sis_taxon_id
LEFT JOIN {{ source('sources', 'taxa') }} colrec ON colrec.col_id = coalesce(gbif.gbif_species_key, link.col_taxon_id, link.col_species_id)
LEFT JOIN (SELECT sis_taxon_id, count(*) AS n FROM {{ source('link', 'assessment_link') }} WHERE role = 'covered' AND counted GROUP BY 1) other
  ON other.sis_taxon_id = latest.sis_taxon_id
LEFT JOIN (SELECT sis_taxon_id, count(*) AS n FROM {{ ref('assessment_history') }} GROUP BY 1) history
  ON history.sis_taxon_id = latest.sis_taxon_id
LEFT JOIN {{ source('sources', 'common_names') }} inat ON inat.source = 'inat' AND inat.kind = 'display'
  AND inat.scientific_name = latest.scientific_name AND inat.kingdom = {{ inat_kingdom("latest.taxon_group") }}
LEFT JOIN {{ source('link', 'described_lists') }} dl ON dl.taxon_group = latest.taxon_group
-- A matched list's (MDD's): the Red List's own list matches each assessment to itself, nothing to show.
LEFT JOIN {{ source('link', 'list_matches') }} lm ON lm.sis_taxon_id = latest.sis_taxon_id AND dl.kind NOT IN ('redlist', 'col-source')
LEFT JOIN claim_roles cr ON cr.sis = latest.sis_taxon_id
LEFT JOIN filed ON filed.sis = latest.sis_taxon_id
LEFT JOIN {{ source('sources', 'rank_aliases') }} class_alias ON class_alias.rank = 'class' AND class_alias.alias = lower(coalesce(filed.s.class_name, latest.class_name))
LEFT JOIN {{ source('sources', 'rank_aliases') }} order_alias ON order_alias.rank = 'order' AND order_alias.alias = lower(coalesce(filed.s.order_name, latest.order_name))
WHERE latest.is_latest
