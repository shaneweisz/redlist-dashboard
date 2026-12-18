# Species claims: one answer to "which assessment counts this species?"

Status: built in PR #754 (revision 2, after two reviews).

## The problem

`species/` (dbt `lists/species.sql`) holds every group's described species:
a CoL species (key `col-<col_id>`) in a group whose list is CoL, and a
list's species (`list_species`, from the link stage's builders) in a group
with its own list: mammals (MDD, matched to the Red List) and birds (the Red
List's own list). A list species CoL holds reuses its key (`col-<col_id>`).

"Which assessments count this row" was answered in three places, each its own
way: `species.sql`'s `awaiting` (a CASE by row kind), `assessed.sql`'s
`claims` CTE (a three-way UNION), and the synonym index (a pick-one rule for
CoL rows, `species.sis_taxon_id` for list rows, a `list_groups` branch). And
each builder kept `list_species.sis_taxon_id` (one assessment per list
species: a lump's "first") in step with its `list_matches` by hand.

## Rule

**An assessment claims** (one table, `lists/species_claims.sql`:
`sis_taxon_id`, `row_key`):

- a list species its list's builder matched it to (`list_matches`; a lump:
  several assessments claim one species; the Red List's own list: each
  assessment claims its own row);
- a CoL species its `assessment_link` reaches with relation `is` or `split
  into`, **where that CoL species' group counts by CoL** (no list of its own,
  or one CoL source). In a group with its own list the list's matches are the
  claims, and a CoL link is only a route to CoL's names and records.

**A described species is awaiting** exactly when nothing claims it.

Checked on sync 2026-12-18T05-50-22Z, the table built from the link stage's
tables as below: for every described row today's `awaiting` equals "nothing
claims it", no exceptions (CoL 157,897 claimed / 1,881,558 not; MDD 5,887 /
999; birds 11,185 / 0), and the claims equal `assessed.sql`'s `claims` CTE
row for row. (Testing the group of the *assessment* instead of the claimed
species' would claim a list's `col-<id>` row through a CoL link from another
group; none today, but the 38-row bug class a first draft had.)

## The model

Built from the link stage's tables and sources only, so `species.sql` reads
it without a dbt cycle:

```sql
SELECT m.sis_taxon_id, s.row_key
FROM {{ source('link', 'list_matches') }} m
JOIN {{ source('link', 'list_species') }} s USING (list, list_id)
UNION
SELECT l.sis_taxon_id, 'col-' || l.col_species_id
FROM {{ source('link', 'assessment_link') }} l
JOIN {{ source('sources', 'taxa') }} t ON t.col_id = l.col_species_id
LEFT JOIN {{ source('link', 'described_lists') }} d ON d.taxon_group = t.taxon_group
WHERE l.relation IN ('is', 'split into') AND (d.kind IS NULL OR d.kind = 'col-source')
```

For this the Red List's builder (`link/lists/redlist.ts`) writes its rows to
`list_matches` too (each assessment matched to its own row,
`list_match = 'is'`), so the model names no list. `assessed.sql` joins
`list_matches` only for a matched list (one join condition, `kind NOT IN
('redlist', 'col-source')`), so birds' rows are unchanged. A claim may name
a key `species/` has no row for (a CoL species outside the described set);
readers join `species/`, so it has no relationships test.

## Changes

| File | Change |
|---|---|
| `lists/species_claims.sql` (new) | the model above, its docs, a uniqueness test |
| `lists/species.sql` | `awaiting = described AND NOT EXISTS (a claim)`; drops `counted_whole`, the CASE, and the `sis_taxon_id` column |
| `lists/assessed.sql` | the `claims` CTE reads `species_claims` joined to described `species/` rows; `claimants`, `claim_roles` unchanged; `list_matches` joined for a matched list only |
| `link/lists/redlist.ts` | writes `list_matches` rows; no `sis_taxon_id` or `redlist_match` on its `list_species` rows |
| `link/lists/mdd.ts`, `link/list-species.ts` | `list_species` loses `sis_taxon_id` and `redlist_match`. MDD's "one matched most directly" pick (`mdd_counts`) stays, only for its CoL match's "red list match" step |
| `precomputed/synonym_index.sql` | below |
| unchanged | `source_species_rows.sql` (its lump count is already over `list_matches`), `specialist_group_species.sql` (which CoL species are rows: another question), `ne.sql` and `sync.ts`'s hidden-species check (their `list <> 'col'` is about CoL splits, not claims) |

**Synonym index.** An old name leads to an assessment through any CoL
species the assessment reaches: the CoL species of each row it claims
(`species.col_id`: the 14 mammals whose assessment has no usable CoL link,
e.g. *Gerbilliscus afer*, need it) and each CoL species its link reaches
(`is`, `split into`). A species awaiting assessment leads through its own
`col_id`. A list's own name for a species, where the assessment claiming it
names it otherwise, is kept (read from `list_species`, so no CoL accepted
names become aliases). The pick-one rule goes: no CoL species
is claimed by two assessments today (0).

## Output changes (built from the link stage on the 2026-12-18 releases, against sync 2026-12-18T05-50-22Z)

- `species/`: the `sis_taxon_id` column goes; `awaiting` unchanged.
- `assessed`: none.
- `synonym_index`: none removed; 1,886 added (2,247,876 → 2,249,762):
  - 707: a lump's assessments each get the lump's old names (today only
    the assessment in `sis_taxon_id` does); e.g. *Cebus albifrons* →
    *Cebus cesarae* too. As a lump is treated everywhere else.
  - 1,179 in CoL groups: an assessment's CoL link to a CoL species outside
    the described set (mostly assessments that claim no described species):
    its synonyms now find the assessment, as a list group's already do.
    Restricting this to keep today's output would need a branch by group.
  - 525 names that led somewhere already now also lead to a second place
    (457 in mammals and birds; 68 in CoL groups, e.g. *Helix
    tigrina*: an awaiting species, and now also the assessed *Chilostoma
    tigrinum*). Search lists both.
- Every other table and summary file: identical.

## Acceptance

- `npx vitest run`, dbt's tests and the sync's checks pass; `tsc`, lint clean.
- A sync from the link stage: `species/`, `assessed`, `ne`, the name and rank
  indexes and the summaries equal today's (bar the dropped column);
  `synonym_index` differs by exactly the rows above. Met.
- After it, no dbt model reads `list_species.sis_taxon_id` or
  `species.sis_taxon_id`, and `species_claims` and `synonym_index` name no
  list kind.

## Not in scope

- Search of a species awaiting assessment that CoL doesn't hold (446 MDD-only
  mammals aren't in `name_index`).
- CoL accepted names as search aliases of assessments.
