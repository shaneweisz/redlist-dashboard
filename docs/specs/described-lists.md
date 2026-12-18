# Described lists: which species a group counts as described

*   **Status:** Implemented (2026-12-14), issue #749
*   **Releases:** Red List 2026-2, CoL COL26.10 XR, Mammal Diversity Database v2.5

A group's **# Described** and its **Awaiting 1st Assessment** list come from one
list of species: the group's *described list*. By default that is the Catalogue
of Life (CoL). A group whose Red List Authority follows another list, and whose
list we may reuse, takes that list instead: the list IUCN's Table 1a cites for
the group, so our counts can be checked against it.

## The lists

| Group | Described list | Why |
|---|---|---|
| Mammals | Mammal Diversity Database (MDD), pinned version | Table 1a's source; most mammal Specialist Groups follow it. CoL takes mammals whole from ITIS, which no mammal group uses. CC BY 4.0. |
| Birds | The Red List itself | BirdLife's checklist is the Red List's bird taxonomy and every species on it is assessed, so the assessed birds are the list. Table 1a cites it. CoL takes birds from ITIS. |
| Molluscs | CoL, only the species it takes from MolluscaBase (WoRMS Mollusca) | Table 1a's source. CoL's other mollusc species are ITIS names that MolluscaBase rejects or doesn't know (1 of 545 accepted, checked 2026-12-14). |
| Every other group | CoL | |

Amphibians (Amphibian Species of the World), fishes (Eschmeyer's Catalog of
Fishes) and algae (AlgaeBase) would follow their Table 1a source too, but none
of the three may be downloaded and reused today. Each becomes a row here, and an
input, if that changes.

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

    An assessment none of the steps match counts for no MDD species. Its
    Taxonomy tab says what MDD makes of its name, from MDD's synonyms
    (`list_note`, `list_related`): a subspecies of an MDD species (*Cebus
    leucocephalus*, of *C. albifrons*); split into MDD species that were its
    subspecies (*Tonatia saurophila*, into *T. bakeri* and *T. maresi*); or a
    nomen dubium, a name MDD places in no species (*Marmosops impavidus*,
    *Makalata obscura*, *Myotis oreias*). On the 2026-12 sync that's all 5.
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
counts *Homo sapiens*), and a list read live within 1%. Molluscs are 224 below
Table 1a's 89,932 for a date. Table 1a read MolluscaBase's
site on 10 November 2026 (its sources note); CoL holds MolluscaBase as
ChecklistBank's monthly copy of 2026-10-01 (dataset 1130, import 89), whose
accepted living species are 89,705. MolluscaBase's site figure is live and kept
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

## Adding a list

How much a new list costs depends on whether CoL already holds it.

**A list that is a CoL source, where CoL takes the group whole from it**
(MolluscaBase now) needs no code: a `col-source` entry in `src/config/described-lists.ts`
naming the source, the `version` CoL's release holds of it, and the words the
app calls it by (`label`, `abbr`, `title`), and the group's CoL species are
filtered to it. MolluscaBase has no versions, only ChecklistBank's dated
monthly copies, so its version is the date (2026-10-01), shown in its title;
the sync stops when a CoL release holds another copy (`precomputed/col-sources.ts`). This route
doesn't fit a list CoL takes only part of: of CoL's 357,704 flowering plant
species, 105,843 are from WCVP (sources 2232 and 2304) and 246,173 from World
Plants (1141), so following WCVP for plants means a builder of its own, as
below.

**A list from outside CoL** (MDD now; Amphibian Species of the World, if it
may be downloaded and reused) needs a builder of its own, as MDD's:

1.  An input that fetches and pins its release (`inputs/mdd.ts`), and a kind
    in `described-lists.ts`.
2.  A builder in `link/lists/` (`mdd.ts`), called by `link/list-species.ts`.
    It reads the temp tables list-species makes (`rl`, the assessments;
    `col_acc`, CoL's accepted species by name) and returns the SELECTs of its
    rows for the three outputs: `list_species`, `list_matches`,
    `list_synonyms`, whose columns list-species documents. A column only some
    lists have (MDD's `notes`, `list_note`) stays NULL in the
    others.
3.  Its matching: Red List → list, and list → CoL for GBIF records. MDD's
    steps are in `mdd.ts`. When a second list arrives, the steps both share
    (same name, spelling variant, synonyms, different genus) become one
    function both call, and what is left in each builder is what that list
    alone does.

After the link stage nothing else names a list: dbt's models, the sum and
its checks, search, the filter keys (`list_…`), the species keys
(`<list>-<id>`), the Taxonomy tab's list section and the synonyms lookup
(`syn_list`) read the general columns, and take the list's names, version,
release date and species page (`speciesUrl`) from its entry in
`described-lists.ts`. A list matched to the Red List is one with a
`speciesUrl` (`isMatchedList`). MDD lives in four places: its entry,
`inputs/mdd.ts`, `link/lists/mdd.ts` and the app's words for its matches
(`lib/list-match.ts`, which a second matched list would make take the list's
name).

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
    | Mammals  |         172 |       48,805 | MDD folds them into another species |
    | Molluscs |         318 |        9,415 | Not MolluscaBase's (ITIS names it rejects or doesn't hold) |

    The sync prints these and records them in sync.json (`matching.list_uncounted`).
    A CoL species counted this way is on no list, so search finds it by its
    accepted name too (`search/synonym-index`). Where CoL files under it a
    name another assessed species has (*Cisticola bailunduensis* under *C.
    emini*), that species keeps the records under its own name, as for any
    lumped species.
*   The CoL revisions card counts CoL splits of an assessed species whose parts
    await assessment: for birds there are none now, and for mammals only MDD
    species with a CoL species.
