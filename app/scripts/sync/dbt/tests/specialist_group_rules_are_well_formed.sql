-- The remit seeds say what they mean: each name once per group and rule, names
-- lowercased and trimmed, also rules naming species or genera, only rules species, and a catch-all
-- adding no names of its own to include (its remit is what its section's other
-- groups leave). Returns the rules that break one.
SELECT r.*, 'listed twice' AS problem
FROM {{ ref('specialist_group_rules') }} r
QUALIFY count(*) OVER (PARTITION BY group_id, rule, rank, name) > 1
UNION ALL
SELECT r.*, 'not lowercased and trimmed' FROM {{ ref('specialist_group_rules') }} r WHERE name <> lower(trim(name))
UNION ALL
SELECT r.*, 'also names species or genera, only names species' FROM {{ ref('specialist_group_rules') }} r
WHERE (rule = 'only' AND rank <> 'species') OR (rule = 'also' AND rank NOT IN ('species', 'genus'))
UNION ALL
SELECT r.*, 'a catch-all includes only by leaving out' FROM {{ ref('specialist_group_rules') }} r
JOIN {{ ref('specialist_groups') }} g USING (group_id) WHERE g.catch_all AND r.rule = 'in'
