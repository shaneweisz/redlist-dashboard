/**
 * specialist_group_remits: one row per SSC Specialist Group, its remit as the
 * lists specialist_group_species applies.
 *
 * Built from: specialist_groups and specialist_group_rules (seeds/), the
 * hand-kept remits.
 *
 * Columns:
 *   group_id, section_id   the group, and its section (Mammal Specialist Groups, …)
 *   taxon_groups           the IUCN groups its species come from
 *   class_in, class_out, order_in, order_out, family_in, family_out,
 *   genus_in, genus_out, name_in, name_out
 *                          its in and out rules by rank, lowercased; empty means no rule
 *   extra_names            its also rules: species it holds whatever the rules above say
 *   extra_genera           the same, for a whole genus (the Cactus and Succulent SG's Yucca)
 *   override_names         its only rules: species it holds and no other group does
 *   catch_all              its section's "No / Other SSC Group"
 *   claims                 a group the catch-all leaves out (it names classes or orders)
 *
 * Decisions:
 *   - A catch-all's out lists are its own out rules and every name its section's
 *     other groups include (their in rules and their also rules), so
 *     adding a group never means editing the catch-all too.
 */

WITH groups AS (SELECT * FROM {{ ref('specialist_groups') }}),
rules AS (SELECT * FROM {{ ref('specialist_group_rules') }}),
-- What the other groups of a catch-all's section include, as its exclusions.
claimed AS (
  SELECT c.group_id, r.rank, r.name
  FROM groups c
  JOIN groups o ON o.section_id = c.section_id AND o.group_id <> c.group_id
  JOIN rules r ON r.group_id = o.group_id AND r.rule IN ('in', 'also')
  WHERE c.catch_all
),
outs AS (
  SELECT group_id, rank, name FROM rules WHERE rule = 'out'
  UNION
  SELECT * FROM claimed
)
SELECT g.group_id, g.section_id, string_split(g.taxon_groups, ' ') AS taxon_groups,
  {%- for rank, col in [("class", "class"), ("order", "order"), ("family", "family"), ("genus", "genus"), ("species", "name")] %}
  coalesce((SELECT list(r.name ORDER BY r.name) FROM rules r WHERE r.group_id = g.group_id AND r.rule = 'in' AND r.rank = '{{ rank }}'), []) AS {{ col }}_in,
  coalesce((SELECT list(o.name ORDER BY o.name) FROM outs o WHERE o.group_id = g.group_id AND o.rank = '{{ rank }}'), []) AS {{ col }}_out,
  {%- endfor %}
  coalesce((SELECT list(r.name ORDER BY r.name) FROM rules r WHERE r.group_id = g.group_id AND r.rule = 'also' AND r.rank = 'species'), []) AS extra_names,
  coalesce((SELECT list(r.name ORDER BY r.name) FROM rules r WHERE r.group_id = g.group_id AND r.rule = 'also' AND r.rank = 'genus'), []) AS extra_genera,
  coalesce((SELECT list(r.name ORDER BY r.name) FROM rules r WHERE r.group_id = g.group_id AND r.rule = 'only'), []) AS override_names,
  g.catch_all,
  EXISTS (SELECT 1 FROM rules r WHERE r.group_id = g.group_id AND r.rule = 'in' AND r.rank IN ('class', 'order')) AS claims
FROM groups g
