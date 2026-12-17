/**
 * lists/assessed: one row per assessed species: its latest assessment, its GBIF
 * key and counts, its latest credits.
 *
 * Built from: assessments (latest), record_counts, paper_counts, lists/assessments (how many
 * years it was assessed in), common_names, assessment_link.
 *
 * Columns:
 *   id                       the SIS taxon id
 *   scientific_name, common_name, taxon_group, class_name, order_name, family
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
 *   list_split               the list species the list splits off it, ';'-joined:
 *                            the ones "split into" names, or the list's species
 *                            split from it (list_species' split_from), for its
 *                            Taxonomy tab
 *   described_role           how it adds to # Described (species/'s described
 *                            species): 'counts' one (of the assessments claiming
 *                            it, the one its list says counts it (list_matches'
 *                            list_counts), else the lowest SIS id), 'shares' one another
 *                            assessment counts, or 'none'. An assessment claims
 *                            the list species it matches (MDD), itself (the Red
 *                            List's list), or the CoL species its link counts whole.
 *   described_extra          the species it counts beyond its first (a CoL split
 *                            counted whole), so that per node: described =
 *                            assessed − none − shares + extra + awaiting, but
 *                            for species the list places in another node
 *                            (specialist_group_species)
 *   described_shared_with    for one that counts a described species other
 *                            assessments also claim (MDD lumps them): their
 *                            names, ';'-joined. These are the 'shares' rows'
 *                            counterparts, one per lumped species.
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
         from_json(match_records, '[{"id":"VARCHAR","name":"VARCHAR","authorship":"VARCHAR","status":"VARCHAR","species":"VARCHAR","role":"VARCHAR"}]') AS recs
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
                      'species': NULL::VARCHAR, 'role': 'also', 'records': g.n} ORDER BY g.n DESC, g.id) AS recs
  FROM (SELECT c.sis, coalesce(t.species_id, c.usage_key) AS id, sum(c.n)::BIGINT AS n
        FROM counted c LEFT JOIN {{ source('sources', 'taxa') }} t ON t.col_id = c.usage_key
        WHERE NOT EXISTS (SELECT 1 FROM nearest x WHERE x.sis = c.sis AND x.usage_key = c.usage_key) GROUP BY ALL) g
  LEFT JOIN {{ source('sources', 'taxa') }} t ON t.col_id = g.id
  GROUP BY g.sis
),
-- The described species (species/) each assessment counts: its group's list's species it
-- matches (MDD), itself (the Red List's own list), or the CoL species its link counts whole.
claims AS (
  SELECT lm.sis_taxon_id AS sis, s.row_key, CASE WHEN lm.list_counts THEN 0 ELSE 1 END AS prio
  FROM {{ source('link', 'list_matches') }} lm JOIN {{ ref('species') }} s ON s.list = lm.list AND s.list_id = lm.list_id
  WHERE s.described
  UNION
  SELECT s.sis_taxon_id, s.row_key, 0 FROM {{ ref('species') }} s WHERE s.list = 'redlist' AND s.described
  UNION
  SELECT l.sis_taxon_id, s.row_key, 0
  FROM {{ source('link', 'assessment_link') }} l JOIN {{ ref('species') }} s ON s.list = 'col' AND s.col_id = l.col_species_id
  WHERE l.relation IN ('is', 'split into') AND s.described
),
-- One assessment per described species is the one it counts for: the one its list
-- says (MDD's most direct match), else the lowest SIS id.
claim_roles AS (
  SELECT c.sis, count(DISTINCT c.row_key) AS claimed, count(DISTINCT c.row_key) FILTER (c.sis = o.owner) AS owned
  FROM claims c JOIN (SELECT row_key, first(sis ORDER BY prio, sis) AS owner FROM claims GROUP BY 1) o USING (row_key)
  GROUP BY 1
),
-- The other assessments claiming the described species an assessment counts: the lump it counts.
shared_with AS (
  SELECT o.owner AS sis, string_agg(DISTINCT a.scientific_name, ';' ORDER BY a.scientific_name) AS names
  FROM claims c
  JOIN (SELECT row_key, first(sis ORDER BY prio, sis) AS owner FROM claims GROUP BY 1) o USING (row_key)
  JOIN {{ source('sources', 'assessments') }} a ON a.sis_taxon_id = c.sis AND a.is_latest
  WHERE c.sis <> o.owner
  GROUP BY 1
),
split_off AS (
  SELECT taxon_group, name, string_agg(DISTINCT child, ';' ORDER BY child) AS names
  FROM (SELECT taxon_group, scientific_name AS child, unnest(string_split(split_from, ';')) AS name
        FROM {{ source('link', 'list_species') }} WHERE split_from IS NOT NULL)
  GROUP BY ALL
),
match_records AS (
  SELECT note.sis, to_json(list_concat(
           list_transform(note.recs, lambda r: struct_insert(r, records := CASE WHEN r.role <> 'not' THEN coalesce(p.n[r.id], 0) END)),
           coalesce(u.recs, [])))::VARCHAR AS records
  FROM note LEFT JOIN per_record p USING (sis) LEFT JOIN unlisted u USING (sis)
)

SELECT latest.sis_taxon_id AS id, latest.scientific_name,
       coalesce(nullif(latest.common_name, ''), inat.name, latest.common_name) AS common_name,
       latest.taxon_group, latest.class_name, latest.order_name, latest.family,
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
       -- Its group's own described list, where it is matched to one (MDD): how, and the species it matches.
       CASE WHEN dl.kind = 'mdd' THEN coalesce(lm.list_match, 'no match') END AS list_match,
       lm.list_id, lm.list_name, lm.list_authorship, lm.list_note, lm.list_related, lm.list_related_ids,
       coalesce(CASE WHEN lm.list_note = 'split into' THEN lm.list_related END, so.names) AS list_split,
       -- How it adds to # Described (species/'s described): it counts a species of the list
       -- (and how many more besides), shares one another assessment counts, or has none.
       CASE WHEN cr.owned > 0 THEN 'counts' WHEN cr.claimed > 0 THEN 'shares' ELSE 'none' END AS described_role,
       greatest(coalesce(cr.owned, 0) - 1, 0)::INTEGER AS described_extra,
       sw.names AS described_shared_with
FROM {{ source('sources', 'assessments') }} latest
LEFT JOIN {{ ref('specialist_group_species') }} sg ON sg.sis_taxon_id = latest.sis_taxon_id
LEFT JOIN {{ ref('record_counts') }} gbif ON gbif.sis_taxon_id = latest.sis_taxon_id
{%- for src in ['openalex', 'bhl'] %}
LEFT JOIN {{ ref('paper_counts') }} {{ src }} ON {{ src }}.source = '{{ src }}' AND {{ src }}.sis_taxon_id = latest.sis_taxon_id
{%- endfor %}
LEFT JOIN {{ source('link', 'assessment_link') }} link ON link.sis_taxon_id = latest.sis_taxon_id AND link.role = 'primary'
LEFT JOIN match_records mr ON mr.sis = latest.sis_taxon_id
LEFT JOIN {{ source('sources', 'taxa') }} colrec ON colrec.col_id = coalesce(gbif.gbif_species_key, link.col_taxon_id, link.col_species_id)
LEFT JOIN (SELECT sis_taxon_id, count(*) AS n FROM {{ source('link', 'assessment_link') }} WHERE role = 'covered' AND counted GROUP BY 1) other
  ON other.sis_taxon_id = latest.sis_taxon_id
LEFT JOIN (SELECT sis_taxon_id, count(*) AS n FROM {{ ref('assessment_history') }} GROUP BY 1) history
  ON history.sis_taxon_id = latest.sis_taxon_id
LEFT JOIN {{ source('sources', 'common_names') }} inat ON inat.source = 'inat' AND inat.kind = 'display'
  AND inat.scientific_name = latest.scientific_name AND inat.kingdom = {{ inat_kingdom("latest.taxon_group") }}
LEFT JOIN {{ source('link', 'described_lists') }} dl ON dl.taxon_group = latest.taxon_group
LEFT JOIN {{ source('link', 'list_matches') }} lm ON lm.sis_taxon_id = latest.sis_taxon_id
LEFT JOIN claim_roles cr ON cr.sis = latest.sis_taxon_id
LEFT JOIN shared_with sw ON sw.sis = latest.sis_taxon_id
LEFT JOIN split_off so ON dl.kind = 'mdd' AND so.taxon_group = latest.taxon_group AND so.name = latest.scientific_name
WHERE latest.is_latest
