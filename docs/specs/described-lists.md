# Described lists: which species a group counts as described

*   **Status:** Implemented (2026-12-14), issue #749
*   **Releases:** Red List 2026-2, CoL COL26.10 XR, Mammal Diversity Database v2.5, Reptile Database of October 2026, WCVP of 2026-06-04

A group's **# Described** and its **Awaiting 1st Assessment** list come from one
list of species: the group's *described list*. By default that is the Catalogue
of Life (CoL). A group whose Red List Authority follows another list, and whose
list we may reuse, takes that list instead: the list IUCN's Table 1a cites for
the group, so our counts can be checked against it.

## The lists

| Group | Described list | Why |
|---|---|---|
| Mammals | Mammal Diversity Database (MDD), pinned version | Table 1a's source; most mammal Specialist Groups follow it. CoL takes mammals whole from ITIS, which no mammal group uses. CC BY 4.0. |
| Reptiles | The Reptile Database, pinned by its release's month | Table 1a's source, and its species count is Table 1a's figure (12,687). CoL takes reptiles from it too, but a June copy plus 44 ITIS names, and then the Red List reaches it only through its CoL link. Its site states no licence; ChecklistBank's copy is CC BY. |
| Birds | The Red List itself | BirdLife's checklist is the Red List's bird taxonomy and every species on it is assessed, so the assessed birds are the list. Table 1a cites it. CoL takes birds from ITIS. |
| Molluscs | MolluscaBase, as the Catalogue of Life holds it (its source "WoRMS Mollusca"), matched by name like MDD | Table 1a's source. MolluscaBase publishes no release of its own to pin; ChecklistBank's monthly copy is what CoL takes whole, synonyms and all. CoL's other mollusc species are ITIS names that MolluscaBase rejects or doesn't know (1 of 545 accepted, checked 2026-12-14). |
| Flowering plants, gymnosperms, ferns and allies | Kew's World Checklist of Vascular Plants (WCVP), pinned by its release date | The Red List's taxonomic reference for vascular plants. Not for Table 1a: see below. CoL takes most plants from World Plants. CC BY 3.0. |
| Every other group | CoL | |

Amphibians (Amphibian Species of the World), fishes (Eschmeyer's Catalog of
Fishes) and algae (AlgaeBase) would follow their Table 1a source too, but none
of the three may be downloaded and reused today. Each becomes a row here, and an
input, if that changes. Amphibian Species of the World was tried in December
2026 and left: it has no download, so its 9,171 species and their synonyms
could only be read page by page (hours, each month), for a count 2.7% from
CoL's.

WCVP is followed as the Red List's plant authority, not because it
reproduces Table 1a, which it doesn't. Its accepted species, hybrids left
out (as Kew's own totals leave them), against Table 1a's rounded figures and
CoL's count:

| Group | Table 1a | CoL | WCVP |
|---|---:|---:|---:|
| Flowering plants | 369,000 | 357,704 | 343,729 |
| Gymnosperms | 1,113 | 1,255 | 1,186 |
| Ferns and allies | 11,800 | 14,094 | 13,198 |

The Table 1a test holds each gap as written (`validate-table1a.test.ts`), so
a change shows.

The table is `src/config/described-lists.ts`, which the sync and the app both
read.

## One row per described species, whichever list

`lists/species/` holds every group's universe:

*   a CoL group's rows are CoL species, as before (`list = 'col'`);
*   a group with another list has that list's rows instead (`list = 'mdd'`, or
    `'redlist'`); CoL's own species for the group are left out.

Every row says, in the sync, the two things every reader asks:

*   `described`: whether it counts. Not domestic or human, for every list. For
    CoL, extant, or extinct and assessed EX or EW, as before: CoL's extinct
    species include fossils. For MDD, extinct species count too: MDD holds only
    those extinct after 1500 CE ("an extinct species must have become extinct
    (or be expected to have survived) after the year 1500 CE",
    mammaldiversity.org/about), the Red List's cutoff for Extinct, so each is
    eligible for an EX assessment. 25 have none and await one (the panel's
    *Extinct after 1500 CE*, `match=list_extinct`). # Described is then 6,886,
    one under IUCN's Table 1a figure for mammals (6,887, MDD v2.5's species
    less its 17 domestic forms), the one being *Homo sapiens*: MDD holds it (it
    isn't domestic), and Table 1a counts it, but the Red List doesn't assess
    humans, so # Described leaves it out, as it does for every group;
*   `awaiting`: described, and nothing claims it (`lists/species_claims`,
    docs/specs/species-claims.md: the one table of which assessments count
    which species). Readers filter on it instead of each working it out.

and how to reach it:

*   `row_key`: `col-<col_id>` for a CoL row, `mdd-<id>` for an MDD species,
    `sis-<id>` for a Red List row. An MDD species matched one-to-one to a CoL
    species keeps `col-<col_id>`, so links to it survive.
*   `col_id`: the CoL species it is, where there is one. GBIF records, the
    lineage CoL gives and literature counts are reached through it. An MDD
    species without one shows no GBIF count.

## Matching

Three sources, two links that decide nothing for each other:

1.  **Red List → MDD decides Awaiting.** Direct, by name, never through CoL, so
    an error in the Red List's CoL link can't put an assessed mammal on the
    Awaiting list. An assessment matches the MDD species:
    1.  with its name;
    2.  else, with its name spelled another way (`link/name-rules.ts`, as the
        CoL link uses: *darwini* and *darwinii* are one name);
    3.  else, with one of its Red List synonyms as name;
    4.  else, whose MDD synonyms include its name (an original combination read
        as a name: its capitalised epithet lowercase, *Oxymycterus Roberti*;
        no subgenus, *Microtus (Sumeriomys) qazvinensis*; ligatures spelt out,
        *Chætophractus*), exactly, then spelled another way (*Thylogale
        lanatus* for *lanata*, *Ctenomys d'orbignyi*);
    5.  else, with its epithet, under another genus of the same family, by the
        same first author in the same year (Thomas named both *Oxymycterus
        roberti* and *Proechimys roberti* in 1901).

    Steps 2 to 5 apply only to an assessment the steps before don't match, and
    only when they lead to one MDD species. Several assessments may match one
    MDD species (the Red List splits what MDD lumps); all of them count it.
    An MDD species whose name is a synonym of an assessment matched by name or
    spelling (MDD splits what the Red List lumps) is not counted by it: it
    awaits a first assessment of its own. Which assessment it may once have
    been part of isn't shown: the evidence (the Red List's synonyms, MDD's
    original combinations and synonyms, CoL's links) is patchy, so a split
    label would be right for some species and missing for others (of the
    three giraffes MDD splits from *Giraffa camelopardalis*, one).

    The sync stops if an unassessed MDD species has an assessed species' name or
    its spelling: an assessed species must never be awaiting.

    One match is undone after the CoL link is read: an MDD species matched only
    under another name (steps 3 to 5) whose CoL species the link makes the
    assessment **part of** (a heterotypic synonym, matching.md) and no
    assessment counts whole. The link counts for that assessment only the
    records GBIF files under its own name, so were the species assessed here,
    the rest of its records would count for no one. It stays on the Awaiting
    list with its records, noted as including an assessed species, and the
    assessment matches nothing (*Philander mondolfii*, part of *P. canus*).
    Where the link puts the assessment in another CoL species instead (an old
    combination CoL also holds as a species: *Allactaga tetradactyla*, MDD's
    *Scarturus tetradactylus*), it is the same species and the match stands.

    An assessment none of the steps match counts for no MDD species. Its
    Taxonomy tab says what MDD makes of its name, from MDD's synonyms
    (`list_note`, `list_related`): a subspecies of an MDD species (*Cebus
    leucocephalus*, of *C. albifrons*); split into MDD species that were its
    subspecies (*Tonatia saurophila*, into *T. bakeri* and *T. maresi*); or a
    nomen dubium, a name MDD places in no species (*Marmosops impavidus*,
    *Makalata obscura*, *Myotis oreias*), or a synonym the link counts as part
    of an awaiting species (above). On the 2026-12 sync that's 7.
2.  **MDD → CoL is for GBIF records only.** An MDD species is the CoL mammal:
    1.  with its name, accepted;
    2.  else, with its name spelled another way;
    3.  else, the CoL species of the assessment that counts it (of a lump's,
        the one matched most directly), if that assessment matched it by name or spelling (before MDD's synonyms, which
        may name a population CoL holds apart: MDD's *Tragelaphus imberbis*
        lists *australis*, which CoL holds as *Ammelaphus australis*);
    4.  else, accepted under one of its MDD synonyms, if that leads to one;
    5.  else, with its epithet under another genus of the same family, same
        first author and year.

    Each CoL species goes to at most one MDD species (the first step wins). An
    unassessed MDD species keeps a CoL species an assessment's link counts as
    `split into` it: its row shows its own records. Those records are in the assessment's count too, so the group
    totals add them once (`precomputed/summaries.ts`). It takes no CoL species
    that is an assessment's own (`is`): two species can't both be it, and the
    match is doubtful (*Sorex obscurus*, by the different-genus step, reached
    *Cryptotis obscurus*). A wrong link here gives a wrong GBIF count, never a
    wrong list.
3.  **Red List → CoL** is unchanged (matching.md): GBIF counts for assessed
    species.

**Where several assessments match one MDD species** (MDD lumps them), all of
them match it alike: none is picked as the one that counts it. 305
assessments make 137 lumps on the 2026-12 sync. In 122 one assessment has
MDD's name, in 15 none does, so any pick would rest partly on SIS ids; and
where the Red List has already widened one assessment to take in the others, a
pick could point at the wrong one. No lump spans a family or an order, so the
sum needs no pick either (below).

**Disagreements are for the sync's reader, not the app.** The sync report lists
the assessments no MDD species matches, and the assessments whose CoL link and
whose MDD species' CoL match lead to different CoL species (116 on the 2026-12
sync). 109 of those are lumps: MDD's species matches one CoL species and the
other assessment keeps its own, which is what a lump is, not a doubt. The rest
are where a matching error would show (the lesser kudu was one, fixed by step
3 above), so a person reads them; the app shows no ⚑ for them.

## Matching: the Reptile Database

The same two links by the same steps: MDD's and the Reptile Database's
matching is one ladder (`link/lists/named.ts`), and each list says only how
its release reads (`link/lists/mdd.ts`, `link/lists/reptiledb.ts`). What
the Reptile Database's release changes:

*   **Two workbooks** (`inputs/reptiledb.ts`): the checklist, one row per
    species (name, authors in capitals, year, order, family, the id its
    rows are keyed by), and the synonyms, one row per name and the species
    or subspecies it is now. The synonyms come out less often than the
    checklist (June's with October's), so a species the checklist dropped
    since has no row saying where it went.
*   **Order and family.** The checklist's Sauria, Serpentes and Amphisbaenia
    are Squamata, as the Red List and CoL have it. A species with no order
    takes its family's. *Buhoma* is filed in a superfamily (Elapoidea) and
    no family; the Snake Specialist Group's remit names it.
*   **Authorship.** The checklist gives authors and year without the
    brackets of a species since moved to another genus. Where CoL holds the
    same name by the same authors and year, CoL's form is shown, brackets
    and all (4,906 species); otherwise the checklist's.
*   **Synonyms.** A name filed under a subspecies is its species'. A
    trinomial is never a name to match by: it says an assessment's name is
    a subspecies in the list ("Subspecies of *X*", 4 assessments). Names
    with sp., cf., aff. and the like aren't shown.
*   **No extinct flag and no notes.** Every species counts as described;
    the five *Cylindraspis* tortoises the Red List holds as Extinct are not
    in the list at all.
*   **Its species page goes by name**, not id (`speciesUrl` with `{genus}`
    and `{epithet}`).

On the 2026-12 sync, of 10,405 assessed reptiles: 10,073 the same name, 23
spelt differently, 53 by a Red List synonym, 164 by a synonym in the list,
40 moved to another genus, 52 no species of the list (12 of them synonyms
the CoL link counts as part of an awaiting species: *Crotalus caliginis*,
part of *C. helleri*). 270 assessments make 115 lumps, and 2,489 species
await assessment, 43 of them not in CoL.

Two things the reptiles brought to the shared ladder, which hold for MDD
too:

*   **Another genus, in the family the list files the assessment's genus
    in.** The Red List's Dipsadidae is within the list's Colubridae, so
    *Philodryas patagoniensis*, now *Pseudablabes*, was in "another
    family" by the Red List's name for it.
*   **Two species spelt alike.** *Diploderma yulongense* (assessed) and *D.
    jiulongense* (described 2023) are one name by the spelling rules and
    two species in the list. The check that no species awaits assessment
    under an assessed species' spelling lets that pass where the list holds
    the assessment's name as a species too.
    *D. jiulongense* awaits assessment with no CoL species and no GBIF
    records, though: the Red List → CoL link reads the two as one name
    (their authors share a name, which it calls unclear, not other) and
    counts CoL's *D. jiulongense* whole for *D. yulongense*. The one case
    on the 2026-12 sync; the fix is the link's, not the list's.
*   **An assessment no species of the list matches, on an awaiting
    species' row.** Where its records under its own name lie in an
    awaiting species' CoL species, that row says so ("*Fowlea
    melanozostus* (part of)", `assessed_here`): the two may be one species
    under spellings the name steps don't join (the list's *F.
    melanzosta*; *Hypsiglena ochorhyncha* and *H. ochrorhynchus*).

## Matching: MolluscaBase

MolluscaBase is read from the rows the Catalogue of Life holds for it (source
1130, "WoRMS Mollusca"): CoL takes molluscs whole from it, with every synonym,
and MolluscaBase publishes no versioned release to pin. So the list is "the
MolluscaBase of 2026-10-01, as CoL holds it", and its statuses (accepted,
synonym, ambiguous synonym, provisionally accepted) are CoL's reading of
MolluscaBase's. The loader (`link/lists/molluscabase.ts`) takes the source's
accepted species and, as synonyms to match by, its species-rank synonyms and
ambiguous synonyms. A species' id is its AphiaID, read from the page CoL
links it to (taxa's `source_link`), so the Taxonomy tab links to MolluscaBase.

The ladder is MDD's, with three differences, each an option of `NamedList`
and no rule about molluscs:

- **Its CoL species is given** (`colIds`): each row is a CoL species, so
  nothing is matched to CoL by name.
- **Fossils** (`fossils`): 56,624 of the 146,329 accepted species are flagged
  extinct, nearly all fossil, with no flag for which. An extinct species is
  described only where an assessment matches it (21, the Red List's EX
  molluscs among them), as before.
- **A last step, "its CoL species"**: an assessment no name step matches
  takes the species that is its own CoL species in the Red List → CoL link.
  CoL files some Red List names under a MolluscaBase species from another
  source (a Red List misspelling, *Sinployea lauenis* for *lauensis*; an
  old genus). 31 assessments.

On the 2026-12 sync, of 11,264 assessed molluscs: 9,721 same name, 124 spelt
differently, 118 by a Red List synonym, 699 by a MolluscaBase synonym, 54 in
another genus, 31 by their CoL species, 517 with no species (they were 685
when molluscs were CoL's species filtered to the source: 334 of those linked
to CoL's copy of the Red List itself). 127 species hold 288 assessments
between them (lumps, which the CoL route didn't show). 79,140 species await
a first assessment (79,058 before).

As for mammals, a match only under another name is undone where the CoL link
makes the assessment part of the species (a heterotypic synonym) and no
assessment counts it whole, so the species keeps its GBIF records on the
Awaiting list: 97 assessments, among them *Euconulus callopisticus* and *E.
trochiformis*, part of *E. fulvus* (56,295 records). Without it, 178,690
records of 83 species would count for no one.

One place the ladder and the Red List → CoL link still disagree, visible to
a reader: 17 species await assessment with no CoL species, so no GBIF count,
because an assessment matched to another MolluscaBase species (or to none)
already counts their CoL species whole (*Gabbia walkeri*: the assessment of
*Bithynia walkeri* is matched through a Red List synonym to *Gabbia
wykoffi*). Mammals and reptiles have the same case.

## Matching: WCVP

As MDD, three sources and two links (`link/lists/wcvp.ts`), with what plants
change: a name is not enough. Plants have homonyms, one name published by
different authors for different plants, and WCVP holds every use of a name
with its status and the accepted name it leads to.

The first link follows Kew's own recipe for matching Red List names to WCVP
(rWCVP, "Matching names to WCVP":
https://matildabrown.github.io/rWCVP/articles/redlist-name-matching.html):
authors first, then Accepted before Synonym, and an assessment keeps a
synonym's species only when the synonym is homotypic. Where it differs, it
is to run without a manual step: authors are compared by who they are, not
as identical strings; a name whose candidates the authors don't settle
matches no one, where the recipe lets status pick; and spelling is by the
codes' rules (`link/name-rules.ts`), where the recipe matches fuzzily and
checks by eye.

1.  **Red List → WCVP decides Awaiting** (`link/lists/wcvp-match.ts`). The
    candidates are WCVP's species-rank records with the assessment's name,
    but its Misapplied ones (a record of someone's wrong use: the Red List's
    *Sambucus nigra* cites "Lour.", WCVP's misapplied record that leads to
    *Turpinia montana*). Then:
    1.  those whose authors agree best with the assessment's, if any agree:
        written the same; else the same authors of the name itself, on either
        side of an "ex", initials, order and abbreviation aside ("Standley",
        "Standl."; three letters or more); else the same first author, or the
        same basionym authors;
    2.  of those, the Accepted ones; else the Synonyms.

    Matched when what is left leads to one accepted taxon. **A name with
    several targets that the authors don't tell apart matches no one**:
    status alone picks another author's plant (*Ilex macrophylla* Wall. is
    not Blume's). The one record of a name is taken though its authors
    differ, and listed for review: nearly all are one authorship written two
    ways.

    A name WCVP doesn't hold goes through its spelling variant
    (`link/name-rules.ts`), then its Red List synonyms, each only when it
    leads to one species. No other fuzzy matching.

    What the match says:

    | WCVP's record of the name | Match | Assessments |
    |---|---|---:|
    | Accepted species, or another record of an accepted species' own name (an invalid earlier publication of it: *Rosa arabica* Crép.) | same name | 73,874 |
    | Homotypic synonym of one (a change of name only) | list synonym | 2,697 |
    | Found by spelling (WCVP's own Orthographic record of the accepted name, or ours), or by a Red List synonym. An Orthographic record of a synonym's name is that synonym: the rows below | spelling variant, red list synonym | 412 |
    | Heterotypic synonym of one (WCVP lumps it into a wider species) | no match; "synonym of" that species | 1,532 |
    | Leads to an accepted subspecies or variety | no match; "subspecies of" its species | 414 |
    | Not in WCVP, or only through a heterotypic synonym (49 are undescribed, "sp. nov.") | no match | 394 |
    | Unplaced | no match; "unplaced" | 189 |
    | Homonym the authors don't settle | no match | 11 |

    **A heterotypic synonym doesn't carry the assessment over.** The Red
    List assessed the narrower plant; the wider species WCVP files it in
    hasn't been assessed, and stays on the Awaiting list (*Viburnum
    maculatum*, a Balkan endemic with 12 GBIF records, is in WCVP a synonym
    of *V. lantana*, with 396,375). Kew's own matching of the Red List to
    WCVP (rWCVP) keeps the same line: an assessment applies to another name
    only where the concept is the same.

    The sync stops if an unassessed WCVP species has an assessment's name
    with its authors as written. With other authors it is another record of
    the name; those are listed for review (24).
2.  **WCVP → CoL is for GBIF records only**: the CoL species with its name;
    else its spelling variant; else the CoL species of the assessment matched
    by name; else a CoL species under one of its WCVP synonyms, by CoL's
    authors (a homonym's CoL species is another plant's). Of several such,
    one is its CoL species (a synonym of the species before one of its
    subspecies, then by id) and the rest count beside it, below: the choice
    changes no count (*Ranunculus ficaria*, in CoL five *Ficaria* species). Each CoL
    species goes to one WCVP species (`link/lists/shared.ts`, as MDD's).
    349,087 of the 358,113 have one.
3.  **Red List → CoL** gains WCVP's names for assessed plants: below.

**The other CoL species of a WCVP species.** CoL accepts species WCVP holds
as a synonym of another species, or of a subspecies or variety of one
(*Lamium argentatum*, in WCVP *L. galeobdolon* subsp. *argentatum*; *Quercus
crispula*, a synonym of *Q. mongolica*). Such a CoL species is on no list,
and its records would count for no one. They count for the species WCVP
files it under, each CoL species named with its share in that species'
Taxonomy tab and on its map:

*   **An assessed species**, through the Red List → CoL link: the names go
    to it as checklist names, as BirdLife's do for birds
    (`docs/specs/matching.md`, "A checklist name"; `writeWcvpChecklist`,
    which runs the Red List → WCVP match before the link is built). 821
    assessed plants count 966 CoL species this way, 0.4 million records.
*   **A species awaiting assessment** with a CoL species of its own:
    `list_species`' `also_col_ids`, which `lists/ne` adds to its count and
    names in `match_records`. 2,383 species count 3,139 others, 2.3 million
    records. Not a CoL species an assessment counts whole: its records and
    its names are that assessment's (*Viburnum maculatum*, in WCVP *V.
    lantana*). Nearby species credits their records to the species too
    (`ownersOfSpeciesKeys`).

The CoL name is read as an assessment's name is, by its authors; one the
authors don't settle, or whose one WCVP record has other authors, goes to no
one.

**MDD's do the same** (`link/lists/mdd.ts`, `writeMddChecklist`): a CoL
species whose name MDD holds as a synonym of one species (*Arvicola
scherman*, in MDD *A. amphibius*; *Kobus defassa*, in *K. ellipsiprymnus*)
counts for that species, an assessed one through the link and an awaiting
one by `also_col_ids`. 87 assessed mammals count 176 CoL species this way
(65 gain records, 34,730 in all) and 10 awaiting ones count 12 (1,268
records). By name alone, as every MDD step is: mammals have no homonyms to
tell apart, and MDD's synonym rows cite who used a name, not who published
it. Only a species CoL's curated release accepts: the extended release
holds hundreds of old combinations provisionally (*Phascogale albipes*
Waterhouse, 1842), which are no split of CoL's, and would mark the species
"Split in CoL".

Of the 30 CoL species left uncounted, about half are names MDD doesn't
hold. The rest it does, and the steps above don't reach them: a name MDD
holds only as a subspecies' (*Aepyceros petersi*, 1,034 records), a species
of MDD's that only another name's assessment covers (*Sorex navigator*,
3,166), and a name CoL accepts twice, so that neither is picked (*Myotis
pilosatibialis*, 1,713). Left as they are: each would take a rule of its
own.

WCVP has families and genera but no order, class or group: those are CoL's
for the family, else the genus (*Cochlospermum*, whose family CoL doesn't
use), and the sync stops on a species it can't place.

**An awaiting plant's countries are WCVP's native range**, and nothing else:
`list_species`' `native_countries` (species/ carries it), which the Awaiting
list, its country map, the endemics toggle and search read. GBIF's countries
would add where it is introduced or cultivated, and differ by record mode; a
plant WCVP gives no range (872 of 281,151: no distribution, or only doubtful
or extinct areas) has none. Other groups' awaiting species keep GBIF's
countries.

WCVP's areas are TDWG level-3 units, not countries. One that spans countries
(Borneo, New Guinea, Palestine, Malaya, Belgium with Luxembourg, France with
Monaco and the Channel Is.) gives every country its level-4 units lie in
(`AREA_COUNTRIES`), so a species may list a country it is not in, and never
misses one it is native to: every French plant is listed under Monaco, and
no plant of Israel under Palestine alone. Left out are a country that holds
only an exclave of an area (Spain for Ceuta and Melilla, Taiwan for Kinmen
and Matsu), Clipperton and the South China Sea's islands. Every country the
Red List gives an assessed plant has awaiting plants this way.

Switching between Species Assessed and Awaiting keeps the countries picked
(not an ocean area, which no awaiting species has); every other filter
resets, endemics and realm among them: the Awaiting view has no endemics
toggle, and a realm only for some groups.

**A country has an Awaiting list for the vascular plant groups.** A taxon
opened from the Country view is looked at in its countries, and shows only
its assessed species: an unassessed species has no country. Flowering
Plants, Gymnosperms and Ferns & Allies do (`hasNativeRange`,
config/described-lists.ts), so there the Awaiting card stays, with the
group's species native to any of the countries: Flowering Plants in
Colombia, 7,636 assessed and 15,673 awaiting. The count is made with the
country's other counts, live (`nativeAwaitingByGroup`), a species native to
two of the countries once; the list is the Awaiting list under its country
filter, so the two agree. Not for Plants as a whole (mosses and algae are
CoL's, with no range), a taxon below a group, or an ocean area: there the
view goes back to the assessed species, as it does in a region.

**The native-range overlay** reads the match. `link/lists/wcvp.ts` writes
each accepted taxon's native countries from WCVP's distribution
(`taxonomy/native-countries.parquet`), and `/api/wcvp-native-range` finds an
assessed plant by its assessment (`?sis=`) and any other (awaiting
assessment, or assessed for a region only) by its name (`?name=`, if one
accepted taxon has it; a name WCVP holds only as a synonym gets none, since
a bare name can be another author's plant). A "synonym of" or
"subspecies of" gets the wider species' countries, and the source's link
says so: a wider range never marks a record as outside wrongly.

The review file (`.sync/review/wcvp-matches.tsv`) lists the assessments no
species matches, with why; the matches made against other authors (475); and
the awaiting species that share a name with an assessment.

## What a reader sees

The # Described popovers name each group's list and link to it, and the
column's source toggle is IUCN (Table 1a's figures) | Checklists (these
lists). The Awaiting count's note says which list it is counted by. The Source
checklist card names an MDD species' list as its checklist. An MDD species'
Taxonomy tab shows its MDD record (linked to its MDD page) beside CoL's.

The number can be checked. The header stays the taxon's photo, name and
rank, and # Described is a quiet chip beside the name ("6,886 described ▾";
under it where the name leaves no room), not a card: it is not a view, and a
third card read as one. It is left out where the counts aren't the taxon's own
(a region's assessments, a place). The Awaiting card's ⓘ is only its note
(which list the count is by). Clicked, the chip opens how the number adds up,
under the header, without switching the view (`DescribedSumPanel.tsx`): in a
wide header the sum under the name and the two match tables each under its
card; narrow, the tables stack. The sum (`lib/described-sum.ts`), for any group and any node
under it; the list is named once, in the sum's heading ("How the 6,886 add up,
by MDD v2.5 ↗"), and the rows are short labels, each explained on hover:

       assessed
    −  not a species in <list>      (MDD 5: a subspecies, a split, 3 nomina dubia)
    −  assessments lumped in <list> (MDD 305: every assessment of a lump)
    +  the <list> species they make (MDD 137: once each; a count, not a list)
    +  split in <list>              (CoL "split into" links, counted whole)
    +  awaiting assessment
    =  described

A term that is 0 for the node is left out (CoL's lumps, all three for
birds). `validate-table1a.test.ts` checks each group with its own list against
Table 1a's described figure (`estimatedDescribed`, taxonomy-tree.ts): a list
with versions exactly, but for the gaps written down (mammals 1: Table 1a
counts *Homo sapiens*), and a list read live within 1%. Molluscs are 206 below
Table 1a's 89,932 for a date. Table 1a read MolluscaBase's
site on 10 November 2026 (its sources note); CoL holds MolluscaBase as
ChecklistBank's monthly copy of 2026-10-01 (dataset 1130, import 89), whose
accepted living species are 89,705, and 21 more it flags extinct that the Red
List assesses. MolluscaBase's site figure is live and kept
nowhere, so no copy reproduces Table 1a's: ChecklistBank's nearest, 2026-11-01,
holds 90,074 species not marked extinct, its count of extinct differing from
the site's fossil-only. CoL's 174
living "provisionally accepted" MolluscaBase species are rightly left out: those
sampled are synonyms or temporary names in MolluscaBase (*Pisidium
subtruncatum*, *Paphia undulata*), so MolluscaBase's own count leaves them out.

Every number in the sum is the rows a click lists, but the lumps' species:
each is its assessments, listed by the line above, so it has no list of its
own. Listed alone (and no column sorted), the lumped assessments come lump
by lump, in order of the lump's MDD species, each under a grey heading that
names it and how many rows it has ("MDD: *Acomys cahirinus* · 4
assessments"; `described_lump_names`). A heading takes half a row, and pages
of lumps allow for it and don't split a lump that fits on one
(`lumpPageStarts`), so Fit still fits.
Each assessment's term is precomputed (`described_role`, `described_extra`,
`described_lumps` in `lists/assessed.parquet`), from its claims
(`lists/species_claims`): the list species it matches (MDD; the Red List's
birds, each its own), or in a group counted by CoL the CoL species its link
counts whole. One that claims a species another also claims is 'lumped', its
lumps' species in `described_lumps`, counted once each per node; no CoL
species has two claimers. What the terms leave is a
row of its own, "placed in another group": species the list places in another
group or node (8 fish assessments count CoL species under other invertebrates;
under a family, the list may put a species in another). It is a fact about
the list, not a doubt, so it has no ⚑. The sync stops
(`precomputed/summaries.ts`) if a group with its own list doesn't add up
exactly, or if the other groups' differences don't cancel across all groups:
a species placed elsewhere moves between groups, it isn't lost.

Each row lists its species on a click (`match=described_…`, in the match
filter), so each species in the number can be found and checked on its
Taxonomy tab, the one a species opens on (the first tab, #770), and the open
species' Previous and Next keep whichever tab is open (`tabForStep`: Taxonomy
where the next species hasn't it), so a row is read through one species at a
time. For an MDD group, the other two tables break down each count, under
its tile (`lib/list-match.ts`): under Species Assessed, how they were matched
to MDD; under Awaiting, how they were matched to CoL for their GBIF records
(whose records count elsewhere, which aren't in CoL). Each is a table whose
Total is its count, with the share of each line, and the lines that cut across
it follow as "of which": under Awaiting, extinct after 1500 CE. The
view not shown is dimmed, and a line in it switches to that view as it lists
its species. In a wide header the tables sit in the name's and the two tiles'
columns; narrow, one under another. These keys (`match=list_…`) and the sum's
are one selection; the Catalogue of Life match card's applies as well.

The Taxonomy tab says the same in labels, not sentences (one vocabulary with
the panel and the filter chips, each label's meaning on hover), in one column.
First the labels, and only those that change what counts or need a look,
each naming its source: ⚑ doubts first; CoL's "Lumped in CoL" (only its own
name's records count) and "Counted for another assessment"; where MDD holds
more than one assessed species as one, a label naming the others on each
("One MDD species with the Red List's *Sorex minutissimus*"), its hover naming
MDD's species, counted once;
"Extinct after 1500 CE". How a name was matched (spelt differently, a synonym,
another genus, renamed or split in CoL) the sections' names show, so it has no
label: it is a filter in the cards.

Then a section per source: Red List, the group's own list where it has one
(MDD), Catalogue of Life. Closed, each is one line: the source (its date on
hover: the species' assessment, MDD's and CoL's release), the name it holds
the species under, linked to the source's page, and what opening it shows
("15 synonyms · notes", "2 species · 4 synonyms · 1,021 GBIF records"). Open,
everything from that source: the name's authorship and its synonyms listed
under it, as a table of synonym and authority (so the authorities line up),
oldest first (a long list cut with "+N more"; a synonym only means something
under the species a source accepts, and the sources may accept different
ones, so each CoL species counted has its own); the Red List's taxonomic
notes and MDD's (`notes`, from MDD's taxonomyNotes: often the reason for a
lump); the synonym an assessment was matched by first among MDD's; CoL's GBIF records counted, a table of name, authority and records, by the
CoL species they're filed under, each linked to GBIF, with the total; every
section's tables keep the same columns, so they line up down the tab; and the related CoL names that aren't
counted. All start closed, and close again on stepping to another species.
Where an assessed mammal is no MDD species, MDD's line says what MDD makes of
the name instead: "Split into *X*, *Y*", "Subspecies of *X*" (each linked to its MDD page,
from `list_related_ids`, so the claim can be checked there), "Doubtful name"
(MDD's nomen dubium, explained on hover; it sits in MDD's synonym list under
no species, so MDD has no page for it).

CoL's synonyms are its synonyms and ambiguous synonyms; MDD's are its synonyms
and the species' own original combination where it differs, in MDD's
normalized spelling (`link/list_synonyms`). Both come from
`taxonomy/source_species.parquet`: a row per species with its name, family,
synonyms and, for a list species more than one assessment matches, those
assessments; and a row for every other CoL usage under a shown species naming
its species. It is sorted by id, so the lookup
(`/api/redlist/synonyms?syn_col=&syn_list=`) is one small read. Where
the sources put the species in different families, a label says so ("In
Cyprinidae in CoL", against the Red List's, or MDD's for a species awaiting
assessment): what lies behind the panel's "placed in another group".

A species named only as text (split into *X*, subspecies of *X*) links to it:
the name is looked up as the header search does (`SpeciesNameLink`, on hover
or click) and opens that species at its Taxonomy tab; a name the dashboard
doesn't have stays text.

MDD's taxonomy is never a ⚑: lumps, extinct species and names that
aren't an MDD species are MDD's view, not a doubt about a count. The species
list shows no tag for them, nor any ⚑, so a row is only its name: the filters
find them (the sum's lines, and the list match card) and the Taxonomy tab says
what MDD does with each.

The 305 assessments MDD lumps (`described_role` 'lumped': the sum's
"− assessments lumped in MDD") are alike: none is named the one counted.
That MDD lumps an assessment doesn't mean the assessment is
wrong: its assessor may well have weighed MDD's view (*Peromyscus eremicus*,
assessed in 2026, cites the work MDD splits *P. avius* off by).

## The tree follows the list

*Issue #792. The "before" figures are from sync 2026-12-19T07-54-12Z.*

**The problem.** The tree's rows count two things by two classifications.
# Described and # Awaiting are species/'s rows, filed by the list's class,
order and family. # Assessed is assessed.parquet's rows, filed by the Red
List's. Where the two file a species differently, a row compares two sets
of species. 7,548 assessed species (4.8% of those that count a list
species) are in another family in their list: 11% of reptiles, 10.5% of
fishes, 1% of vascular plants. So 135 family rows show assessed species and
no described ones (Afrothismiaceae, #532), 95 show more assessed than
described (Characidae: 1,074 assessed, 219 described), and 301 have a %
assessed 5 points or more from what the list's own species give
(Cyprinidae 46% for 83%, Colubridae 33% for 82%).

**The rule.** An assessed species is filed where the list files the
described species it counts.

*   `lists/assessed`'s `class_name`, `order_name` and `family` are those of
    the species/ row the assessment claims (`lists/species_claims`). The
    Red List's own are kept beside them as `redlist_class`, `redlist_order`
    and `redlist_family`.
*   An assessment that claims several described species (a CoL split it
    counts whole: 400 do) takes the one with its own name, else the first
    by row key. 12 of them claim species in more than one family, 24 none
    of their own name: for those the choice is fixed, not meaningful. A
    lump's assessments all claim one species, so they are filed together.
*   Rank by rank: where the list gives the species no value at a rank,
    the Red List's stays. CoL gives 5,258 claimed species no order (most
    of them molluscs: Stylommatophora) and 1,480 no family (507 of
    Unionidae's 579). Taking the list's blank would move them from a named
    row into "Unclassified"; keeping the Red List's leaves them as they are
    today, counted in a row whose described species the list holds under
    no name. That is a gap in the list's ranks, not in the filing, and is
    left (see "What this leaves").
*   An assessment that claims no described species (`described_role`
    'none', 5,686: the list holds it as a subspecies, a doubtful name, or
    not at all), or only one in another group, keeps the Red List's class,
    order and family. Nothing else can be said of where the list would
    file it. Such a row may still show assessed species and no described
    ones; that is then true of the list.
*   `taxon_group` stays the Red List's. The group is what the assessment
    was published under, and the "placed in another group" term of the sum
    covers the few (10) the list files in another.
*   Genus stays the name's (`GENUS_SQL` reads `scientific_name` on both
    sides): an assessed species is listed under its Red List name, so under
    a family its genus row is that name's genus. A species the list holds
    in another genus therefore sits in a genus row of its Red List name.
*   A class or order named another way than the tree does, by the list or
    by the Red List where its own stays, is
    written by the tree's one name (`rank_aliases`: CoL's Teleostei as
    Actinopterygii, Cetacea as Artiodactyla), as the tree's rows already
    fold them. So a node's id, and a link by that name
    (`?taxa=actinopterygii`), hold the same species as its row.
*   Regional assessments (`lists/regional-assessed`) keep the Red List's
    class, order and family throughout. A third of a region's species have
    no global assessment to take the list's filing from (Europe: 8,584 of
    22,256), so following it would file one region's species two ways; and
    a region shows no described counts for the filing to agree with. The
    cost: a node can hold other species under a region than under Global,
    and switching scope keeps the node. Scombriformes, an order of CoL's,
    lists 0 species in Europe, whose 49 are under the Red List's
    Perciformes; in Europe 533 species differ from their global row by
    order and 386 by family.

**Genus.** The same rule one rank down. Every list file carries a lower-case
`genus`: on species/ and the awaiting list the first word of the name (not
the list's parent genus, which 1,773 rows had otherwise and 3,100 lacked);
on an assessed species the first word of the name of the list species it
counts, else of its own. So *Sorbus greenii*, which WCVP has as an *Aria*,
is under Aria, listed by its Red List name; its Taxonomy tab gives the
list's. *Sorbus aria* itself stays under Sorbus: WCVP has it as a
heterotypic synonym of *Aria edulis*, which the matching does not follow
(Matching: WCVP), so it counts no list species. Everything that asks for a
genus reads the column (`GENUS_SQL`; in the browser `genusOfRow`, the
species lists carrying `genus` only where it is not the name's). Regional
assessments, Specialist Group remits and the remit check keep the name's
genus.

**What reads the new columns.** Everything that files or filters assessed
species by class, order or family, with no change of its own, since they
read the same column names: the tree (prebuilt and live), a node's filter
(`filterToSql`), the Country and Realm views, the search's rank and name
indexes, a Specialist Group's breakdown by taxon (which may now name a
list family its remit doesn't). `COL_CLASS_ALIASES` and `COL_ORDER_ALIASES` (taxonomy-sql.ts)
still fold the list's own variants on species/; they are not removed here.
The nearby-species kinds (`lib/checklist/kinds.ts`) name families, so they
list the list's spelling beside the Red List's where the two differ.

**What keeps the Red List's.** Specialist Group remits: they are written
against the Red List's classification and read `sources/assessments`, so
no species changes group, and the sync's check that the app's remit filter
agrees (`checks/specialist-groups.ts`) reads an assessed species by its
`redlist_*` columns. A group's species list is its `specialist_group`
column, not the remit re-applied. The Taxonomy tab's "The Red List puts it
in…" label reads `redlist_family`, which the species lists carry only
where it differs.

**What a reader loses.** A family the Red List uses and the list doesn't
(Afrothismiaceae, Dipsadidae) is no longer a row or a search result,
unless an assessment that claims no list species is still filed there.
Its species are under the list's family, and each one's Taxonomy tab names
the Red List's. Per-family counts of assessed species no longer match the
Red List website's for those families. The same holds for a genus: 787 of
the Red List's lose all their assessed species, and 600 of those are in no
list, so they are no longer a row, a search result or a working
`~genus:` link (Monteverdia keeps one species; its other 83 are under
Maytenus). Each species is still found by its name.

**No toggle.** One tree: a second classification would double the prebuilt
tree files and give every family link two meanings.

**Checks.** After the change: every group's total # Assessed is unchanged;
no assessed species changes Specialist Group; the family rows with more
assessed than described fall, and those left hold assessments that claim
no list species, a lump's several assessments (Cebidae: 30 assessments, 19
MDD species), the few filed in another group, or species the list gives
no family.

**After.** Of 180,090 assessed species, 6,438 changed family, 5,826 order
and 142 class (copepods to Copepoda, 25 corals to Octocorallia). Family rows with assessed species and no described ones:
135 → 53 (3,579 species → 188). Rows with more assessed than described: 95
→ 53. Rows whose % assessed is 20 points or more from the list's own: 123
→ 47. Characidae: 200 assessed of 219 described; Cyprinidae 2,756 of
3,307; Colubridae 1,821 of 2,214. By genus, 5,929 species moved: rows with
assessed species and none described 1,493 → 866, rows with more assessed
than described 632 → 378; Sorbus 251 assessed of 104 described → 44 of 104,
Aria 134 of 152, Hedlundia 51 of 60. No species changed group, Specialist
Group, described role or record count.

## Adding a list

How much a new list costs depends on whether CoL already holds it.

**A list that is a CoL source, where CoL takes the group whole from it**
(MolluscaBase) is a `NamedList` too, with nothing to fetch: its loader reads
the source's rows from the taxa table (`link/lists/molluscabase.ts`, 60
lines), so the list comes with the CoL release and can't drift from it.
MolluscaBase has no versions, only ChecklistBank's dated
monthly copies, so its version is the date (2026-10-01), shown in its title;
the sync stops when a CoL release holds another copy (`precomputed/col-sources.ts`).
(A `col-source` kind, the group's CoL species filtered to the source with no
matching of its own, is what molluscs used before; no group uses it now.) This route
doesn't fit a list CoL takes only part of: of CoL's 357,704 flowering plant
species, 105,843 are from WCVP (sources 2232 and 2304) and 246,173 from World
Plants (1141), which is why WCVP has a builder of its own, as
below.

**A list from outside CoL, matched by name** (MDD and the Reptile Database
now) needs an input that fetches and pins its release (`inputs/mdd.ts`,
`inputs/reptiledb.ts`), a kind in `described-lists.ts`, and a `NamedList`
(`link/lists/named.ts`): a loader that reads the release into two tables,
its species and the synonyms to match by, and two SELECTs, the synonyms to
show and what the list makes of a name it doesn't hold as a species. The
ladder, the CoL match, the checks and the review file are shared. It fits a
group with few homonyms, where a name alone says which species is meant (a
name two of the list's species hold matches neither).

**A list that needs more than names** (WCVP: authors and status settle its
homonyms) needs a builder of its own:

1.  An input that fetches and pins its release (`inputs/wcvp.ts`), and a kind
    in `described-lists.ts`.
2.  A builder in `link/lists/` (`wcvp.ts`), called by `link/list-species.ts`.
    It reads the temp tables list-species makes (`rl`, the assessments;
    `col_acc`, CoL's accepted species by name) and returns the SELECTs of its
    rows for the three outputs: `list_species`, `list_matches`,
    `list_synonyms`, whose columns list-species documents. A column only some
    lists have (MDD's `notes`, `list_note`) stays NULL in the
    others.
3.  Its matching: Red List → list, and list → CoL for GBIF records. How a
    list's names match the Red List's is its own (MDD: synonyms and original
    combinations, a genus move by author and year; WCVP: authors and
    status). The step loop from a list's species to CoL's, and the rule for
    a CoL species an assessment already counts, are shared
    (`link/lists/shared.ts`).

After the link stage nothing else names a list: dbt's models, the sum and
its checks, search, the filter keys (`list_…`), the species keys
(`<list>-<id>`), the Taxonomy tab's list section and the synonyms lookup
(`syn_list`) read the general columns, and take the list's names, version,
release date and species page (`speciesUrl`) from its entry in
`described-lists.ts`. A list matched to the Red List is one with a
`speciesUrl` (`isMatchedList`). A list lives in three places: its entry,
its input and its builder. The app's words for a match (`lib/list-match.ts`)
name no list ("a synonym in the list"): the panel and tab they appear in
name it.

## What this leaves

*   GBIF records of CoL species a group's list doesn't hold count for no one,
    unless the Red List → CoL link counts them for an assessed species. For
    birds it mostly does: BirdLife's checklist names the subspecies it files
    under each species, and a CoL species that is one of them counts whole for
    that assessment (`docs/specs/matching.md`, "A checklist name"; the hooded
    crow for *Corvus corone*, *Zosterops capensis* for the Cape white-eye).
    The checklist's workbook is saved by hand, once per version
    (`scripts/sync/inputs/birdlife.ts`): BirdLife's site refuses automated
    downloads. What is left on the 2026-12 sync:

    | Group    | CoL species | GBIF records | Why |
    | -------- | ----------: | -----------: | --- |
    | Birds    |          24 |       21,111 | BirdLife's checklist doesn't name them, or names them in a genus CoL has no synonym for (262 species and 22,275,792 records before the checklist was read) |
    | Mammals  |          29 |       12,793 | What is left after the species MDD files under one of its own (below): names MDD doesn't hold, and about a dozen it does that the name steps don't reach |
    | Molluscs |         319 |        9,418 | Not MolluscaBase's (ITIS names it rejects or doesn't hold) |
    | Reptiles |          15 |        2,508 | CoL's ITIS names, and species of June's Reptile Database that October's no longer holds (21,865 records before a synonym the CoL link counts as part of a species left it awaiting: "Matching") |
    | Flowering plants | 11,777 | 3,566,373 | Not WCVP's accepted species: see below |
    | Ferns and allies | 964 | 155,192 | |
    | Gymnosperms |          50 |       18,733 | |

    For plants that is 0.6% of their 597 million records, after the 2.7
    million that count for the species WCVP files them under ("The other
    CoL species of a WCVP species"). What is left has no one species to
    count for: hybrids, which WCVP accepts and the list leaves out, 1.3
    million (*Platanus × hispanica*); names WCVP doesn't hold, 1.3 million;
    and names that lead to no single species: a synonym of several species,
    unplaced, or by authors that don't settle it.
*   A family row can still hold assessed species and no described ones:
    the assessments no list species is (Afrothismiaceae no longer; see "The
    tree follows the list").
*   The CoL revisions card counts CoL splits of an assessed species whose parts
    await assessment: for birds there are none now, and for mammals only MDD
    species with a CoL species.
