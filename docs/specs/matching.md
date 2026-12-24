# Matching and counting: which CoL records and GBIF occurrences represent a Red List species

*   **Status:** Implemented (2026-11-23, `link/select.ts`); on 2026-11-26 an
    agent given only this spec rebuilt the same selection (the rebuild check,
    removed in #716 with the AI reviewers' other tooling)
*   **Releases:** Red List 2026-1, CoL COL26.6 XR (ChecklistBank 315557),
    GBIF snapshot 2026-11-01

This spec states the rules and why each exists. The code is the truth about
behaviour, this is the truth about intent, and the examples, each a fixture
case (`checks/fixtures/matching.ts`), tie the two together.

## How matching works, in brief

GBIF files every occurrence under a Catalogue of Life (CoL) name. To count a
Red List species' occurrences, we find the CoL records that are that species
and count what GBIF files under them:

1. **Its name.** GBIF's name matcher says where GBIF files the Red List
   name. If CoL has the same name by other authors (a homonym), the Red
   List's author citation picks between them.
2. **Its synonyms.** The Red List's synonyms are looked up in CoL too, and
   their records count where they are the same species.
3. **Whole or part.** Where CoL has split the species into several, each of
   them counts for it. Where CoL files its name as part of a broader species,
   it counts only what GBIF files under its own name; the rest stays with the
   broader species.

For example, the Red List's *Sorbus greenii* is a synonym of *Aria greenii*
in CoL, so it counts *Aria greenii*'s records.

**Doubts are flagged, not hidden.** Where the names leave real doubt, such as a
homonym the citation can't settle, we still show a count, and flag the match
(the GBIF matching card lists why). The rules alone decide the count, with
no exceptions for single species.

**Its limits.** It works by names, not by how each group's experts draw the
species, because for most groups CoL follows another checklist than the Red
List. One known risk is a synonym meant only in part (some plants once
called B are our species, not all of B), which the Red List seldom marks and
the rules then count whole ([Known risks](#known-risks)).

The rest of this spec gives each rule exactly, with the reason for it.

## Words

Four words are what a reader of the dashboard meets, and the code, docs and
app use them in one sense each:

- **case**: how CoL holds an assessed species, one of seven: same name,
  different genus, renamed, lumped, split, another assessment, no match
  (`match_case`; the match card's bars). See [Cases](#cases).
- **relation**: what one CoL record is to the species: **is**, **part of**,
  **split into**, or **refused** (the link table also writes `none`, nothing
  taken, and `duplicate`, a record another species owns).
- **doubt**: why a match may be wrong. The count is still shown, flagged ⚑.
- **owner**: the one species a CoL usage's GBIF records count for
  (`usage_owner`). See [Counting and the NE list](#counting-and-the-ne-list).

For reviewing links only, in `assessment_link` and `.sync/review/links.parquet`:
**basis** (how a record was reached), **step** (which step took it),
`match_reason` (the rule's label; every one has a fixture), `col_treatment`
(what CoL makes of the record), `counts` (the whole CoL species, only records
under its own name, or nothing) and **role** (`primary`, the first record the
steps took; `covered`, the rest: synonym records and candidate rows). In
`match_records`, the JSON the app shows, each record's `role` is instead its
part in the count: `counted`, `also` (another name whose records count too) or
`not` (named, not counted).

*Backbone* means only GBIF's own taxonomy, frozen in 2023 (GBIF has indexed by
the CoL XR since October 2026); CoL is never "the backbone". CoL's curated
release is "the curated release", not "Base".

## What it decides

GBIF files each occurrence under a Catalogue of Life (CoL) record: a name, its
authorship and status. For one assessed species, the rule returns 0 to n CoL
records, each with:

- a **relation** to its CoL species (`speciesOf`, the accepted or provisional
  species it leads to): the Red List species **is** it, is **part of** it, is
  **split into** it and others, or the record is **refused** (taken, counts
  nothing);
- a **basis**: `matcher` for the answer record itself, `citation` for every
  other record the steps take (copies in the answer's group too), `synonym`
  for a Red List synonym's record;

and for the species, its **doubts**, or the **reason** nothing was taken.

It works by names and citations, not taxon concepts: for 84 % of groups CoL
follows another source than the Red List Authority ([Garnett et al.
2026](https://doi.org/10.1111/cobi.70306)), and GBIF files by name.

**Principles.** Use what GBIF uses (candidates come from GBIF's matcher,
matching-ws, asked with kingdom to family as hints and no authority). Show,
with doubts, rather than hide. No rule for one case, and no exceptions: a
species the rules can't settle stays flagged.
Deterministic, fast on the saved matcher answers, and traceable (`npm run
sync:trace -- "<name or SIS id>"`).

## Inputs

Per species: its Red List `name`, `authority`, kingdom, phylum, and synonyms
in the Red List's order, each with its distinct non-empty authors. The
matcher's response for `name`: `match_type`, the answer, and the alternatives
in its order, each with a `classification` (its points against the hints).
For any CoL record: name, authorship, rank, status, `speciesOf` with that
species' name, authorship, class, kingdom and phylum, and the occurrences
GBIF files under it and the records below it. Statuses use the
matcher's forms (`SYNONYM`, `AMBIGUOUS_SYNONYM`, `MISAPPLIED`). Ids are
strings, ordered by code unit (an arbitrary but fixed order). The
**assessed names** are every species' `name`.

For a group whose described list has a published checklist (birds:
BirdLife's, `src/config/described-lists.ts`), a species also has its
**checklist names**: each subspecies the checklist files under it, as the
species it would be (*Corvus corone cornix* → *Corvus cornix*), and each
synonym it lists, as written. The species' own name is left out, and so is a
name two species yield. They come before the Red List's synonyms, so a
synonym of the same name doesn't take the record first as *part of*. The
sync stops unless the checklist's species are exactly the Red List's for the
group, by id and name.

Vascular plants have them too, from WCVP (`link/lists/wcvp.ts`,
`writeWcvpChecklist`): each CoL species WCVP files under the WCVP species an
assessment matches, as a synonym of it or of a subspecies or variety of it
(*Quercus crispula* under *Q. mongolica*). WCVP has no Red List ids, so the
names are made at the start of the link stage from the Red List → WCVP match
(`docs/specs/described-lists.md`, "Matching: WCVP"), by CoL's authors: only
a CoL name that leads to one WCVP species, one assessment matches that
species, and one CoL plant species has the name.

## Name tests

The rules use these, all in `link/name-rules.ts` (the one library an
implementer may use; it holds the code's spelling rules):

- **`compareAuthors(a, b)`** → `same`, `other` or `unclear` (either missing,
  mixed evidence, or a bare initial such as "L.").
- **`orthographicallySame(a, b)`**: one name under the codes' spelling rules
  (*pallasii* / *pallasi*).
- **`sameOrganism(a, b)`**: the same name; or the same epithet; or different
  genera and a gender ending; or the same non-empty authorship and a
  respelling.
- **`isCoLRespelling(synonym, accepted)`**: one genus, the same citation, and
  epithets that are a respelling.

Defined here, as they carry choices:

- **The same name**: equal lower-cased, without ×, whitespace collapsed.
  "Another assessed name" is the same name as another species' `name`.
- **A respelling**: epithets `orthographicallySame`, or differing only in a
  gender ending (*niger* / *nigrum*, *simulator* / *simulatrix*), or a
  genitive ending (-i, -ii, -ae, -iae, -orum, -arum, -iorum, -iarum, the
  longest that fits: *jamesi* / *jamesorum*), or by **at most 2 letters**
  (Levenshtein). It is only ever asked of names with the same citation, which
  is the evidence. The limit is the one tuned number: 3 merged different words
  from one paper (*Drimys confertifolia* / *confertiflora*), and Taxamatch's
  length-scaled limit merged a snake with a king cobra (*Hoplocephalus
  bungaroides* / *Ophiophagus bungarus*).
- **Red List citation**: `authority` without "ined." (and a comma before it);
  none if empty.
- **Informal or qualified**: a name matching
  `/\b(aff|cf|sp|spp|nov|indet)\.|\[|\bsp\b/i`, or a citation matching
  `/\bauct\b\.?|\bnon\b|\bsensu\b/i`. A synonym author is **qualified** by that
  citation pattern or by `/\bpro parte\b|(^|[\s,(])p\.\s?p\./` (case-sensitive,
  so "P.P.J. Herman" isn't).
- **Agrees with the lineage**: `speciesOf` exists, and its kingdom and phylum
  each equal the Red List's, ignoring case, where either side's value is
  missing counting as equal. The one equivalence is Heterokontophyta =
  Ochrophyta. Without this, a homonym in another phylum would count. Class
  isn't checked, as classifications disagree on classes far more often than
  on phyla.

## Candidates and groups

**Candidates**: the answer and the alternatives, once each, at species rank,
not `MISAPPLIED` (a misapplied name is by definition another organism),
agreeing with the lineage, and with the same name as `name` or the answer, or
`orthographicallySame` as `name`.

**Copies**: two records with the same or `orthographicallySame` names, and
either their authorships compare `same`, or both are accepted or provisional,
their `speciesOf` have the same non-empty class, and their authorships don't
compare `other`.

**Groups**: candidates with the same `speciesOf`. Groups join (transitively)
when a record of one and a record of the other are copies and the citation
contradicts neither (compares `other` with neither). *Why*: CoL often holds a duplicate with
no authorship or a year off (*Harpia harpyja*), and GBIF files under both. A
contradicted record joins nothing (*Hoplocephalus bungaroides*'s Wagler
record under *Ophiophagus bungarus*, in COL26.6 XR).

A group **matches** when one of its records compares `same` with the
citation. The answer is **contradicted** when it compares `other`. *A* is the
answer's group, *M* the matching groups.

## Steps

The first that applies:

1. The name or citation is informal or qualified → nothing; reason `informal or qualified name`.
2. No candidates → nothing; reason `no candidate`.
3. The union of *M* and (unless the answer is contradicted) *A*, if that
   union isn't empty.
4. *A*, which is then contradicted and nothing matches.
5. (No answer among the candidates and nothing matches.) The groups with a
   record the citation doesn't compare `other` with; if none, every group.

Every record of a chosen group is taken, the answer first, then in the
matcher's order.

*Why this order*: the matcher's answer is where GBIF files occurrences of the
bare name, so it stays unless the citation contradicts it (step 3). Even
contradicted, it is kept when nothing else matches (step 4), since GBIF still
files the bare name there, and the doubt `other authors` says so. A homonym where the citation settles
it takes only its own group; one where the citation matches several takes
them all and doubts it. Trying author-first (*M*, else *A*) was never more
accurate on the 28 species where it differs, and drops where the bare name is
filed (*Sambucus nigra*: 1,166,917 occurrences). Taking every group of a
homonym counts groups no evidence points to, so only step 5 does it, where
every citation is contradicted.

## Relations of the steps' records

For each record *r*, with *s* = `speciesOf(r)`, the first that applies:

1. *r* is `AMBIGUOUS_SYNONYM` → **part of**.
2. *r* is a `SYNONYM`, `isCoLRespelling(r, s)`, and *s*'s name isn't another
   assessed name → **is** (*Lepilemur jamesorum* → *L. jamesi*). This compares
   CoL's two citations, so it holds where the Red List writes its own
   differently.
3. `sameOrganism({name, citation}, s)`, or (when `name` and *r*'s name are
   `orthographicallySame`) `sameOrganism(r, s)` → **is** (*Sorbus greenii* →
   *Aria greenii*); **refused** if *s*'s name is another assessed name, as that
   species counts it.
4. `sameOrganism({name, citation}, r)`, or `name` and *r*'s name are
   `orthographicallySame` → **part of** (*Pleurobema furvum* → *P. furva*,
   under *P. rubellum*).
5. Otherwise → **refused**.

*Why*: a record leads to a species that is either this organism under another
name (*is*), or another species that holds this one's name among its synonyms
(*part of*: count only what GBIF filed under this name, and the rest stays
with that species).

## Synonym records

For a species at steps 2 to 5, each Red List synonym in order adds CoL
records. Here `name` and the citation are still the species' own, not the
synonym's. *Why*: CoL may hold as separate species what the Red List treats as
one (*Butorides striata* includes the green heron *B. virescens*), or file
under another species what the Red List lists as a synonym.

**Which records.** Species rank, with the synonym's name (or
`orthographicallySame`), not `MISAPPLIED`, agreeing with the lineage, not
already taken, not under a CoL species this species already counts whole,
and with an authorship at least one unqualified author of the synonym
doesn't compare `other` with (any authorship, if the synonym has no authors
at all). Accepted and provisional first, then by `id`; the order matters
only for which copy gets in. Then, if any record that passed all of these
filters compares `same` with an unqualified author, only those records and
the records that are a copy of one of them (directly, not transitively; by
the test above, with no citation condition) are added, as the steps prefer
matching records (*Pogostemon crassicaulis*'s synonym *Mentha verticillata* D.Don
takes the D.Don record, not the hybrid *Mentha × verticillata* L.).

"Counted whole" is checked again as each record is added: by the steps, or by
any record added before it, of this synonym or an earlier one (*Mycteroperca
radiatus*'s synonym *Epinephelus doderleinii* adds *E. doederleinii*, which is
*E. radiatus*, and not its copy *E. döderleinii*).

A synonym whose every author is qualified adds nothing: it names part of a
taxon or a misapplied name (*Alchemilla vulgaris* "auct."; *Goggia rupicola*
"[pro parte]"). A synonym the Red List files under two species is dropped
before this (`sources/assessments.ts`).

**Relation**, for each record *r* with *s* = `speciesOf(r)`, the first that
applies:

1. `sameOrganism({name, citation}, s)`, and either *r* is *s* and the citation
   doesn't compare `other` with *s*, or *r* is a `SYNONYM` of *s* and the
   citation compares `same` with *s* → **is** (*Cephalorhynchus australis* →
   *Lagenorhynchus australis*). A synonym needs `same` to keep out an epithet
   shared by chance: *Chiococca alba* (L.) Hitchc. and the snowberry
   *Symphoricarpos albus* (L.) K.Koch compare only `unclear`.
2. *r* is *s* → **split into**.
3. Otherwise *s* is another species. If any of the steps' records (a
   *refused* one too) leads to *s* → **part of**. Else if *s* is another assessed name, or another assessed
   species' steps count it whole, the record isn't added.
   Otherwise → **part of**, with the doubt `synonym filed elsewhere` if it has
   occurrences (*Elymus farctus*'s synonym *E. junceiformis*, under
   *Thinopyrum junceiforme*).

In 1 and 2, *s* being another assessed name makes the record **refused**.

**A checklist name** adds less, and with more confidence. Of the records
above, only one that is the CoL species the name stands for: *r* is *s*, or
*r* is a synonym of an *s* in the checklist's family that keeps the name's
epithet under another genus (*Bubulcus coromandus*, a CoL synonym of *Ardea
coromanda*; not *Curruca rubicola*, the whitethroat's subspecies, which CoL
holds as a synonym of the stonechat *Saxicola rubicola*, of another family).
With no doubt: the checklist says outright that the Red List's species
includes it, which a synonym only suggests.

1. *s* is `name`'s organism under another name (`sameOrganism`, its
   authorship not `other` to the citation) → **is** (*Aquila fasciata*'s
   checklist synonym *Hieraaetus fasciatus*, a second CoL record of it).
2. Otherwise → **split into** (a subspecies; or a synonym that is a species
   the checklist lumps, the green heron under *Butorides striata*).

It is skipped, not refused, where *s* is another assessed name or another
species' steps count *s* whole; and a CoL species two species' checklist
names reach goes to neither. A split-into record from a checklist name
doesn't make its species the GBIF key over the species' own *part of*
record: of those, the one with more records. *Why*: CoL holds 262 species
that BirdLife files under an assessed bird, 966 that WCVP files under
821 assessed plants, and 176 that MDD files under 87 assessed mammals (the hooded crow under *Corvus
corone*, *Zosterops capensis* under the Cape white-eye *Z. virens*); their
22 million GBIF records counted for no one.

## Doubts

A doubt marks a species whose records may be wrong; it never changes which
records are taken. The first seven are computed on the steps' records (steps
3 to 5), and the last two on synonym records (steps 2 to 5), listed in this order:

| Doubt | Holds when | Why it's a doubt |
|---|---|---|
| `chosen by the citation` | the answer isn't taken (or there is none) | the records aren't where GBIF's matcher files the name |
| `homonym` | more than one group, unless exactly one matches and only it is taken | several organisms share the name |
| `other authors` | the citation compares `other` with every taken record | nothing taken is the Red List's name |
| `other spelling` | the answer is taken, `match_type` isn't `EXACT`, and its name isn't `orthographicallySame` as `name` | the matcher guessed a spelling |
| `ambiguous synonym` | a taken record is `AMBIGUOUS_SYNONYM` | CoL itself isn't sure |
| `placed elsewhere` | a taken record's `classification` is below 0 | the matcher scores its family to class against the hints, and below 0 they disagree more than they agree |
| `counts nothing` | every one of the steps' records is *refused* (synonym records may still count) | the Red List's own name counts nothing |
| `split, authors unclear` | a *split into* record (not made *refused*) that no unqualified author of its synonym compares `same` with | a bare "L." can't rule out another author's species (*Vicia sepium* would count *V. dumetorum* L. for the Red List's *V. dumetorum* Thuill.) |
| `synonym filed elsewhere` | a relation-3 synonym record with occurrences | part of another species' records count here |

A doubt is shown with the count; it doesn't stop the count. A homonym the citation settles has no doubt; its other groups
stay on the NE list with a note, since the citation says they're other
organisms.

## Cases

Each assessed species is in one **case**: how CoL holds it, which decides what
its count includes. The link decides it from the relations of its records, the
first that applies (`caseOf` in `link/assessment-link.ts`), and publishes it on
the primary row as `match_case`:

| Case | When | Counts | Example |
|---|---|---|---|
| `no match` | no record is *is*, *part of* or *split into*, and none is *refused* or a duplicate another species owns | nothing | *Galaxias* sp. nov. 'Verlorenvlei' |
| `another assessment` | likewise, but a record was *refused* or is owned by another assessed species: CoL's species is assessed separately | nothing | *Lycaena clarki* |
| `split` | a *split into* record | every species it is split into\* | *Butorides striata* |
| `lumped` | no *is* record: only *part of* | the records under its own name | *Zosterops simplex* |
| `same name` | the first *is* record's species has the Red List's name under the codes' spelling rules, or the record is a spelling variant CoL holds as accepted or as a spelling of the name | the whole CoL species\* | *Panthera leo* |
| `different genus` | that species has the same epithet (by its stem, so *wattsi* is *wattsii*) under another genus | the whole CoL species\* | *Sorbus greenii* (*Aria greenii*) |
| `renamed` | that species has another epithet | the whole CoL species\* | *Dovyalis caffra* (*Dovyalis afra*) |

\* Less any records [counted for another species](#what-the-dashboard-shows-of-a-count).

The first *is* record that counts decides the name: the primary's, unless
another species owns its record, so a covered duplicate's name never overrides
the primary's.

`renamed` is rare (33 species in December 2026): a Red List name CoL holds as a
synonym of a species with another epithet is usually *part of* it, so `lumped`,
since only the records under its own name count.

The case says what is counted; the doubts say whether that may be wrong. A
species with doubts is **flagged** whatever its case.

Beside the cases, the dashboard shows one signal that is not about the count:
**species split off in CoL**, Not Evaluated species CoL has raised out of an
assessed one (an old infraspecific name of it, now a synonym, resolves to them;
`col_split_candidates`). Their records are not in the assessed species' count,
whatever its case: *Giraffa camelopardalis* is `same name`, and *Giraffa
tippelskirchi* is split off it.

## Counting and the NE list

A CoL species is **counted whole** by an assessed species with an *is* or
*split into* record leading to it. Each CoL record's occurrences have one
owner (`count/usage_owner.sql`), the first that applies:

1. **Part of**: a *part of* record owns its occurrences and those of the
   records CoL files beneath it (by parent), down to three levels. Its count
   starts at the record, except a record of status `synonym` (not an
   ambiguous one) whose parent is a non-nominate infraspecific of the same
   CoL species (the parent leads to the species the synonym leads to, is not
   that species' record, is not of rank species, and its own name's last word
   is not its second, as in *F. teydea teydea*), which starts at that parent
   (*Fringilla polatzeki* → *F. teydea polatzeki*). A synonym leading to no
   species starts at itself. Roots can nest; a record
   goes to the nearest root claiming it, then the lower SIS id, then the
   lower root id (*Zosterops simplex* owns the synonym *Z. simplex* filed
   under *Z. japonicus simplex*: its root is the nearer).
2. **Whole species**: otherwise a record counts for the assessed species that
   counts its CoL species whole, if one does.
3. **Unassessed**: otherwise, for the CoL species itself.

*Why*: a *part of* or *refused* record never takes the rest of its species.
*Pararge xiphioides* (assessed) owns what GBIF filed under its own name, and
*P. aegeria*, which no assessed species counts whole, keeps the rest (3.5M)
and is on the NE list.

Each species claims records through rows, made from its selected records in
order: one per CoL taxon it counts from (the CoL species for *is* and *split
into*, or the record itself where it leads to none; the root above for
*part of*), from the first record that names that taxon, with that record's
relation; a *refused* record claims nothing. The row of its first step record
(never a synonym record) is its **primary** row, and the rest are
**covered**; a species with no step record has no primary row. Where two
assessed species claim one CoL taxon, the stronger claim wins, first by:
primary row before covered; no doubts before
doubts; *is*, *split into*, *part of*; the species
whose primary row's record has its Red List name as written; the lower SIS id. The
loser's row counts nothing. (This is the one place a doubt affects
counting.)

The species' **GBIF key** is the record it counts from with the best
relation (*is*, then *split into*, then *part of*), then the most
georeferenced occurrences, then the most occurrences, then the lowest id:
*Butorides striata* keeps its own, not the green heron's.

The **Not Evaluated list** is every described species (`lists/species/`'s
`described`) no assessed species counts whole. Two notes ride on it:
`may_be_assessed` (flagged), a candidate's CoL species not taken for a species
with a doubt; and `assessed_here` (a note, not a flag), an assessed species
whose *part of* records lie under it or whose name it holds but whose citation
settled elsewhere.

The build stops if a record has two owners, or a described species is
neither counted whole nor on the NE list.

### What the dashboard shows of a count

Rule 1 takes records from the species rule 2 or 3 would have given them to.
That is right where the Red List has split a species CoL still holds as one
(*Cistothorus stellaris*, in CoL's *C. platensis*), and wrong where both names
are one species, assessed twice (*Polygonum punctatum* in 2015 and *Persicaria
punctata* in 2020: CoL marks the first an ambiguous synonym, so it is *part of*
the second). Neither names nor an assessment's age reliably tell the two apart.
So the rule treats both alike, and the dashboard says what it did:

> Each GBIF record is counted for at most one assessed species, by the name it
> is filed under.

**Counted for another species**: the records under the CoL species a count is
made of that another assessed species owns through a *part of* record. For an
assessed species, those are the CoL species it counts whole; for a Not
Evaluated species, its own and any others its list files under it. A species
counted only by *part of* records has none, as its count never claimed the
rest of the CoL species. For any other, its count from those CoL species plus
these records is every record GBIF files under them, misapplied names aside.

`counted_elsewhere` holds them, computed from `usage_owner` so they can't
disagree with the counts: JSON `[{name, year, records}]`, one entry per owner
with records there, by records (most first), then name; NULL when there are
none. `year` is the assessment date's, not the publication's, and is null where
the date is. Records are always all records, whichever the page's toggle
shows, as the tab's other counts are. An assessed species has it in
`lists/assessed`; a Not Evaluated one in `lists/species`, not `lists/ne`, which
leaves out a species with no records of its own, the very one that lost them
all (*Aides namaqua*, whose 46 are all under a name *Alenia namaqua* owns).

**Shown** in the Taxonomy tab's Catalogue of Life section, and nowhere else:

- Closed, on its line: "17,443 GBIF records · 11,457 counted for another
  species" (or "0 GBIF records · …").
- Open, under the GBIF records counted and outside their total: a row per
  owner, with its name (which opens that species), "assessed 2015", and its
  records.
- With none, or from a sync without the column, nothing.

It is no label, flag, filter or doubt: many are real splits.

## Output

`npm run sync:select` writes, per species, `{sis_taxon_id, step, reason,
doubts, selected: [{id, relation, relation_step, basis}]}`. `relation_step` is
the relation rule that applied: 1 to 5 for the steps' records; for synonym
records 1, 2, `3` (*s* not reached by the steps) or `3s` (*s* reached by the
steps). `link/assessment_link.parquet` writes the
same as one row per record (the first of the steps' records `primary`, the
rest `covered`, a duplicate `col_taxon_id` once), plus one candidate row per
untaken group's species for the NE list's notes.

## Examples

Each is a fixture case, as CoL holds it in COL26.10 XR. "Taken" is the records and the step.

| Red List | Answer | Other candidates | Taken (step) | Doubts |
|---|---|---|---|---|
| *Panthera leo* (Linnaeus, 1758) | accepted | — | answer (3) | — |
| *Sorbus greenii* T.C.G.Rich | synonym of *Aria greenii* | — | answer, *is* (3) | — |
| *Miconia ramboi* Brade | accepted | provisional, Brade (copy) | both (3) | — |
| *Weinmannia heterophylla* Ruiz & Pav. | Kunth (contradicted) | "Ruiz & Pav. ex López" (matches) | López (3) | chosen by the citation, ambiguous synonym |
| *Rubus fruticosus* L. | HIGHERRANK | L. under *Dasiphora fruticosa* (matches; a CoL error); G.N.Jones; Lour. | L. (3) | chosen by the citation |
| *Galium palustre* L. | M.Bieb. | L. (matches); Pourr. ex Willk. & Lange | answer, L. (3) | homonym, ambiguous synonym |
| *Vireo chivi* (Vieillot, 1817) | synonym under *V. olivaceus chivi* | — | answer, *part of* (3) | — |
| *Lycaena clarki* Clark & Dickson, 1971 | synonym of *Aloeides clarki*, also assessed | — | answer, *refused* (3) | counts nothing |
| *Turdus rubrocanus* Hodgson, 1846 | Gray & Gray, 1847 (contradicted) | "Hodgson, BH, 1844" under *Philepitta castanea* | answer (4) | homonym, other authors |
| *Synima cordieri* (F.Muell.) Radlk. | VARIANT *S. cordierorum* | — | answer (3) | other spelling |
| *Palaina martensi* (Adams, 1866) | HIGHERRANK | (H. Adams, 1867); (Andreae, 1902) | H. Adams (5) | chosen by the citation, homonym |
| *Amygdalus ledebouriana* Schlecht. | "Schltdl." synonym of *Prunus ledebouriana* | — | answer (4) | other authors |
| *Kuhlia rubens* (Spinola, 1807) | synonym of *Apogon imberbis*, −20 | — | answer (3) | placed elsewhere |
| *Galaxias* sp. nov. 'Verlorenvlei' | HIGHERRANK | — | nothing (1) | — |
| *Ampedus karpathicus* (Buysson, 1885) | misapplied | — | nothing (2), and *A. suecicus* Palm, 1976, *split into* | — |
| *Lepilemur jamesorum* Louis Jr. et al., 2006 | synonym of *L. jamesi*, same citation | — | answer, *is* (3) | — |
| *Butorides striata* (Linnaeus, 1758) | accepted | — | answer (3), and *B. virescens*, *split into* | — |
| *Hoplocephalus bungaroides* (Schlegel, 1837) | accepted | Wagler, 1830 synonym under it | answer (3) | — |

## Not done, and why

- **One record per species** (#639): a homonym forces a choice. *Galium
  palustre* would count its 126,131 bare-name or its 229,826 Linnaeus-cited
  occurrences, not both.
- **Asking the matcher with the author, or with each synonym**: with the
  author it prefers a provisional duplicate (301 species lost 42.6M
  occurrences, #593); the synonyms' answers are mostly hybrids and other
  authors' homonyms (*Ulmus major* → *U. × hollandica*), which looking up the
  names directly avoids.
- **Matching concepts through each Red List Authority's checklist**: not
  machine-readable for most groups.

## Known risks

- **A union or split counts another organism**, where a synonym is meant only
  in part without saying so (*Catapodium borgesii*, VU, counts 20,886
  records of *C. marinum*, and no doubt flags it).
- **One species assessed under two names shares out its records**, and neither
  count is the total: *Polygonum punctatum* and *Persicaria punctata*
  ([above](#what-the-dashboard-shows-of-a-count)).
- **CoL's name for an assessed species is Not Evaluated.** *Sorbus aria* counts
  what is filed under its own name, and *Aria edulis*, CoL's name for the same
  tree, keeps the rest and is on the NE list. By name this looks the same as
  *Pararge xiphioides* in *P. aegeria*, two real species.
- **A list's species split off an assessment shows records the assessment
  counts.** *Homonota horrida* (Not Evaluated on the Reptile Database's list)
  shows the 660 records under its CoL species, which *H. fasciata*'s
  assessment, *split into* both, counts whole. Its 6 more under a name
  *H. fasciata* owns by a *part of* record are listed as
  [counted for it](#what-the-dashboard-shows-of-a-count), so the tab reads
  "660 GBIF records · 6 counted for another species" though all 666 are in
  *H. fasciata*'s count. 69 list species read this way.
- **A synonym under a subspecies takes the whole subspecies** (rule 1), also
  where the subspecies has another epithet: *Prunus bokhariensis* has 47 records
  under its name and counts 18,344, mostly *P. domestica* subsp. *insititia*'s.
- **A name test misreads a name.** The largest is "L.", which
  `compareAuthors` reads as a bare initial, though in botany it is Linnaeus.

## Changing a rule

A rule changes only if both hold; otherwise the case goes under
[Known risks](#known-risks). Fixing species one at a time makes the rules harder
to follow, and tends to move errors rather than remove them.

1. It removes a rule or an exception, or corrects a class of species rather
   than the examples that prompted it.
2. The sync's comparison with the last one (`.sync/review/changes/report.md`)
   shows what gets worse over every assessed species, as well as what gets better.

## How it's checked

- **Tests and fixtures**: every example and every doubt is a fixture case,
  run on every build. A fixture states what the rules do.
- **The counting rule** is `usage_owner.sql`, once: its dbt unit tests hold
  the rule's cases, and the build refuses a usage with two owners.
