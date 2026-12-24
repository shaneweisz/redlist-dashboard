# Species claims: which assessments count which described species

An assessment **claims** the described species it counts as assessed. A
described species that nothing claims awaits a first assessment.

The answer is one table, `lists/species_claims.sql`
(`app/scripts/sync/dbt/models/lists/`), a row per pair: `sis_taxon_id`, the
assessment, and `row_key`, the species' key in `lists/species/`.

*Why one table*: three models once worked this out, each its own way, and had to
be kept in step by hand.

## The rule

Which rule applies depends on the described list of the species' group
([described-lists.md](described-lists.md)):

| The group's list | Groups | An assessment claims |
|---|---|---|
| its own | mammals, reptiles, flowering plants, gymnosperms, ferns and allies; birds, whose list is the Red List itself | the listed species it was matched to (`list_matches`). A bird's assessment claims its own row |
| the Catalogue of Life (CoL), or one CoL source (molluscs) | every other group | each CoL species its `assessment_link` counts whole: relation *is* or *split into* ([matching.md](matching.md)) |

- **Several assessments can claim one species**, where the list lumps what the
  Red List splits. None is picked as the one that counts it.
- **One assessment can claim several species**, where CoL splits what the Red
  List holds as one.
- **In a group with its own list, a link to CoL claims nothing.** It is only the
  route to CoL's names and GBIF records.
- **The group is the species', not the assessment's.** A listed species may have
  a CoL species' key (`col-<id>`). If the assessment's group decided, a link to
  CoL from an assessment in another group could claim it.

## What reads it

- `lists/species.sql`: `awaiting`, which is *described and not claimed*. Every
  reader filters on that column.
- `lists/assessed.sql`: how each assessment adds to # Described
  (`described_role`, `described_extra`, `described_lumps`), and the taxon the
  tree files it in.
- `precomputed/synonym_index.sql`: which assessments an old name leads to. It
  also follows each assessment's link to CoL, as an assessment that claims
  nothing has old names too.

A claim can name a key that `lists/species/` lacks, or holds as not described,
so readers join that table. The usual case is an assessed mollusc that CoL takes
from ITIS: CoL's species isn't described, so it adds nothing to # Described and
keeps the Red List's family in the tree, but its GBIF records count for it. The
model reads only the link stage's tables and sources, because `species.sql`
reads it: the reverse would be a cycle.
