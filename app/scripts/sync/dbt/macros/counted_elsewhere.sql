{#- counted_elsewhere: the records under a species' CoL species that another
    assessed species owns through a part-of record (docs/specs/matching.md,
    "What the dashboard shows of a count"). A subquery of (holder,
    counted_elsewhere): JSON [{name, year, records}], one entry per owner with
    records there, by records (most first), then name. A holder with none has
    no row. year is the owner's latest assessment date's, null where the date is.

    `holders` names a relation of (holder, sis, species_id), distinct: the CoL
    species each holder's count is made of, and the holder's SIS taxon id (NULL
    for an unassessed one), so its own part-of records aren't another's.

    Read from usage_owner, as every count is, so the two can't disagree: a
    usage is "taken" when its owner counts it through a part-of row. All
    records, in neither record mode's terms. The one copy: assessed and species
    use it. -#}
{% macro counted_elsewhere(holders) -%}
(SELECT holder, to_json(list({'name': name, 'year': year, 'records': records} ORDER BY records DESC, name))::VARCHAR AS counted_elsewhere
 FROM (
   SELECT h.holder, k.sis, any_value(k.name) AS name, any_value(k.year) AS year, sum(k.records)::BIGINT AS records
   FROM {{ holders }} h
   JOIN (
     -- Per CoL species and owner: the records filed under the species that the owner's part-of rows take.
     SELECT t.species_id, o.sis_taxon_id AS sis, any_value(a.scientific_name) AS name,
            any_value(year(CAST(a.assessment_date AS DATE)))::INTEGER AS year, sum(c.n)::BIGINT AS records
     FROM {{ ref('usage_owner') }} o
     JOIN {{ source('sources', 'taxa') }} t ON t.col_id = o.usage_key
     JOIN {{ source('sources', 'occurrences') }} c ON c.usage_key = o.usage_key
     JOIN {{ source('sources', 'assessments') }} a ON a.sis_taxon_id = o.sis_taxon_id AND a.is_latest
     -- EXISTS, not a join: a usage stays one row however many link rows match it.
     WHERE EXISTS (SELECT 1 FROM {{ source('link', 'assessment_link') }} l
                   WHERE l.sis_taxon_id = o.sis_taxon_id AND l.col_taxon_id = o.link_usage_id AND l.relation = 'part of' AND l.counted)
       AND t.species_id IS NOT NULL
     GROUP BY 1, 2
   ) k ON k.species_id = h.species_id AND k.sis IS DISTINCT FROM h.sis
   GROUP BY h.holder, k.sis
 )
 GROUP BY holder)
{%- endmacro %}
