# Described lists: which species a group counts as described

*   **Status:** implemented. The lists are in
    `app/src/config/described-lists.ts`, the matching in
    `app/scripts/sync/link/lists/`. Paths below are short: `link/`, `inputs/`,
    `checks/` and `.ts` files in `precomputed/` are in `app/scripts/sync/`, the
    `.sql` models in its `dbt/models/`, and `lib/` in `app/src/`.
*   **Examples and figures:** from sync `2026-12-24T09-35-23Z` (Red List 2026-2,
    CoL COL26.10 XR, MDD v2.5, Reptile Database of October 2026, WCVP of
    2026-06-04), unless a line says otherwise.

A group's **# Described** and its **Awaiting 1st Assessment** list come from one
list of species, the group's *described list*. By default that is the Catalogue
of Life (CoL). A group whose Red List Authority follows another list, which we
may reuse, takes that one.

| To learn | Read |
|---|---|
| which list a group has, and why | [The lists](#the-lists) |
| how a list is matched to the Red List and to CoL | [Matching](#matching), [Matching: WCVP](#matching-wcvp) |
| how # Described adds up, and what the Taxonomy tab says | [What a reader sees](#what-a-reader-sees) |
| why an assessed species is under another family or genus | [The tree follows the list](#the-tree-follows-the-list) |
| how to add a list | [Adding a list](#adding-a-list) |
| which GBIF records count for no one | [What this leaves](#what-this-leaves) |

## The lists

| Group | Described list | Why |
|---|---|---|
| Mammals | Mammal Diversity Database (MDD), pinned version | IUCN's Table 1a cites it, and most mammal Specialist Groups follow it. CoL takes mammals whole from ITIS, which no mammal group uses. CC BY 4.0. |
| Reptiles | The Reptile Database, pinned by its release's month | Table 1a cites it, and gives its species count (12,687). CoL's reptiles are an earlier copy of it (June's) plus 44 ITIS names. Its site states no licence; ChecklistBank's copy is CC BY. |
| Birds | The Red List itself | BirdLife's checklist is the Red List's bird taxonomy and Table 1a cites it. Every species on it is assessed, so the assessed birds are the list. CoL takes birds from ITIS. |
| Molluscs | CoL, only the species it takes from MolluscaBase | Table 1a cites MolluscaBase. CoL's other mollusc species are ITIS names that MolluscaBase rejects or doesn't know (1 of 545 accepted, checked 2026-12-14). |
| Flowering plants, gymnosperms, ferns and allies | Kew's World Checklist of Vascular Plants (WCVP), pinned by its release date | The Red List's taxonomic reference for vascular plants. CoL takes most plants from World Plants. CC BY 3.0. |
| Every other group | CoL | |

Amphibians (Amphibian Species of the World), fishes (Eschmeyer's Catalog of
Fishes) and algae (AlgaeBase) would follow their Table 1a source too, but none
may be downloaded and reused today. Amphibian Species of the World was tried in
December 2026 and left: its 9,171 species could only be read page by page, hours
each month, for a count 2.7% from CoL's.

**Checked against Table 1a** (`validate-table1a.test.ts`). Every group whose
list isn't CoL's must give Table 1a's described figure exactly, but for the gaps
written down there, so any change shows. Birds and reptiles have none:

| Group | Table 1a | # Described | CoL | Why they differ |
|---|---:|---:|---:|---|
| Mammals | 6,887 | 6,886 | | Table 1a counts *Homo sapiens*, which the Red List doesn't assess |
| Flowering plants | 369,000 | 343,729 | 357,704 | WCVP is followed as the Red List's plant authority, not to reproduce Table 1a. Hybrids are left out, as in Kew's own totals |
| Gymnosperms | 1,113 | 1,186 | 1,255 | the same |
| Ferns and allies | 11,800 | 13,198 | 14,094 | the same |

Molluscs need only be within 1%: they are 89,708 against 89,932. Table 1a read
MolluscaBase's live site on 10 November 2026, a figure no copy keeps; CoL holds
ChecklistBank's copy of 2026-10-01. CoL's 174 living *provisionally accepted*
MolluscaBase species are left out: those sampled are synonyms or temporary names
there (*Pisidium subtruncatum*).

## One row per described species, whichever list

`lists/species/` holds every group's list. A group on CoL has CoL's species
(`list = 'col'`; molluscs too). A group with its own list has that list's rows
instead (`mdd`, `reptiledb`, `wcvp` or `redlist`), and none of CoL's.

Two columns answer what every reader asks, so no reader works them out again:

* **`described`**: whether it counts. Domestic forms and humans never do. A CoL
  species must be in CoL's curated release, and either extant or assessed as EX
  or EW (a mollusc must also come from MolluscaBase): CoL's extinct species
  include fossils. Extinct species on another list do count. *Why*: MDD holds
  only those extinct after 1500 CE, the Red List's own cutoff for Extinct, so
  each could be assessed as EX. 25 have no assessment and await one.
*   **`awaiting`**: described, and no assessment claims it, that is, counts it as
    assessed ([species-claims.md](species-claims.md)).

Two more say how to reach it:

* **`col_id`**: the CoL species it is, if there is one. A species awaiting
  assessment reaches its GBIF records, literature counts and CoL's synonyms
  through it, so without one it shows none. An assessed species' records come
  from its own link to CoL ([matching.md](matching.md)).
*   **`row_key`**: `col-<col_id>` where it has a CoL species, so links to it
    survive a change of list; else `mdd-<id>`, `reptiledb-<id>`, `wcvp-<id>`, or
    `sis-<id>` for a bird.

## Matching

A list from outside CoL is matched twice, and neither match decides the other:

*   **Red List → list decides who is assessed**, and so who awaits. It is
    direct, never through CoL, so an error in the Red List's CoL link can't put
    an assessed species on the Awaiting list.
*   **List → CoL is for GBIF records only.** A wrong match gives a wrong record
    count, never a wrong list.

The Red List → CoL link, which counts an assessed species' records, has its own
rules ([matching.md](matching.md)).

The birds' list needs no match: each assessment is its own row. Its CoL species
is the one its link says it is, if no other bird's is the same.

What the first match gives:

| | MDD | Reptile Database | WCVP |
|---|---:|---:|---:|
| Assessments | 6,060 | 10,405 | 79,523 |
| same name | 5,588 | 10,073 | 73,874 |
| spelling variant | 86 | 23 | 353 |
| Red List synonym | 39 | 53 | 59 |
| list synonym | 342 | 176 | 2,697 |
| different genus | 0 | 40 | not a step |
| no species in the list | 5 | 40 | 2,540 |
| Assessments in lumps → species they make | 305 → 137 | 270 → 115 | 42 → 21 |
| Species awaiting assessment | 999 | 2,477 | 281,151 |
| of those, with no CoL species | 381 | 43 | 8,205 |

### By name: MDD and the Reptile Database

Both use one ladder of steps (`link/lists/named.ts`); each list's own file
(`mdd.ts`, `reptiledb.ts`) says only how its release reads. Names alone are
enough, because these groups have no homonyms to tell apart. A step is tried
only for a species the steps above it left unmatched, and only counts when it
leads to one species.

| Step | Red List → list: an assessment is the listed species | List → CoL: a listed species is the CoL species |
|---|---|---|
| same name | with its name | with its name |
| spelling variant | with its name spelt another way the codes allow (`link/name-rules.ts`: *darwini*, *darwinii*) | the same |
| Red List synonym | with one of its Red List synonyms as name | |
| Red List match | | that the CoL link of its assessment says it *is*, where the assessment matched it by the same name or a spelling variant (of a lump, the assessment matched most directly) |
| list synonym | which the list files its name under: exactly, then spelt another way (*Thylogale lanata*, under *T. brownii*) | whose name is one of the list's synonyms for it |
| different genus | with its epithet, or a spelling variant of it, in the same family, by the same first author in the same year | the same |

*   *Why a different genus needs the family*: Thomas named both *Oxymycterus
    roberti* and *Proechimys roberti* in 1901. For an assessment, the family may
    also be the one the list files its genus in: the Red List's Dipsadidae are
    within the list's Colubridae, so *Philodryas patagoniensis* reaches
    *Pseudablabes patagoniensis*.
*   *Why the Red List match comes before the list's synonyms*: a list's synonym
    may name a population that CoL holds apart. MDD's *Tragelaphus imberbis*
    lists *australis*, which CoL holds as *Ammelaphus australis*.
* **Only names of two words are matched by.** Most subspecies are also listed
  under an old two-word name, so an assessment of one matches the wider species
  as a *list synonym*, often in a lump (*Vipera barani*, in *V. berus*). Only
  where the list has the three-word name alone does the assessment match
  nothing, with the note *subspecies of* (*Eryx tataricus*).
*   **Several assessments may match one listed species**, a *lump*: the Red List
    splits what the list holds as one. All of them claim it, and none is picked
    as the one that counts it. *Why*: in 15 of MDD's 137 lumps no assessment has
    MDD's name, so a pick would rest on ids; and where the Red List has already
    widened one assessment to take in the others, a pick could name the wrong
    one.
*   **A listed species split from an assessed one awaits its own assessment.**
    The assessment keeps the species with its name. Of the four giraffes MDD
    holds, *Giraffa camelopardalis* is assessed and three await. That they were
    split from it isn't shown: the evidence is patchy, so a label would be right
    for some species and missing for others.
* **An assessment that no step matches** claims no species. The app says what
  the list makes of its name where it can (`list_note`): *subspecies of* a
  listed species, *split into* several (*Tonatia saurophila*, into *T. bakeri*
  and *T. maresi*), or a *nomen dubium*, which MDD places in no species (*Myotis
  oreias*). The Reptile Database gives only the first (4 assessments).

**Each CoL species goes to at most one listed species**, the earliest step's, or
to none in that step if two reach it. A species awaiting assessment may be
matched to a CoL species that an assessment already counts:

*   as *split into* it: the species keeps it and shows its records. They are in
    the assessment's count too, so the group totals add them once
    (`precomputed/summaries.ts`).
*   as the assessment's own (*is*): the species gets no CoL species. Two species
    can't both be it, so the match is doubtful (*Sorex obscurus* reached
    *Cryptotis obscurus* by the different-genus step).

**Why an awaiting species shows no GBIF records.** Of the 2,477 reptiles
awaiting:

* 43 have no CoL species: CoL lacks the name or holds it only as a synonym, or
  its CoL species went to another listed species or is an assessment's own;
* 216 have a CoL species with no records counted: GBIF has none, or they all
  count for an assessed species;
* 288 more have records but none georeferenced, so show none under that setting.

**Checks.** The sync stops if the release hasn't the species count its entry in
`described-lists.ts` gives, or if a species awaits assessment under an assessed
species' name or its spelling. It lets that pass where the list holds the
assessment's name as a species too: *Diploderma yulongense* (assessed) and *D.
jiulongense* (described in 2023) are one name by the spelling rules and two
species in the list.

The review files (`.sync/review/`) list the assessments that no species matches,
and those whose CoL link leads to another CoL species than their listed species'
does. For mammals that is 116, of which 109 are in lumps, where it is expected.
The rest are where a matching error would show, so a person reads them; the app
doesn't flag them.

### What each release changes

**MDD.** An original combination is read as a name of today: its epithet
lowercase (*Oxymycterus Roberti*), no subgenus (*Microtus (Sumeriomys)
qazvinensis*), ligatures spelt out (*Chætophractus*).

**The Reptile Database.**

*   **Two workbooks**: the checklist, and the synonyms, which come out less
    often (June's, with October's checklist). So a species the checklist has
    since dropped has no row saying where it went.
*   **Order and family.** Its Sauria, Serpentes and Amphisbaenia are filed as
    Squamata, as in the Red List and CoL. A species with no order takes its
    family's. *Buhoma* is filed in a superfamily, Elapoidea, which the Snake
    Specialist Group's remit names.
*   **Authorship.** The checklist leaves out the brackets of a species since
    moved to another genus. Where CoL holds the same name by the same authors
    and year, CoL's form is shown; otherwise the checklist's.
* **Synonyms.** A name filed under a subspecies is its species'. Names with sp.,
  cf. or aff. aren't shown. The file gives no author or year.
*   **No extinct flag and no notes.** Every species counts as described. The
    five *Cylindraspis* tortoises the Red List holds as Extinct aren't in the
    list.
*   **Its species pages go by name**, not id.

### Birds' subspecies

BirdLife's checklist names the subspecies and synonyms it files under each
species. The Red List → CoL link reads them, so a CoL species that BirdLife
holds as a subspecies counts for that assessment: the hooded crow, *Corvus
cornix*, for *C. corone* ([matching.md](matching.md#a-checklist-name)).
BirdLife's site refuses automated downloads, so the workbook is saved by hand,
once per version (`inputs/birdlife.ts`). The sync stops if its species aren't
exactly the Red List's.

### The other CoL species of a list's species

CoL accepts species that a list files under another: *Arvicola scherman*, in MDD
*A. amphibius*; *Lamium argentatum*, in WCVP *L. galeobdolon* subsp.
*argentatum*. Such a CoL species is on no list, so its records would count for
no one. They count for the species the list files it under, and its Taxonomy tab
names each with its share:

| The list's species is | How | MDD | Reptile Database | WCVP |
|---|---|---|---|---|
| assessed, by one assessment | the names go to the Red List → CoL link as checklist names (`writeListChecklist`, `writeWcvpChecklist`, run before the link is built) | 176 CoL species for 87 | 18 for 18 | 966 for 821 |
| awaiting, with a CoL species of its own | `list_species`' `also_col_ids`, which `lists/ne` adds to its count | 8 for 6 | 7 for 5 | 2,845 for 2,172 |

(The second row counts only those with GBIF records.)

*   **A lump's species gets none** through the link: no assessment of the lump
    is picked.
*   **Not a CoL species an assessment already counts whole**: its records and
    names are that assessment's (*Rotheca farinosa*, assessed, in WCVP *R.
    serrata*).
*   **The name must lead to one species.** For MDD and the Reptile Database the
    name alone decides, and it must not be a listed species' own. For WCVP the
    authors must settle it, and a name whose one WCVP record has other authors
    goes to no one.
*   **For MDD and the Reptile Database, only a species that CoL's curated
    release accepts.** *Why*: CoL's extended release holds old combinations
    provisionally (*Phascogale albipes* Waterhouse, 1842). They are no split of
    CoL's, and would mark the species as split in CoL.

Nearby species credits their records to the species too (`ownersOfSpeciesKeys`).

## Matching: WCVP

The same two matches (`link/lists/wcvp.ts`), but for plants a name is not
enough. Plants have homonyms, one name published by different authors for
different plants, and WCVP holds each use of a name with its status and the
accepted name it leads to.

### Red List → WCVP

It follows Kew's own recipe ([rWCVP, "Matching names to
WCVP"](https://matildabrown.github.io/rWCVP/articles/redlist-name-matching.html)):
authors first, then Accepted before Synonym, and a synonym carries the
assessment over only when it is homotypic. It differs so as to need no manual
step: authors are compared by who they are, not as strings; a name the authors
don't settle matches no one, where the recipe lets status pick; and spelling
goes by the codes' rules, where the recipe matches fuzzily and checks by eye.

1.  **Candidates** (`link/lists/wcvp-match.ts`): WCVP's species-rank records
    with the assessment's name, except Misapplied ones, which record someone's
    wrong use of it.
2.  **Authors.** If any candidate's authors agree with the assessment's, keep
    those that agree best:
    1.  written the same, spaces, full stops and case aside;
    2.  else the same authors of the name itself, on either side of an "ex",
        initials, order and abbreviation aside ("Standley", "Standl."; at least
        three letters);
    3.  else the same first author, or the same basionym authors.

    If none agree, a name with several targets matches no one. *Why*: status
    alone can pick another author's plant, as it would Blume's for *Ilex
    macrophylla* Wall., which its authors settle. A name with one target is
    taken, and listed for review (475): nearly all are one authorship written
    two ways.
3.  **Status.** Of those left, the Accepted ones, else the Synonyms. They must
    lead to one accepted taxon.
4. **A name WCVP doesn't hold** goes through its spelling variants, then its Red
   List synonyms, read by name alone. The synonyms match only when all those
   WCVP holds lead to one species.

What the record then says:

| WCVP's record of the name | Match | Assessments |
|---|---|---:|
| Accepted species, or another record of an accepted species' own name (an invalid earlier publication: *Rosa arabica* Crép.) | same name | 73,874 |
| Homotypic synonym of one: the same type, so only the name changed | list synonym | 2,697 |
| Found by spelling, WCVP's own Orthographic record of the accepted name included (*Picrorhiza kurroa*), or by a Red List synonym | spelling variant, Red List synonym | 412 |
| Heterotypic synonym of one: another type, so WCVP lumps it into a wider species | none: *synonym of* | 1,532 |
| Leads to an accepted subspecies or variety | none: *subspecies of* | 414 |
| Unplaced | none: *unplaced* | 189 |
| Not in WCVP, or found by step 4 only as a heterotypic synonym (49 are undescribed, "sp. nov."); or a homonym the authors don't settle | none | 405 |

An Orthographic record of a synonym's name is read as that synonym.

*Why a heterotypic synonym doesn't carry the assessment over*: the Red List
assessed the narrower plant. The wider species hasn't been assessed, and stays
on the Awaiting list. *Viburnum maculatum*, a Balkan endemic with 12 GBIF
records, is in WCVP a synonym of *V. lantana*, with 396,375.

**Checks.** The sync stops if a species awaits assessment under an assessed name
with the assessment's authors as written. With other authors it is another
record of the name, and is listed for review (24), as are the matches made
against other authors and the assessments that no species matches, with why
(`.sync/review/wcvp-matches.tsv`).

### WCVP → CoL

A WCVP species is the CoL species with its name; else its spelling variant; else
the CoL species of the assessment that matches it by name; else a CoL species
whose name WCVP files under it, read by CoL's authors, as a homonym's CoL
species is another plant's. Of several at the last step one is taken (a synonym
of the species before one of its subspecies, then by id) and the rest [count
beside it](#the-other-col-species-of-a-lists-species), so the choice changes no
count: *Ranunculus ficaria* is *Ficaria verna* in CoL, and four other *Ficaria*
count too. The first two steps compare names only, as this match sets only the
record count. As above, each CoL species goes to one listed species. 349,087 of
the 358,113 have one.

**Order, class and group.** WCVP has only families and genera. The rest is CoL's
for the family, else for the genus, and the sync stops on a species it can't
place.

### Native ranges

**An awaiting plant's countries are WCVP's native range**, and nothing else
(`native_countries`): the Awaiting list, its country map, the endemics toggle
and search all read it. *Why not GBIF's countries*, as in other groups: they add
where a plant is introduced or cultivated, and differ by record mode. 872 of the
281,151 have none: no distribution in WCVP, or only doubtful or extinct areas.

**A WCVP area can span countries**, as its areas are TDWG level-3 units (Borneo,
New Guinea, Belgium with Luxembourg, France with Monaco). It then gives every
country its parts lie in (`AREA_COUNTRIES`). So a species may list a country it
isn't in, but never misses one it is native to: every plant of mainland France
is listed under Monaco, and no plant of Israel under Palestine alone. Left out
are a country that holds only an exclave or islets of an area (Spain for Ceuta
and Melilla, Taiwan for Kinmen and Matsu), Clipperton, and the South China Sea's
islands.

**Endemic is native to one country, or to one WCVP area** (`native_one_area`,
`isEndemic`). *Why the area*: by country alone Malaysia would have no endemics,
as both its areas span countries (Malaya with Singapore; Borneo). A species of a
shared area shows under each of its countries, as WCVP doesn't say which it is
in. The countries can't stand in for the area: Borneo alone, and Borneo with
Java, are both Brunei, Indonesia and Malaysia. The Assessed view's endemics are
of one country, as IUCN lists each.

**So a country has an Awaiting list for the vascular plant groups.** A taxon
opened from the Country view shows only its assessed species, as an unassessed
species has no country. Flowering Plants, Gymnosperms and Ferns & Allies keep
the Awaiting card (`hasNativeRange`): Flowering Plants in Colombia, 7,636
assessed and 15,673 awaiting. The count is live (`nativeAwaitingByGroup`), and a
species native to two of the countries counts once. Not for Plants as a whole
(mosses and algae are CoL's, with no range), a taxon below a group, or an ocean
area: there the view goes back to the assessed species.

Switching between Species Assessed and Awaiting keeps the countries picked (not
an ocean area, which no awaiting species has). What else it keeps is
`VIEW_SWITCH_KEEPS` (`lib/filter-params.ts`).

**The native-range overlay** on the map reads the match.
`/api/wcvp-native-range` finds an assessed plant by its assessment (`?sis=`),
and any other by its name (`?name=`), only if one accepted taxon has it: a bare
name can be another author's plant. A *synonym of* or *subspecies of* gets the
wider species' countries, and the source's link says so: too wide a range never
wrongly marks a record as outside it.

## What a reader sees

*   **The # Described popover** names each group's own list. Its toggle switches
    the column between IUCN (Table 1a's figures) and Checklists (these lists).
*   **The Awaiting card's ⓘ** says which list the count is by.
*   **The Source checklist card** counts a listed species under its list.

### How # Described adds up

The line "88.0% of 6,886 described ▾" by the taxon's name opens a panel under
the header (`DescribedSumPanel.tsx`), without switching the view. It is not a
card, because it is not a view. It is left out where the counts aren't the
taxon's own (a region, country, realm or place), and closes while filters narrow
the list.

The sum (`lib/described-sum.ts`) works for any group and any node under it. Its
heading names the list and links to it. For mammals:

       6,060  assessed
    −      5  not a species in MDD
    −    305  assessments lumped in MDD
    +    137  the species they make in MDD
    +    999  awaiting assessment
    =  6,886  described

Three more rules:

*   **A term that is 0 is left out.**
*   **"+ split in CoL"** (or the group's CoL source) counts the extra species of
    an assessment that CoL splits, each of which the assessment counts whole.
*   **"placed in another group"** is what the terms leave: species the list
    files in another group or node than the Red List does. 8 fish assessments
    count species that CoL files under other invertebrates. It is a fact about
    the list, not a doubt, so it has no ⚑.

Each assessment's term is precomputed in `lists/assessed.sql` from [its
claims](species-claims.md): `described_role` is `none`, `lumped` (it claims a
species that others claim too) or `counts`; `described_extra` is the extra
species it alone claims; `described_lumps` names the shared ones. The sync stops
if a group with an entry in `described-lists.ts` doesn't add up exactly, or if
the other groups' differences don't cancel out: a species placed elsewhere moves
between groups, it isn't lost.

**The numbers are lists.** A click lists a line's species (`match=described_…`),
so each can be checked on its Taxonomy tab; Previous and Next keep the open tab
(`tabForStep`). Two lines have no list: "placed in another group", a difference,
and the lumps' species, which are the assessments on the line above. Listed
alone and unsorted, those come lump by lump, by the name of the listed species,
each lump under a grey heading: "MDD: *Acomys cahirinus* · 4 assessments". Pages
allow for the headings, and don't split a lump that fits on one
(`lumpPageStarts`).

**Two more tables, for a matched list**, break down the two counts
(`lib/list-match.ts`): the assessed species by how they were matched to the
list, and the awaiting ones by how they were matched to CoL for their GBIF
records. Each adds up to its count, with each line's share. "Of which" lines cut
across the total: awaiting, *Extinct after 1500 CE* (`match=list_extinct`). The
table of the view not shown is dimmed; a line in it switches to that view. These
keys (`match=list_…`) and the sum's are one selection; the Catalogue of Life
match card's applies as well.

### The Taxonomy tab

It says the same per species, in one column (`TaxonomyTab.tsx`).

**Labels first**, only those that change what counts or need a look, doubts (⚑)
first, each explained on hover:

*   from the CoL match, its doubts, "Lumped in CoL" and "Counted for another
    assessment" ([matching.md](matching.md#cases));
*   on each assessment of a lump, the others: "One MDD species with the Red
    List's *Sorex minutissimus*";
*   where the sources use different families, "In Cyprinidae in CoL", which is
    what lies behind "placed in another group";
* for a species awaiting assessment, "Extinct after 1500 CE", "May be the Red
  List's *X*" (⚑), "Same name as the Red List's *X*", or "Includes the Red
  List's *X* in CoL". The last names an assessed species that counts only part
  of this CoL species. In a group with a matched list it is shown only if no
  listed species matches that assessment: the two may be one under spellings the
  steps don't join (the Red List's *Fowlea melanozostus*, the list's *F.
  melanzosta*). "May be" and "Same name" are only for groups whose list is
  CoL's.

How a name was matched has no label, because the names below show it.

**Then a section per source**: the Red List, the group's own matched list, CoL.
Closed, each is one line: the source (its date on hover), the name it holds the
species under, linked to its page, and what opening it shows ("15 synonyms ·
notes"). Open, it gives the synonyms with their authorities, oldest first (the
one an assessment was matched by first; the Reptile Database's have neither
author nor year, so are by name), and the Red List's or MDD's taxonomic notes.
CoL's adds the GBIF records counted, by CoL species, each linked to GBIF; the
records counted for another species; and the related CoL names that aren't
counted. Synonyms are under the species a source accepts, as sources may accept
different ones. All sections start closed, and close again on another species.

Where an assessed species is on no list, the list's line says what the list
makes of the name: "Split into *X*, *Y*", "Subspecies of *X*", "Synonym of *X*",
each linked to its page there, "Doubtful name", "Unplaced name", or "No MDD
species".

The list's taxonomy is never itself a doubt: a lump, an extinct species or a
name it doesn't hold is the list's view, not a doubt about a count. Nor does a
lump mean an assessment is wrong: its assessor may have weighed the list's view.
So the species list shows no tag for them; the filters find them.

Synonyms, families and notes come from `taxonomy/source_species.parquet`, sorted
by id so that a lookup (`/api/redlist/synonyms?syn_col=&syn_list=`) is one small
read. CoL's include its ambiguous synonyms; MDD's include a species' own
original combination where that differs. A label's species name links to that
species, looked up as the header search does (`SpeciesNameLink`); a name the
dashboard doesn't have stays text.

## The tree follows the list

*Issue #792.*

The tree's rows compare species counted by two classifications. # Described and
# Awaiting are filed by the list's; the Red List has its own, which gives 6,462
assessed species another family. Filed by that, a row would compare two sets of
species: Characidae had 1,074 assessed and 219 described.

**The rule.** An assessed species is filed where the list files the described
species it claims, in `lists/assessed`'s `class_name`, `order_name`, `family`
and `genus`. The Red List's own are beside them, as `redlist_class`,
`redlist_order` and `redlist_family`.

*   **Several claimed species** (372 assessments, all CoL splits): the one with
    the assessment's own name, else the first by row key. For the 9 whose
    species are in several families the choice is fixed, not meaningful. A
    lump's assessments claim one species, so they are filed together.
*   **Rank by rank**: where the list gives no value, the Red List's stays. CoL
    gives 5,278 claimed species no order, most of them molluscs, and 1,499 no
    family. A blank would move them from a named row to "Unclassified".
*   **No claimed species** (5,538), **or only one in another group**: the Red
    List's stays, as nothing says where the list would file it. Such a row can
    show assessed species and no described ones.
*   **`taxon_group` stays the Red List's**, the group it was assessed under. The
    list puts 10 elsewhere: the sum's "placed in another group".
*   **Genus** is the first word of the claimed species' name, else of its own.
    *Sorbus greenii*, in WCVP *Aria greenii*, is under Aria, listed by its Red
    List name. *Sorbus aria* stays under Sorbus: WCVP has it as a heterotypic
    synonym, so it claims nothing. On `species/` it is the first word of the
    name, not the list's parent genus, which some rows lack. Everything that
    asks for a genus reads the column (`GENUS_SQL`, `genusOfRow`).
*   **One name per class and order** (`rank_aliases`): CoL's Teleostei is
    Actinopterygii, so a node's id, and a link by it, hold the species of its
    row.

**What keeps the Red List's classification:**

*   **Specialist Group remits**, which are written against it, and the sync's
    check of them (`checks/specialist-groups.ts`). So no species changes group.
*   **Regional assessments.** *Why*: many of a region's species have no global
    assessment to take the list's filing from (Europe: 8,584 of 22,256), so
    following it would file one region two ways, and a region shows no described
    count to agree with. *The cost*: a node can hold other species under a
    region than under Global. Scombriformes, an order of CoL's, is empty in
    Europe, whose 49 are under Perciformes.

**What a reader loses.** A family or genus that only the Red List uses is no row
or search result, unless an assessment that claims nothing is still filed there:
Afrothismiaceae is gone, Dipsadidae keeps two species, and Monteverdia one of
its 84, the rest being under Maytenus. Each species is still found by its name,
and its Taxonomy tab names the Red List's family on hover. Counts of assessed
species per family no longer match the Red List website's.

**What it doesn't fix.** 51 families still show assessed species and no
described ones, and 53 more assessed than described: assessments that claim
nothing, a lump's several (Cebidae: 30 assessments, 19 species), species placed
in another group, or species the list gives no family.

*Why no toggle*: a second classification would double the prebuilt tree files
and give every family link two meanings.

`COL_CLASS_ALIASES` and `COL_ORDER_ALIASES` (`lib/taxonomy-sql.ts`) still fold
the list's own variants. The nearby-species kinds (`lib/checklist/kinds.ts`)
name families, so they list both spellings where the two differ.

## Adding a list

The cost depends on what the list needs:

**A list CoL takes the group whole from** (MolluscaBase) needs no code: a
`col-source` entry in `described-lists.ts` with the source's key, the `version`
CoL's release holds, and the words the app calls it by. The sync stops when a
CoL release holds another version (`precomputed/col-sources.ts`). It doesn't fit
a list CoL takes only part of: of CoL's 357,704 flowering plants, 105,843 are
from WCVP and 246,173 from World Plants.

**A list matched by name alone** (MDD, the Reptile Database) needs:

1.  an input that fetches and pins its release (`inputs/`), and a kind and an
    entry in `described-lists.ts`;
2.  a `NamedList` (`link/lists/named.ts`): how its release reads into species
    and the synonyms to match by, the synonyms to show, and what it makes of a
    name it doesn't hold;
3. its place in `link/list-species.ts`; in `sync.ts`, which fetches it and
   writes its checklist names for the link; and in `paths.ts` and
   `link/select-inputs.ts`, which name and read those names (without the last,
   `npm run sync:select` leaves the list out and doesn't say so);
4. its gap from Table 1a, if any, in `TABLE_1A_GAP`
   (`validate-table1a.test.ts`), with the reason.

It fits a group with no homonyms. The sync stops if the release has another
species count, if a species awaits under an assessed name, if # Described
doesn't add up or differs from Table 1a by more than the gap written down, or if
a matching fixture no longer holds.

**A list that needs more than names** (WCVP) needs a builder of its own instead
of step 2. It reads the temp tables `list-species.ts` makes (`rl`, the
assessments; `col_acc`, CoL's accepted species by name) and returns its rows for
`list_species`, `list_matches` and `list_synonyms`, whose columns
`list-species.ts` documents. The list → CoL step loop, and the rule for a CoL
species an assessment already counts, are shared (`link/lists/shared.ts`).

After the link stage, everything reads general columns and takes the list's
words, release and species page from its entry; only WCVP's native ranges name a
list. A list matched to the Red List is one whose entry has a `speciesUrl`
(`isMatchedList`). The app's words for a match name no list, because the panel
and tab they appear in do.

## What this leaves

**GBIF records of CoL species that a group's list doesn't hold count for no
one**, unless [the list files them under a
species](#the-other-col-species-of-a-lists-species) or [an assessment's link
counts them](matching.md#a-checklist-name). What is left:

| Group | CoL species | GBIF records | What they are |
|---|---:|---:|---|
| Birds | 24 | 21,111 | BirdLife's checklist doesn't name them, or names them in a genus CoL has no synonym for |
| Mammals | 30 | 12,807 | names MDD doesn't hold, and about a dozen the steps don't reach |
| Molluscs | 318 | 9,415 | not MolluscaBase's |
| Reptiles | 27 | 21,865 | CoL's ITIS names, and species of June's Reptile Database that October's no longer holds |
| Flowering plants | 11,777 | 3,566,373 | see below |
| Ferns and allies | 964 | 155,192 | see below |
| Gymnosperms | 50 | 18,733 | see below |

*   **Mammals.** The dozen are names MDD holds only as a subspecies' (*Aepyceros
    petersi*), species whose only assessment has another name (*Sorex
    navigator*, assessed as *S. alaskanus*), and names CoL accepts twice
    (*Myotis pilosatibialis*). Each would take a rule of its own.
*   **Plants.** 0.6% of their records. No one species is there to count for.
    About a third (checked December 2026) are hybrids, which WCVP accepts and
    the list leaves out (*Platanus × hispanica*), a third names WCVP doesn't
    hold, and a third names that lead to no single species.

**One species awaits with no records because of the Red List → CoL link**:
*Diploderma jiulongense*. The link reads its name as a spelling of *D.
yulongense*, and counts CoL's *D. jiulongense* whole for that. The fix is the
link's, not the list's.

**Search.** An awaiting species with no GBIF records is found by its own name
only when nothing else matches the search. One with no CoL species is never
found by an old name.

**CoL's splits of a listed species.** The match card's note of species that CoL
splits off an assessed one names only species awaiting assessment that CoL
holds, so for birds there are none.
