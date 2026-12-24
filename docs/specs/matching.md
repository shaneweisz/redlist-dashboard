# Matching and counting: which CoL records and GBIF occurrences represent a Red List species

*   **Status:** implemented. The selection is `link/select.ts`, the counting
    `dbt/models/count/usage_owner.sql` (both under `app/scripts/sync/`).
*   **Examples and figures:** from sync `2026-12-24T09-35-23Z` (Red List 2026-2,
    CoL COL26.10 XR, GBIF snapshot 2026-12-01), unless a line says otherwise.

The code is the truth about behaviour; this spec is the truth about intent, and
gives the reason for each rule.

| To learn | Read |
|---|---|
| how it works, in a page | [In brief](#in-brief) |
| what a label or flag on the dashboard means | [Cases](#cases), [Doubts](#doubts) |
| whose count a GBIF record goes to | [Counting and the NE list](#counting-and-the-ne-list) |
| why a count looks wrong | [Known risks](#known-risks), then `npm run sync:trace -- "<name or SIS id>"` |
| the exact rules | everything from [Inputs](#inputs) on, in order |

## In brief

GBIF files every occurrence under a Catalogue of Life (CoL) name. To count a
Red List species' occurrences, we find the CoL records that are that species,
then count what GBIF files under them.

1. **Look up its name.** GBIF's name matcher says where GBIF files the Red
   List name. If CoL has the same name by other authors (a homonym), the Red
   List's author citation picks between them.
2. **Look up its other names.** The Red List's synonyms, and for some groups
   the names a published checklist files under the species, add the CoL records
   that are the same species or part of it.
3. **Count the whole CoL species, or part of it.**
   - CoL has the species, perhaps under another name: all of it counts, less
     what point 4 gives another species. *Sorbus greenii* is CoL's *Aria
     greenii*, and counts its records.
   - CoL has split it into several species: each of them counts.
   - CoL files its name inside a broader species: only the records under its
     own name count, and the rest stay with the broader species.
4. **Count each record once**, for at most one species, by the name it is filed
   under. Where one assessed species' name sits inside another species, its
   records count for it and not for the broader one, and the dashboard says how
   many went elsewhere. A species that CoL holds only under the name of another
   assessed species counts nothing: that species counts the records.
5. **The rest is Not Evaluated.** What no assessed species counts stays with its
   CoL species.

**Doubts are flagged, not hidden.** Where the names leave real doubt, such as a
homonym the citation can't settle, the count is still shown, with a flag (⚑)
saying why. The rules alone decide, with no exceptions for single species.

**The main limit.** The rules compare names and citations, not how each group's
experts draw the species. For 84 % of groups CoL follows another source than
the Red List Authority ([Garnett et al.
2026](https://doi.org/10.1111/cobi.70306)), and GBIF files by name. See
[Known risks](#known-risks).

## Words

| Word | Means |
|---|---|
| **case** | how CoL holds an assessed species: same name, different genus, renamed, lumped, split, another assessment, no match ([Cases](#cases); `match_case`) |
| **relation** | what one CoL record is to the species (below) |
| **doubt** | why a match may be wrong; the count is still shown, flagged ⚑ ([Doubts](#doubts)) |
| **owner** | the one species a CoL record's occurrences count for ([Counting](#counting-and-the-ne-list); `usage_owner`) |

A **CoL record** (or usage) is a name with its authorship and status. Its
**CoL species**, `speciesOf` in the rules, is the accepted or provisionally
accepted species it leads to; for a species' own record, that is itself. The
relation of a record says what counts:

| Relation | The Red List species… | Counts |
|---|---|---|
| **is** | is the record's CoL species | the whole CoL species |
| **split into** | includes that CoL species, and others | the whole CoL species |
| **part of** | is one name inside that CoL species | the records under that name |
| **refused** | isn't it, or another assessed species has it | nothing |

In this repo *backbone* means only GBIF's own taxonomy, frozen in 2023, never
CoL, and CoL's curated release is "the curated release", not "Base".

The words only a reviewer of links meets are under [Output](#output).

## Inputs

**Per assessed species**, from the Red List: its `name`, `authority`, kingdom,
phylum, and synonyms (by name, alphabetically), each with its distinct non-empty
authors. A name that more than one current Red List species claims, assessed or
not, as a synonym or as its own name, is dropped before this, as are
infraspecific synonyms (`sources/assessments.ts`). The **assessed names** are
every species' `name`.

**From GBIF's matcher** (matching-ws), asked for `name` with kingdom to family
as hints and no authority: `match_type`, the **answer**, and the
**alternatives** in its order, each with a `classification` (its points against
the hints).

**For any CoL record**: name, authorship, rank, status, `speciesOf` (with its
name, authorship, class, kingdom, phylum and family), and the occurrences GBIF
files under it and the records below it. Statuses are in the matcher's forms
(`SYNONYM`, `AMBIGUOUS_SYNONYM`, `MISAPPLIED`). Ids are strings, ordered by code
unit: an arbitrary but fixed order.

**Checklist names**, for groups whose described list has a published checklist
(`src/config/described-lists.ts`): the names it files under the species. The
species' own name is left out, and so is a name two species yield.

| Checklist | Names taken |
|---|---|
| BirdLife (birds) | each subspecies, as the species it would be (*Corvus corone cornix* → *Corvus cornix*), and each synonym, as written |
| MDD (mammals), the Reptile Database (reptiles), WCVP (vascular plants) | the name of each CoL species it files under the listed species an assessment matches (*Quercus crispula* under *Q. mongolica*) |

BirdLife's species must be exactly the Red List's, by id and name, or the sync
stops. The others have no Red List ids, so their names are made first, from the
match of Red List to checklist, and only where one assessment matches the listed
species ([described-lists.md](described-lists.md)). Which CoL species qualify is
in `writeListChecklist` (`link/lists/named.ts`) and `writeWcvpChecklist`
(`link/lists/wcvp.ts`).

Checklist names come before the Red List's synonyms, so that a synonym of the
same name doesn't take the record first as *part of*.

## Name tests

The rules compare names only with these tests, all in `link/name-rules.ts`,
which also holds the codes' spelling rules:

- **`compareAuthors(a, b)`**, of two citations:
  - `same`: written alike, or sharing an author's name, with no conflict of year
    or of the author in brackets;
  - `other`: no author in common, even abbreviated or misspelt, and no year in
    common;
  - `unclear`: anything between; either one missing; or a bare initial ("L.")
    against a different citation.

  To compare a citation with a record or a CoL species is to compare it with its
  authorship.
- **The same name**: equal in lower case, without ×, whitespace collapsed.
  "**Another assessed name**" is the same name as another species' `name`.
- **`orthographicallySame(a, b)`**: one name under the codes' spelling rules
  (*pallasii* / *pallasi*).
- **A respelling**: epithets that are `orthographicallySame`, or differ only in
  - a gender ending (*niger* / *nigrum*, *simulator* / *simulatrix*), or
  - a genitive ending: -i, -ii, -ae, -iae, -orum, -arum, -iorum, -iarum, the
    longest that fits (*jamesi* / *jamesorum*), or
  - **at most 2 letters** (Levenshtein).
- **`sameOrganism(a, b)`**: any of
  - the same name;
  - the same epithet;
  - different genera, and epithets that differ only in a gender ending;
  - the same non-empty authorship, and a respelling.
- **`isCoLRespelling(synonym, accepted)`**: one genus, the same citation, and
  different epithets that are a respelling.

*Why 2 letters*: a respelling is only ever asked of names with the same
citation, which is the evidence. The limit is the one tuned number. 3 merged
different words from one paper (*Drimys confertifolia* / *confertiflora*), and
Taxamatch's limit, which grows with length, merged a snake with a king cobra
(*Hoplocephalus bungaroides* / *Ophiophagus bungarus*).

Three tests of a citation or a place:

- **The Red List citation** (below, "the citation") is `authority` without
  "ined." and a comma before it; none if empty.
- **Informal or qualified**: a name matching
  `/\b(aff|cf|sp|spp|nov|indet)\.|\[|\bsp\b/i`, or a citation matching
  `/\bauct\b\.?|\bnon\b|\bsensu\b/i`. A synonym's author is **qualified** by
  that citation pattern, or by `/\bpro parte\b|(^|[\s,(])p\.\s?p\./`
  (case-sensitive, so "P.P.J. Herman" isn't).
- **Agrees with the lineage**: `speciesOf` exists, and its kingdom and phylum
  each equal the Red List's, ignoring case. A value missing on either side
  counts as equal, and so do Heterokontophyta and Ochrophyta. *Why*: without
  this, a homonym in another phylum would count. Class isn't checked, as
  classifications disagree on classes far more often than on phyla.

## Candidates and groups

**Candidates** are the matcher's answer and alternatives, once each, that

- are at species rank,
- aren't `MISAPPLIED` (a misapplied name is by definition another organism),
- agree with the lineage, and
- have the same name as `name` or as the answer, or are `orthographicallySame`
  as `name`.

**Groups** are candidates with the same `speciesOf`: one group, one possible
organism. CoL often holds a species twice, and GBIF files under both (*Miconia
ramboi*, once accepted and once provisional), so groups also join, transitively,
where a record of one and a record of the other are copies and the citation
compares `other` with neither.

Two records are **copies** when their names are the same or
`orthographicallySame`, and either

- their authorships compare `same`, or
- both are accepted or provisional, their `speciesOf` have the same non-empty
  class, and their authorships don't compare `other`.

A group **matches** when the citation compares `same` with one of its records.
The answer is **contradicted** when the citation compares `other` with it.

## Steps

The steps choose groups. *A* is the answer's group (none, if the answer isn't a
candidate), and *M* the groups that match. The first that applies:

| Step | When | Taken |
|---|---|---|
| 1 | the name or citation is informal or qualified | nothing; reason `informal or qualified name` |
| 2 | there are no candidates | nothing; reason `no candidate` |
| 3 | a group matches, or there is an *A* that isn't contradicted | every group in *M*, and *A* if the answer isn't contradicted |
| 4 | there is an *A* (so it is contradicted, and nothing matches) | *A* |
| 5 | otherwise (no *A*, and nothing matches) | the groups with a record the citation doesn't compare `other` with; if none, every group |

At step 1 no candidates are looked for, so there are no untaken groups either.

Every record of a taken group is taken: the answer first, then in the matcher's
order. A contradicted answer is still taken at step 3 if its group is in *M*.

*Why this order*:

- The matcher's answer is where GBIF files occurrences of the bare name, so it
  stays unless the citation contradicts it (3). Even then it is kept when
  nothing else matches (4), since GBIF still files the bare name there. If every
  record taken is by other authors, the doubt `other authors` says so.
- A homonym the citation settles takes only its own group. One where it matches
  several takes them all, with a doubt.
- Taking the answer only when no group matches was no more accurate on the 28
  species where it differed when tested, and can lose the bare name's records.
  The Red List cites *Sambucus nigra* as "Lour.", so the elder's 1.17M records
  would be lost to a Lour. record with none.
- Taking every group counts some that no evidence points to, so only step 5
  can.

## Relations of the steps' records

For each record *r* the steps take, with *s* = `speciesOf(r)`, the first that
applies:

| | When | Relation | Example |
|---|---|---|---|
| 1 | *r* is `AMBIGUOUS_SYNONYM` | **part of** | *Polygonum punctatum*, under *Persicaria punctata* |
| 2 | *r* is a `SYNONYM`, `isCoLRespelling(r, s)`, and *s* isn't another assessed name | **is** | *Lepilemur jamesorum* → *L. jamesi* |
| 3 | `sameOrganism({name, citation}, s)`; or `name` and *r*'s name are `orthographicallySame` and `sameOrganism(r, s)` | **is**, or **refused** if *s* is another assessed name | *Sorbus greenii* → *Aria greenii* |
| 4 | `sameOrganism({name, citation}, r)`, or `name` and *r*'s name are `orthographicallySame` | **part of** | *Dasypus mexicanus*, under *D. novemcinctus* |
| 5 | otherwise | **refused** | |

*Why*: a record leads to a species that is either

- this organism under another name: *is*, or *refused* where that name is
  assessed itself, as its own assessment counts it; or
- another species that holds this one's name among its synonyms: *part of*,
  whether or not that species is assessed.

Rule 2 compares CoL's two citations with each other, so it holds where the Red
List writes its own differently.

## Synonym records

For a species at steps 2 to 5, its checklist names and then its Red List
synonyms, each in order, add CoL records. `name` and "the citation" are still
the species' own, not the synonym's.

*Why*: CoL may hold as separate species what the Red List treats as one
(*Butorides striata* includes the green heron, CoL's *B. virescens*), or file
under another species what the Red List lists as a synonym.

A synonym that has authors, all of them qualified, adds nothing: it names part
of a taxon, or a misapplied name (*Alchemilla xanthochlora*'s synonym *A.
vulgaris* "auct.").

### Which records

Those with the synonym's name, or one `orthographicallySame`, that

- are at species rank, not `MISAPPLIED`, and agree with the lineage,
- aren't already added, by the steps or an earlier name,
- don't lead to a CoL species this species already counts whole, and
- have an authorship that at least one unqualified author of the synonym
  doesn't compare `other` with (any authorship, if the synonym has no authors).

If an unqualified author compares `same` with any of them, only the records that
compare `same`, and the [copies](#candidates-and-groups) of those among them
(direct copies, whatever the Red List citation says), are kept. This comes
before the relation rules below, and counts records they then don't add. So
*Pogostemon crassicaulis*'s synonym *Mentha verticillata* D.Don takes the D.Don
record, not the hybrid *Mentha × verticillata* L.

They are added accepted and provisional first, then by `id`. Whether a record is
already added, or leads to a CoL species already counted whole, is checked again
before each one, so once a record makes this species count a CoL species whole,
no later record leading to it is added.

### A Red List synonym

For each record *r*, with *s* = `speciesOf(r)`, the first that applies:

| | When | Relation |
|---|---|---|
| 1 | `sameOrganism({name, citation}, s)`, and either *r* is *s* and the citation doesn't compare `other` with *s*, or *r* is a `SYNONYM` and the citation compares `same` with *s* | **is** (*Isoaeschna isoceles*'s synonym *Aeshna isoceles* → *Anaciaeschna isoceles*) |
| 2 | *r* is *s* | **split into** (*Vicia sepium*'s synonym *V. dumetorum*) |
| 3s | a record the steps took, even a *refused* one, leads to *s* | **part of** |
| 3 | otherwise | **part of**, with the doubt `synonym filed elsewhere` if it has occurrences (*Salvelinus alpinus*'s synonym *Salmo umbla*, under *Salvelinus umbla*); but not added if *s* is another assessed name, or another assessed species' steps count it whole |

In 1 and 2, the record is **refused** instead if *s* is another assessed name.
They don't ask whether another assessed species' steps count *s* whole (its
steps, before any synonyms, have an *is* record leading to it). If they do,
[one of the two claims](#when-two-species-claim-one-col-taxon) wins, normally
the steps'.

*Why 1 asks a synonym for `same`*: to keep out an epithet shared by chance. The
snowberry *Symphoricarpos albus* (L.) K.Koch and *Chiococca alba* (L.) Hitchc.
compare only `unclear`.

### A checklist name

It adds less, and with more confidence. The record must be the CoL species the
name stands for: *r* is *s*, or *s* is in the checklist's family for the species
and keeps the name's epithet (`orthographicallySame`, whatever the genus). Only
BirdLife's names carry a family, so only a bird can take the second way:
*Bubulcus coromandus* is *Ardea coromanda*, but *Curruca rubicola*, a
whitethroat's subspecies, isn't the stonechat *Saxicola rubicola*, of another
family.

| | When | Relation |
|---|---|---|
| 1 | `sameOrganism({name, citation}, s)`, and the citation doesn't compare `other` with *s* | **is** (*Aquila fasciata*'s checklist synonym *Hieraaetus fasciatus*, a second CoL record of it) |
| 2 | otherwise | **split into** (the hooded crow *Corvus cornix*, under *C. corone*) |

- It is skipped, not refused, where *s* is another assessed name or another
  assessed species' steps count *s* whole.
- Once every species is selected, a CoL species that two species' checklist names
  added is removed from both. Nothing skipped because of it is reconsidered.
- It never brings a doubt.

*Why no doubt*: the checklist says outright that the species includes it, which
a synonym only suggests. *Why at all*: CoL holds as species of their own what
the checklists file under an assessed one: 321 names for 243 birds, 966 for 821
plants, 176 for 87 mammals and 18 for 18 reptiles. They bring 27M GBIF records,
nearly all of them birds'.

## Doubts

A doubt marks a species whose records may be wrong. It never changes which
records are taken. The first seven are read from the steps' records (steps 3 to
5), the last two from Red List synonyms' records (steps 2 to 5). A species lists
them in this order:

| Doubt | Holds when | Why it's a doubt |
|---|---|---|
| `chosen by the citation` | the answer isn't taken, or isn't a candidate | the records aren't where GBIF's matcher files the name |
| `homonym` | there is more than one group, unless exactly one matches and only it is taken | several organisms share the name |
| `other authors` | the citation compares `other` with every taken record | nothing taken is the Red List's name |
| `other spelling` | the answer is taken, `match_type` isn't `EXACT`, and its name isn't `orthographicallySame` as `name` | the matcher guessed a spelling |
| `ambiguous synonym` | a taken record is `AMBIGUOUS_SYNONYM` | CoL itself isn't sure |
| `placed elsewhere` | a taken record's `classification` is below 0 | its family to class disagree with the matcher's hints more than they agree |
| `counts nothing` | every one of the steps' records is *refused* (synonym records may still count) | the Red List's own name counts nothing |
| `split, authors unclear` | a synonym's *split into* record that none of its unqualified authors compares `same` with (so always, if it has no authors) | a bare "L." can't rule out another author's species: *Vicia sepium* counts *V. dumetorum* L. for the Red List's *V. dumetorum* Thuill. |
| `synonym filed elsewhere` | a synonym's *part of* record by [rule 3](#a-red-list-synonym) (not 3s) has occurrences | part of another species' records count here |

A homonym the citation settles doesn't get the doubt `homonym`, though it may
get `chosen by the citation`. Its other groups stay on the NE list with a note
(a flag, if the species has any doubt), since the citation says they are other
organisms.

## Counting and the NE list

### When two species claim one CoL taxon

Settled first. Each species claims taxa through rows, made from its selected
records in order. A row is one CoL taxon: the CoL species for *is* and *split
into*, and [where the count starts](#where-a-part-of-count-starts) for *part of*.
The first record to reach a taxon makes its row, with that record's relation. A
*refused* record claims nothing.

The row of its first step record is its **primary** row, and the rest are
**covered**. A species the steps take nothing for has a primary row that names
no record, and any synonym records' rows are covered.

Where two assessed species claim one taxon, the stronger claim wins and the
other row, a duplicate, counts nothing. In order:

1. primary row before covered;
2. a species with no doubts before one with (the one place a doubt affects a
   count);
3. *is*, then *split into*, then *part of*;
4. the species whose first record has its Red List name exactly as written;
5. the lower SIS id.

### Who owns each record

A CoL species is **counted whole** by the assessed species with an *is* or
*split into* row for it. Then each CoL record's occurrences have at most one
owner, the first that applies:

1. **Part of**: the assessed species whose *part of* count starts at the record,
   or up to three levels above it (the deepest there is in this release).
2. **Whole species**: the assessed species that counts its CoL species whole.
3. **Unassessed**: its CoL species itself.

A record that leads to no species, and that no *part of* count reaches, has no
owner.

*Why*: a *part of* or *refused* record never takes the rest of its CoL species.
*Pararge xiphioides* (assessed) owns what GBIF files under its own name.
*P. aegeria*, which no assessed species counts whole, keeps the rest (3.5M) and
is on the NE list.

### Where a part-of count starts

At the *part of* record itself, with one exception: a plain `synonym` (not an
ambiguous one) filed under a subspecies or other infraspecific starts at that
infraspecific. *Fringilla polatzeki* starts at *F. teydea polatzeki*. The
exception needs the synonym's parent to

- lead to the same CoL species as the synonym (so a synonym that leads to no
  species starts at itself),
- not be that species' own record, nor of rank species, and
- not be the nominate infraspecific, whose last word repeats the second
  (*F. teydea teydea*).

Starting points can nest, and a record goes to the nearest one. *Acer
flabellatum*'s record, an ambiguous synonym, starts at itself, inside *A.
campbellii* subsp. *flabellatum*, where *A. heptaphlebium*'s count starts: *A.
flabellatum* keeps it.

### The GBIF key

The CoL taxon a species' GBIF link opens. Of its rows with occurrences, the
first by:

1. relation: *is*, then *split into*, then *part of*;
2. most georeferenced occurrences, then most occurrences, then lowest id.

*Butorides striata* (*is*) keeps its own, not the green heron's (*split into*).
A *split into* from a checklist name ranks with *part of*, so it outranks the
species' own name only with more records (*Weinmannia heterophylla* has 10, and
opens *W. cordata*, with 133).

### The Not Evaluated list

Every described species that no assessment claims (`awaiting` in
`lists/species/`), with or without records; `lists/ne` holds those with some.
What claims a species ([species-claims.md](species-claims.md)) depends on its
group's described list:

- **The list is CoL's**: an assessment claims the CoL species it counts whole.
- **The group has its own list** (BirdLife, MDD, the Reptile Database, WCVP): an
  assessment claims the listed species it matches. So a listed species can be
  Not Evaluated though an assessment counts its CoL species as *split into*. It
  then shows those records too (*Homonota horrida*, under [Known
  risks](#known-risks)).

Two notes ride on it:

- `may_be_assessed` (flagged; CoL's list only): it is an untaken candidate of an
  assessed species that has a doubt.
- `assessed_here` (a note, not a flag): an assessed species' *part of* records
  lie under it (in a group with a matched list, only if no listed species
  matches that assessment); or, on CoL's list, it has an assessed species' name
  but the citation settled elsewhere.

The build stops if a CoL record has two owners, or if a species on the NE list
doesn't own its own CoL record, unless it is that *split into* case.

### What the dashboard shows of a count

> Each GBIF record is counted for at most one assessed species, by the name it
> is filed under.

So a *part of* record takes its occurrences from the species that would have had
them. That is right where the Red List has split a species CoL still holds as
one (*Cistothorus stellaris*, in CoL's *C. platensis*). It is wrong where one
species is assessed under two names (*Polygonum punctatum* in 2015 and
*Persicaria punctata* in 2020). Neither names nor an assessment's age reliably
tell the two apart, so the rule treats both alike, and the dashboard says what
it did.

**Counted for another species** are the records under the CoL species a count is
made of that another assessed species owns by *part of*. Those CoL species are
the ones an assessed species counts whole, or a Not Evaluated species' own and
any others its list files under it. The count from them plus these records is
every record GBIF files under them, misapplied names aside. An assessed species
counted only by *part of* has none, as it never claimed the rest.

**Stored** as `counted_elsewhere`, computed from `usage_owner` so it can't
disagree with the counts: JSON `[{name, year, records}]`, one entry per owner,
most records first, then by name; NULL when there are none. `year` is the
assessment date's, not the publication's. The records are all records, whichever
the page's toggle shows. It is in `lists/assessed`, and for a Not Evaluated
species in `lists/species`, not `lists/ne`, which has no row for the very species
that lost them all (*Aides namaqua*, whose 46 are all under a name *Alenia
namaqua* owns).

**Shown** in the Taxonomy tab's Catalogue of Life section, and nowhere else:

- Closed, on its line: "17,443 GBIF records · 11,457 counted for another
  species" (or "0 GBIF records · …").
- Open, under the GBIF records counted and outside their total: a row per owner,
  with its name (which opens that species), "assessed 2015", and its records.
- With none, or from a sync without the column, nothing.

It is no label, flag, filter or doubt: many are real splits.

## Cases

Each assessed species has one **case**: how CoL holds it, and so what its count
includes. It is read from the species' rows after
[the contest between species](#when-two-species-claim-one-col-taxon), where a
row that lost is a duplicate, and no longer *is*, *part of* or *split into*
(`caseOf` in `link/assessment-link.ts`). The first that applies:

| Case | When | Counts | Example |
|---|---|---|---|
| `another assessment` | no record is *is*, *part of* or *split into*, but one is *refused* or a duplicate | nothing | *Lycaena clarki* |
| `no match` | no record is any of these | nothing | *Galaxias* sp. nov. 'Verlorenvlei' |
| `split` | a record is *split into* | every CoL species it is or is split into\*, and any *part of* record | *Butorides striata* |
| `lumped` | no record is *is*: only *part of* | the records under its own names | *Pararge xiphioides* |
| `same name` | CoL's species has the Red List's name, under the codes' spelling rules; or the primary row is *is*, and CoL accepts the variant spelling the matcher found (*Synima cordierorum*), or holds the name as a respelling of its species ([relation rule 2](#relations-of-the-steps-records): *Lepilemur jamesorum*) | the whole CoL species\* | *Panthera leo* |
| `different genus` | CoL's species has the same epithet, under the same spelling rules, in another genus | the whole CoL species\* | *Sorbus greenii* (*Aria greenii*) |
| `renamed` | CoL's species has another epithet | the whole CoL species\* | *Candidiopotamon rathbunae* (*C. rathbuni*) |

\* Less any records [counted for another species](#what-the-dashboard-shows-of-a-count).
The last three also count any *part of* record beside the whole species.

In the last three, "CoL's species" is the primary row's if that is a counted
*is*, else that of the first covered *is* row.

`renamed` is rare (29 species). A Red List name that CoL holds as a synonym of a
species with another epithet is usually *part of* it, so `lumped`.

The case says what is counted, and the doubts whether that may be wrong. A
species with doubts is **flagged**, whatever its case.

**Species split off in CoL** is a separate signal, not about the count: Not
Evaluated species that CoL has likely raised out of an assessed one, found where
an old infraspecific name of it, now a synonym, leads to them
(`col_split_candidates`). Their records aren't in the assessed species' count:
*Giraffa camelopardalis* is `same name`, and *G. tippelskirchi* is split off it.

## Output

`npm run sync:select` writes, per species, `{sis_taxon_id, step, reason, doubts,
selected: [{id, relation, relation_step, basis}]}`. `relation_step` is the
number of the relation rule that applied, in the table for that kind of record.

`link/assessment_link.parquet` has the same as one row per CoL taxon
([above](#when-two-species-claim-one-col-taxon)), plus a candidate row for each
untaken group's species that has no row yet, for the NE list's notes. It and
`.sync/review/links.parquet` are for reviewing links. Their words:

| Column | Holds |
|---|---|
| `relation` | as above, and `none` (nothing taken, or a candidate row) or `duplicate` (another species owns the taxon) |
| `role` | `primary` or `covered`; candidate rows are covered |
| `basis` | how a record was reached: `matcher`, the answer itself; `citation`, any other record the steps take, copies too; `synonym`, a Red List synonym's; `list`, a checklist name's |
| `counts` | the whole CoL species, only records under its own name, or nothing |
| `match_reason` | the rule's label |
| `match_case` | the [case](#cases) (primary row only), as `step` and `doubts` are |

In `match_records`, the JSON the app shows, a record's `role` is instead its part
in the count: `counted`, `also` (another name whose records count too) or `not`
(named, not counted).

## Examples

Each is a fixture case, as CoL COL26.10 XR holds it. "Taken" is the steps'
records and the step, then any others.

| Red List | The matcher's answer | Other candidates | Taken (step) | Doubts |
|---|---|---|---|---|
| *Panthera leo* (Linnaeus, 1758) | accepted | none | answer, *is* (3) | none |
| *Lepilemur jamesorum* Louis Jr. et al., 2006 | synonym of *L. jamesi*, same citation | none | answer, *is* (3) | none |
| *Miconia ramboi* Brade | accepted | provisional, Brade (a copy) | both, *is* (3) | none |
| *Hoplocephalus bungaroides* (Schlegel, 1837) | accepted | a synonym under it, Wagler, 1830 | both, *is* (3) | none |
| *Vireo chivi* (Vieillot, 1817) | synonym under *V. olivaceus chivi* | none | answer, *part of* (3) | none |
| *Butorides striata* (Linnaeus, 1758) | accepted | a synonym under it, *B. striatus* | both, *is* (3); three checklist names, *B. virescens* one, *split into* | none |
| *Lycaena clarki* Clark & Dickson, 1971 | synonym of *Aloeides clarki*, also assessed | none | answer, *refused* (3) | counts nothing |
| *Weinmannia heterophylla* Ruiz & Pav. | Kunth (contradicted) | "Ruiz & Pav. ex López", under *W. cordata* (matches) | López, *part of* (3); *W. cordata*, a checklist name, *split into* | chosen by the citation, ambiguous synonym |
| *Rubus fruticosus* L. | a higher rank | L., under *Dasiphora fruticosa* (matches; a CoL error); G.N.Jones; Lour. | L., *is* (3); *R. plicatus*, a checklist name, *split into* | chosen by the citation |
| *Galium palustre* L. | M.Bieb. | L. (matches); Pourr. ex Willk. & Lange | answer and L., *part of* (3); a synonym, *part of* | homonym, ambiguous synonym |
| *Synima cordieri* (F.Muell.) Radlk. | spelled *S. cordierorum* | none | answer, *is* (3) | other spelling |
| *Kuhlia rubens* (Spinola, 1807) | synonym of *Apogon imberbis*, `classification` below 0 | none | answer, *part of* (3); a synonym, *part of* | placed elsewhere |
| *Turdus rubrocanus* Hodgson, 1846 | Gray & Gray, 1847 (contradicted) | "Hodgson, BH, 1844", under *Philepitta castanea* | answer, *is* (4) | homonym, other authors |
| *Amygdalus ledebouriana* Schlecht. | "Schltdl.", synonym of *Prunus ledebouriana* | none | answer, *is* (4) | other authors |
| *Palaina martensi* (Adams, 1866) | a higher rank | (H. Adams, 1867); (Andreae, 1902) | H. Adams, *is* (5) | chosen by the citation, homonym |
| *Ampedus karpathicus* (Buysson, 1885) | misapplied | none | nothing (2); a synonym, *A. suecicus* Palm, 1976, *split into* | none |
| *Galaxias* sp. nov. 'Verlorenvlei' | a higher rank | none | nothing (1) | none |

## Not done, and why

- **One record per species** (#639): a homonym forces a choice. *Galium
  palustre* would count its 126,322 records by the matcher's answer or its
  232,781 by the Red List's author, not both.
- **Asking the matcher with the author**: it then prefers a provisional
  duplicate (301 species lost 42.6M occurrences when tried, #593).
- **Asking the matcher for each synonym**: the answers are mostly hybrids and
  other authors' homonyms (*Ulmus major* → *U. × hollandica*). Looking the names
  up directly avoids that.
- **Matching concepts through each Red List Authority's checklist**: not
  machine-readable for most groups.

## Known risks

- **A split counts another organism**, where the Red List means a synonym only
  in part without saying so. *Catapodium borgesii* (VU) has 3 records of its
  own and counts 23,421 of *C. marinum*, and no doubt flags it.
- **One species assessed under two names shares out its records**, and neither
  count is the total: *Polygonum punctatum* and *Persicaria punctata*
  ([above](#what-the-dashboard-shows-of-a-count)).
- **CoL's name for an assessed species is Not Evaluated.** *Sorbus aria* counts
  what is filed under its own names, and *Aria edulis*, CoL's name for the same
  tree, keeps the rest and is on the NE list. By name this looks the same as
  *Pararge xiphioides* in *P. aegeria*, two real species.
- **A list's species split off an assessment shows records the assessment
  counts.** *Homonota horrida* (Not Evaluated, on the Reptile Database's list)
  reads "660 GBIF records · 6 counted for another species", though *H.
  fasciata*'s count includes all 666: it is *split into* both species, and owns
  the 6 by a *part of* record. 69 list species read this way.
- **A synonym under a subspecies takes the whole subspecies**
  ([where a count starts](#where-a-part-of-count-starts)), even one with another
  epithet. *Prunus bokhariensis* has 47 records under its name and counts
  18,344, mostly *P. domestica* subsp. *insititia*'s.
- **A contradicted answer can count with no doubt**, where its group also holds
  a record with no authorship: the citation then doesn't compare `other` with
  every taken record, so `other authors` doesn't hold.
- **A name test misreads a name.** The commonest is "L.", which
  `compareAuthors` reads as a bare initial, though in botany it is Linnaeus.

## Changing a rule

A rule changes only if both hold; otherwise the case goes under
[Known risks](#known-risks). Fixing species one at a time makes the rules harder
to follow, and tends to move errors rather than remove them.

1. It removes a rule or an exception, or corrects a class of species rather
   than the examples that prompted it.
2. The sync's comparison with the last one (`.sync/review/changes/report.md`)
   shows what gets worse over every assessed species, as well as what gets
   better.

No rule is for one species. The spec, the code and a fixture change together.

## How it's checked

- **Fixtures** (`checks/fixtures/matching.ts`), on every sync: every species
  under [Examples](#examples), and at least one for every doubt and every
  `match_reason`. The sync stops if one fails. A fixture states what the rules
  do, not that they are right.
- **Unit tests**: `link-select` (steps, relations, synonym records), `link-case`
  (cases), `link-rules` (two claims on one taxon) and `name-rules`.
- **The counting rule** is `usage_owner.sql`, once: its dbt unit tests hold the
  rule's cases, and the build refuses a record with two owners.
