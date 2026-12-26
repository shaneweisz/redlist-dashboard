# The data sync

How the dashboard's data is built, why it is built that way, and how to run it. The code is the reference: every builder's file opens with what its table holds (what a row is, what it is built from, its columns, its decisions). This page gives the design and points to them. What happens after a sync, on every deploy, is in [build.md](build.md).

| To | Read |
|---|---|
| run this month's sync | [Running it each month](#running-it-each-month) |
| find why a species has the count it has | [Tracing a species](#tracing-a-species) |
| know what each step does | [The stages](#the-stages) |
| know how species are matched and records counted | [specs/matching.md](specs/matching.md) |

```mermaid
flowchart LR
  col[Catalogue of Life] --> taxa
  rl[Red List] --> assessments
  gbif[GBIF snapshot] --> occurrences
  seeds["seeds/<br/>decisions"] --> link
  taxa --> link
  assessments --> link
  link["<b>link</b><br/>assessment_link<br/>which CoL species each<br/>assessed species is"] --> count
  occurrences --> count
  count["<b>count</b><br/>usage_owner<br/>whose records each<br/>GBIF usage's are"] --> app["<b>publish</b><br/>what the app reads: lists/,<br/>taxonomy/, search/, summaries/"]
  style link fill:#fde68a
  style count fill:#fde68a
```

Only the two highlighted stages make judgements. If a number looks wrong, the cause is in `link/`, in `dbt/models/count/`, or in a seed.

Every table and what it reads:

![Every table in the sync](https://f005.backblazeb2.com/file/dashboard-pr-screenshots/pr-681-specialist-group-seeds/04-sync-overview-full.png)

Generated: `python3 -I docs/diagrams/sync_overview.py <out.dot>`, then `neato -n2 -Tpng -Gdpi=110`.

## What a sync is

A sync is one immutable set of data files, named by the time it was uploaded (`syncs/2026-12-24T09-35-23Z/` in the `dashboard-data` R2 bucket). Production reads whichever sync `app/latest-sync.txt` names on `main`. Building and uploading a sync changes nothing anyone sees. Merging the one-line `latest-sync.txt` change is what goes live, and reverting it goes back.

It is built monthly on a local machine, not in CI, because it reads a 255 GiB GBIF mirror. `npm run sync` takes about five minutes once the inputs are on disk. A new CoL release adds about 15 minutes, once, to index it for the matcher.

The design has one idea: **every number comes from the same few tables, by one rule.** "How many GBIF records does this species have?" is answered once, in `usage_owner`, and every view reads that answer. *Why*: when each view worked it out for itself, the answers disagreed, and each disagreement was a bug.

## The stages

`app/scripts/sync/sync.ts` is the whole sync, read top to bottom: one section per stage, and in each a call per table, given the tables it reads. Below, a "CoL record" is a name in the Catalogue of Life; "records" alone are GBIF's occurrences.

| Stage | Folder | What it does |
|---|---|---|
| inputs | `inputs/` | fetches and caches each [input](#inputs), and reduces a new GBIF snapshot, once, to counts per CoL record. Also writes `rank_aliases`, the classes and orders IUCN and CoL name differently, from the app's code |
| 1 sources | `sources/` | makes each input one clean table: `taxa`, `assessments`, `regional_assessments`, `occurrences`, `occurrence_countries`, `common_names`, `literature_mentions` |
| 2 link | `link/` | decides which CoL records each assessed species is: `matches` (the matcher's answers), then `assessment_link`. Also lists the species of each group whose described list isn't CoL's (`list_species`, `list_matches`) |
| 3 count | `dbt/models/count/` | decides which species each CoL record's occurrences count for (`usage_owner`), then totals them (`record_counts`). Credits literature by the same ownership (`paper_credits`, `paper_counts`, `paper_works`) |
| 4 lists | `dbt/models/lists/` | builds what the app reads: `assessed`, the assessment history, `species/`, `ne`, the app's `taxa`, the Specialist Groups' remits (the names each covers) and species. `precomputed/regional-assessed.ts` then builds the regional lists from `assessed` |
| 5 precomputed | `dbt/models/precomputed/`, `precomputed/` | runs the app's own queries ahead of time: the CoL tables and search indexes in SQL, then the summaries and the CoL split-off flags with the app's own code, so a precomputed number is the one its live view computes |
| 6 checks | `checks/` | runs the [checks](#checks) and the comparison with production |

Stages meet at a single table: `assessment_link` out of link, `usage_owner` out of count. Their columns are each stage's contract with the rest, so the inside of a stage can be rewritten without touching the others.

A paper that gives a bare name is credited to the species CoL accepts under that name. *Why*: another author's synonym of the same name, filed elsewhere, would otherwise make it ambiguous. A name that is still ambiguous between species counts for neither.

### Seeds

Every hand-made decision the sync applies is a row in a seed file, with its reason.

| File | Decides |
|---|---|
| `seeds/domesticated-and-humans.tsv` | which CoL species are domestic forms or humans, so aren't Not Evaluated |
| `seeds/tree-homonyms.tsv`, `seeds/tree-col-equivalents.tsv` | which CoL taxon a name in the taxonomy tree means, where CoL has several or spells it otherwise |
| `dbt/seeds/specialist_groups.csv` | the SSC Specialist Groups |
| `dbt/seeds/specialist_group_rules.csv` | their remits: one row per name a group takes in or leaves out |

- A section's "No / Other SSC Group" lists only what it adds. The names it leaves out are the other groups' names, derived.
- The app reads the same Specialist Group rows from `src/config/specialist-groups.seeds.json`, which `npm run seeds:json` writes. A test fails while that file is behind.
- **A remit PR carries its own sync**, since a remit changes the counts only with a resync. `sync.json` records the rules the sync applied, and the deploy build refuses a sync made from other rules than the repo's.

### The dbt models

Count, lists and the precomputed SQL are dbt models (`dbt/`: dbt-oss with DuckDB, installed by uv on first use). A model's `ref()`s are what it reads; its `.yml` holds its tests. `npm run sync:lineage` serves dbt's docs for the build: every model's SQL, columns, tests and lineage graph. To run dbt by hand, from `app/scripts/sync/dbt`:

```bash
export SYNC_BUILD_DIR=$(git rev-parse --show-toplevel)/.sync SYNC_DATE=$(date +%F) SYNC_DUCKDB_TMP=~/.cache/redlist-dashboard/duckdb-tmp
uv run dbt build --profiles-dir . --select record_counts+    # a model and everything downstream of it
uv run dbt show --profiles-dir . --inline "select * from {{ ref('assessed') }} where id = 15951"
```

### The build folder

A run builds into `.sync/` at the repo root, in three folders, by what you do with them:

```
.sync/
  working/     what the stages pass to each other, never published: sources/ link/ count/ lists/,
               and dbt/ (its sync.duckdb, compiled SQL and logs)
  publish/     exactly what sync:publish uploads and what the app reads: lists/ taxonomy/ search/ summaries/,
               sync.json, sync.log
  review/      what you read before publishing: changes/ (report.md, the comparison with production),
               links.parquet (every link, readable, with its doubts), and a *-matches.tsv per described
               list (list-matches.tsv is MDD's: assessments it doesn't match, and doubtful matches)
```

A full run empties all three first, so nothing an older version wrote survives. Downloaded inputs stay in `~/.cache/redlist-dashboard/`, shared by every checkout.

## Inputs

Unless the table says otherwise, each is cached under `~/.cache/redlist-dashboard/` and fetched again only when its version moves.

| Input | What it gives | Version | Code |
|---|---|---|---|
| **Catalogue of Life XR** (eXtended Release) | every CoL record, with its lineage, those not curated included | the one GBIF indexes now, not CoL's newest | `inputs/col-xr.ts` |
| **CoL curated release** | which species are curated, and which records it holds | the one the XR was built from | `inputs/col-checklist.ts` |
| **IUCN Red List Postgres** | every global and regional assessment, taxonomy, synonyms, credits | the release's (`redlist_2026_2`), or the one `DB_NAME` names in the shell | `sources/assessments.ts` |
| **GBIF monthly snapshot** | every occurrence record, keyed by CoL id | the newest date mirrored under `~/Data/gbif/` | `inputs/gbif-snapshot.ts` |
| iNaturalist taxonomy | one English common name per species, order and family (preferred to CoL's in the tree's labels and checklist headings) | the calendar month | `inputs/inat-names.ts` |
| Mammal Diversity Database (MDD) | the described mammals | pinned, by its Zenodo record | `inputs/mdd.ts` |
| The Reptile Database | the described reptiles and their synonyms | pinned, by its two workbooks' file names; three releases a year | `inputs/reptiledb.ts` |
| WCVP (Kew) | the described vascular plants, their match to the Red List, and their native countries for the occurrence map | pinned, by release date; Kew serves only its current release, so the download stops if its date is another | `inputs/wcvp.ts` |
| BirdLife's checklist | the subspecies and synonyms BirdLife files under each bird, so a CoL species that is one of them counts for its assessment | pinned, and **saved by hand** (below) | `inputs/birdlife.ts` |
| GBIF's name matcher | matching-ws, run locally in Docker | pinned (v1.0.12), indexed once per XR | `inputs/matcher.ts` |
| OpenAlex works | papers whose title or abstract names a CoL binomial | the newest release already read in full | `inputs/openalex-snapshot.ts` |
| Biodiversity Heritage Library (BHL) | the binomials BHL's name-finding confirmed on each scanned page | its current monthly export (2.5 GB, under `~/Data/bhl/`) | `inputs/bhl.ts` |

- **The pinned lists** (MDD, the Reptile Database, WCVP, BirdLife) have their versions in `src/config/described-lists.ts`. To take a new release, change the pin, then sync from link. If its # Described moves, update `TABLE_1A_GAP` in `validate-table1a.test.ts`, with the reason, or the checks stop the sync. Why each group has its list is in [specs/described-lists.md](specs/described-lists.md).
- **BirdLife's site refuses automated downloads.** Save its workbook yourself as `~/.cache/redlist-dashboard/birdlife/<file>`, with the file name `described-lists.ts` gives, or point `BIRDLIFE_CHECKLIST` at it.
- **Reading an OpenAlex release takes days, so a sync never starts it.** It says when a newer one is waiting; `npm run sync:openalex` reads it. On a new machine, run that once before the first sync: it builds the CoL taxa it needs.
- **OpenAlex is kept as text, not mirrored.** The works snapshot is ~700 GiB, refreshed quarterly. Each file is downloaded, reduced to the works that name a CoL binomial or sit in a biology or environment field (~15 GiB in all, `~/.cache/redlist-dashboard/openalex/<release>/works/`), and deleted. A changed name rule re-reads that text, not the snapshot, so it only finds names in works that were kept. A work outside those fields was kept only for a binomial of the CoL release of the time: names new to CoL, and names given only in capitals or abbreviated, reach such works at the next quarterly read.
- **The Red List's own records in OpenAlex aren't counted.** OpenAlex holds each assessment as a work (source "IUCN Red List of Threatened Species", S4363604055), and since December 2026 lists them as articles, not reference entries. An assessment is not a paper about its species, so the mentions leave that source out by name (`RED_LIST_SOURCE`), as the Literature tab's searches do. The rule is applied when the mentions are built, in every sync's sources stage, from the reduced works, which keep each work's source: nothing is re-read. The 2026-10-14 release has no such article, so its counts are the same with the rule.
- **The Red List database is a colleague's.** It is opened read-only, and the build asks Postgres to confirm that before reading anything.
- **A snapshot is only exact if it is complete.** GBIF's mirrors silently lacked one file in twenty from 2025-07 to 2026-10 ([gbif/occurrence#609](https://github.com/gbif/occurrence/issues/609)). So the build refuses a snapshot with gaps in its file numbering, or whose row count doesn't match the GBIF download it came from.

Since October 2026 GBIF indexes records against the CoL XR, so **a GBIF taxon key is a CoL id**. That is what makes one taxonomy possible: matching an assessed species to CoL also decides its GBIF records.

### Versions

![The versions a sync holds together](https://f005.backblazeb2.com/file/dashboard-pr-screenshots/pr-629-retire-matching-passes/03-versions.png)

Generated from a build and GBIF's live index: `python3 -I docs/diagrams/versions.py .sync <out.dot>`, then `dot -Tpng -Gdpi=110`. The orange arrows are the ones a person has to keep right.

A link is between one Red List release and one CoL release, both recorded in `sync.json` and named in the footer. **The CoL release must be the XR the GBIF snapshot is filed under.** Every occurrence carries that XR's ids, so it is the only release the records can be counted in without guessing. The sync takes the XR GBIF indexes now, which is nearly always the same, and stops if it isn't (more than 0.1% of the snapshot's records with an id the XR lacks). Everything CoL-related uses that release, the Catalogue of Life match card included, so a page describes one taxonomy.

It trails CoL's newest by up to a few months, as GBIF re-indexes a few times a year. Following CoL's newest instead was tried and dropped (PR #626): it meant guessing where GBIF would next file each record, and the guess failed silently.

GBIF's *live* API moves before the snapshot does. So the app's live panels also ask with the id GBIF's matcher gives our name in its newer release (`src/lib/gbif-live-keys.ts`, see [app.md](app.md#live-data-in-the-detail-panel-and-maps)).

## The counting rule

> A species counts the GBIF records filed under its CoL species (its own name, its synonyms, its subspecies, their BOLD BINs), **minus those under a name a separately assessed species owns**.

`usage_owner` is that rule as a table: for each CoL record, the one species its occurrences count for. Every GBIF number on the dashboard is `occurrences` joined to it, with a different filter: georeferenced or all records, since the assessment date, by country, by group. A CoL record has at most one owner, and the sync stops if any has two.

"Minus" matters where the Red List and CoL draw species differently. The full rule, with its reasons, is in the spec: [who owns each record](specs/matching.md#who-owns-each-record), [where a part-of count starts](specs/matching.md#where-a-part-of-count-starts) and [which species a GBIF link opens](specs/matching.md#the-gbif-key).

**Two record modes.** Every count is published twice, and the Georeferenced / All records toggle (`src/lib/gbif-records.ts`) picks one for the whole page. *All records* (the default) is every record, the number gbif.org shows. *Georeferenced* is those with coordinates and no geospatial issue. Both count every record type, museum specimens and fossils included. A species with no records in a mode reads 0. Its since-assessment count is NULL only when there is no window: an undated assessment, or one dated on or after the sync.

### Worked examples

From sync `2026-12-24T09-35-23Z`, georeferenced records.

| Species | What CoL does | Counted | Total |
|---|---|---|---:|
| *Quercus robur* | accepts it, same name | the whole CoL species | 1,723,888 |
| *Zosterops japonicus* | accepts it, and files *Z. simplex* inside it | the whole CoL species less what *Z. simplex* owns, plus CoL's *Z. montanus*, which BirdLife files under it | 299,914 |
| *Zosterops simplex* | files it under *Z. japonicus* | the records under its own name, plus CoL's *Z. salvadorii*, which BirdLife files under it | 572,863 |
| *Hylatomus pileatus* | files it under *Dryocopus pileatus*, the same bird | the whole of *Dryocopus pileatus* | 5,233,342 |
| *Fringilla polatzeki* | files it under the subspecies *F. teydea polatzeki* | that subspecies and the names under it; *F. teydea* keeps its other 7,079 | 736 |

## Matching: which CoL records represent an assessed species

**The rules are in [specs/matching.md](specs/matching.md)**: which CoL records each assessed species is, with what relation and what doubts. This section says where the code is, and how to review and change it. It is the hardest part of the sync, and the likeliest place for a wrong number: a species matched to the wrong CoL species shows someone else's records.

| File in `link/` | Does |
|---|---|
| `matches.ts` | asks GBIF's matcher, running locally on the sync's XR, with the Red List lineage as hints and [no authority](specs/matching.md#not-done-and-why) |
| `select.ts` | the spec's selection, using `name-rules.ts`, the one library of name tests |
| `select-inputs.ts` | reads the build into it; `npm run sync:select` prints every species' selection |
| `assessment-link.ts` | writes `assessment_link`, one row per CoL taxon a species claims |
| `list-species.ts`, `lists/` | the species of the groups with [a list of their own](specs/described-lists.md), matched to the Red List directly, and to CoL for GBIF records |

![How an assessed species is linked](https://f005.backblazeb2.com/file/dashboard-pr-screenshots/pr-639-gbif-match/46-link-flow.png)

(The diagram predates the spec; `docs/diagrams/link_flow.py` is to be redrawn from it.)

### Changing a rule

The rules settle every species, with no overrides and no queue. A doubt is something a reader sees (⚑, with its sentence), not a work item, though many species with the same doubt may point to a rule worth changing.

When a count looks wrong, [trace the species](#tracing-a-species) or find it in `.sync/review/links.parquet`. Then see [when a rule changes](specs/matching.md#changing-a-rule): the spec, the code and a fixture change together. `matching` in `sync.json` has the number of links by basis, step and doubt.

### Reviewing links

`.sync/review/links.parquet` has every link row, with the names, versions and evidence beside it. The columns to read first (what the words mean is in [the spec](specs/matching.md#output)):

| Column | Answers | Values |
|---|---|---|
| `relation` | what the CoL record is to the species | `is`, `part of`, `split into`, `refused`, `duplicate`, `none` |
| `match_reason`, primary row | how the Red List name found its record, or why nothing was taken | `exact, unique`; `exact, homonym, author decides`; `exact, duplicate in CoL`; `spelling variant`, alone or with those endings; `no candidate`; `informal or qualified name` |
| `match_reason`, covered row | why the row is there | `CoL duplicate`, alone or `, respelled`, `, Red List synonym`, `, checklist name`; `Red List synonym, split`, `, filed elsewhere` or `, assessed separately`; `checklist name, split`; `name under another species`; `refused`; `candidate`; `other group` |
| `col_treatment` | what CoL makes of the record | primary row: `accepted`; `synonym, other name`; `synonym, other spelling`; `lumped, unassessed`; `lumped, assessed`. Covered row: `split`, or the record's CoL status |
| `counts` | what the row counts | `the whole CoL species`; `only records under its own name`; `nothing` |
| `match_description` | the row in one sentence, with names, authors and ids | "GBIF's matcher answered *Fringilla polatzeki* Hartert, 1905 [PDVGY], synonym of *Fringilla teydea* … Counts only the records under *Fringilla polatzeki*, not the rest of *Fringilla teydea*." |

### What the app shows of a match

`lists/assessed.parquet` carries it, one row per species:

| Column | Holds |
|---|---|
| `match_case` | how CoL holds the species: [the spec's cases](specs/matching.md#cases) |
| `match_doubts` | its [doubts](specs/matching.md#doubts) |
| `match_other_names` | how many other CoL names' records count for it too |
| `match_records` | for any match that isn't one plain name, the CoL records involved (JSON): each `counted`, `also` counted, or named but `not` counted, with its share of the all-records count |
| `col_name`, `col_authorship`, `col_record_id` | for a plain match, the one CoL record it counts through: the name where CoL spells it otherwise, the authorship, and the id where the species has no GBIF records and so no `gbif_species_key` |
| `counted_elsewhere` | records under those CoL species that [count for another assessed species](specs/matching.md#what-the-dashboard-shows-of-a-count) (for a Not Evaluated species, in `lists/species`) |
| `redlist_authority`, `redlist_synonyms` | the Red List name's authority, and the synonyms the link was made from, with their authors (JSON) |
| `taxonomic_notes` | the assessment's taxonomic notes, as plain text |
| `match_note` | the link in sentences, for reviewing; the app doesn't read it |

The shares in `match_records` add up to the count. A record's share is what is filed under it, or under a record below it that no closer listed record claims. What no listed record claims is shown by the CoL species it falls under.

How the app shows it is in [app.md](app.md#how-a-species-match-is-shown).

## The Not Evaluated list

The rows of `lists/species/` marked `awaiting`. Every reader filters on that column. Which species are on it, and what claims one, is [the spec's rule](specs/matching.md#the-not-evaluated-list).

- **A CoL species is described** (the `described` column) if it is accepted, curated, not extinct unless assessed as extinct, and not domesticated or human (`seeds/domesticated-and-humans.tsv`). For molluscs it must also come from MolluscaBase.
- **A group with its own list** has that list's species instead, whether or not CoL holds them ([specs/described-lists.md](specs/described-lists.md)). Birds have none on the Not Evaluated list, as the Red List is their list.
- **`row_key` names each row**: `col-<col_id>`, or the list's own id (such as `mdd-<id>`) for a species CoL doesn't hold, which has no GBIF records.
- **Some records count for no one.** A list leaves out CoL species it doesn't hold, such as BirdLife's and MDD's lumps, or molluscs MolluscaBase lacks. The checks stage prints their species and records per group (`matching.list_uncounted` in `sync.json`).
- **`lists/ne.parquet`** adds the counts, for those with records. It is keyed by `col_id`, which is also the GBIF key.
- **Two notes** come with a row, `may_be_assessed` (flagged) and `assessed_here` (a plain note); [the spec](specs/matching.md#the-not-evaluated-list) defines them.
- **`systems`** is the realm CoL's `environment` gives the species (Terrestrial, Freshwater, Marine; brackish is left out). A realm's % assessed counts its unassessed species by it, but only for the groups in `REALM_PERCENT_GROUPS` (`src/lib/realms.ts`), where CoL records a realm for nearly every species. The precomputed stage warns if one of them drops below 95%.

## What the app reads

`.sync/publish/` is exactly what is uploaded to `syncs/<timestamp>/`, and what `app/data/sync/` holds after a fetch. [`src/lib/data/sync-layout.ts`](../app/src/lib/data/sync-layout.ts) is the one list of its files; what reads each is in [app.md](app.md).

| Folder | What |
|---|---|
| `lists/` | `assessed.parquet`: one row per assessed species<br>`assessments.parquet`: their assessment history<br>`regional-assessed.parquet`: the columns of `assessed` plus `region`, one row per species and region, from regional assessments (read under `?scope=`)<br>`regional-assessments.parquet`: the history per region, for the Red List tab's scope switch<br>`species/`: every species of each group's list, by group; `described` marks those that count as described, `awaiting` those of them no assessment claims<br>`ne.parquet`: the Not Evaluated species with records<br>`literature-works.parquet`: the OpenAlex works behind each literature count (not BHL's, which can't be searched by a list of ids) |
| `taxonomy/` | the app's `taxa` and `assessment_link`, each source's species and synonyms (`source_species`), the CoL split-off candidates and flags, native countries, the tree's common names |
| `search/` | the name, rank and synonym indexes |
| `summaries/` | totals per group, per country and per realm |
| (top) | `sync.json`: every input version and check result<br>`sync.log`: everything the run printed |

Four files go into the repo instead, because app code imports them at build time: `col-release.json`, `col-taxon-ids.json`, `col-taxon-aliases.json` and `col-sources.json` in `app/src/config/`. (The last is the CoL source checklists behind the described species, which the Source checklist card names and filters by.) The precomputed stage rewrites them in the working tree, before the checks. `git status` after a sync shows whether they moved; they usually do when CoL does, and then belong in the data PR.

## Checks

`sync.json` carries the run's `status`: `running` from the start of every run, `failed` where a fixture, Specialist Group check or data test failed, `passed` at the end. Any other stop leaves it `running`. A `--from` run starts at `running` too, so one that stops part-way never leaves an earlier run's pass beside its half-rewritten files.

- **Invariants stop the build.** The Red List session is read-only. The snapshot is complete, and at most 0.1% of its records have an id the XR lacks. The occurrence table's total equals the snapshot's records that have a taxon key. Each CoL record counts for at most one species. Every domesticated-species name is an accepted CoL species. Specialist Group membership covers its sections.
- **Matching fixtures stop the build.** Each case in `checks/fixtures/matching.ts` is a species that once showed the wrong number, or an example of the spec, with what must stay true of it: its link, GBIF key, records, place on the Not Evaluated list, exact doubts, and the CoL records it counts with their relations (`selected`).
  - **Every label and doubt has a case.** The build stops if it gives any species a `match_reason` or doubt that no case names, so a new rule arrives with a real species to read it by.
  - Expectations are by name, since CoL renumbers about 2% of ids each release, with the authorities that tell homonyms apart, compared as authors.
  - `confirmed` says which releases a case last passed on, so a failure shows whether the code regressed or the data moved. When a case's `why` no longer holds, end it with an update: when, against which release, and what the data shows now.
- **Data tests stop publishing** (`DATA_TESTS` in `sync.ts`): assessed totals per group against IUCN's Table 1a, the tree's summaries against its config, and so on. When the Red List publishes, `validate-table1a.test.ts` fails until updated: that is its job.
- **The comparison is for review; it stops nothing.** `checks/compare.ts` compares the new sync with production's, field by field. It gives each difference a reason from `compare/reasons.ts`, or marks it unexplained. A reason must be bounded by what the change predicts, or it can hide a bug. Read the unexplained list by size, **falls first**: a number dropping is where a matching regression shows.
- **Only a run that passed is published.** `npm run sync:publish` and `npm run upload-data-to-r2` both refuse anything but `passed` (`publishRefusal` in `upload-data-to-r2.ts`). They read `sync.json` only, and can't tell whether the files beside it have changed since. So publish from a build (`sync:publish`), not from an edited `app/data/sync`.

## Running it each month

GBIF publishes a snapshot on the 1st of each month ([registry](https://registry.opendata.aws/gbif/)).

```bash
# 0. The comparison's baseline is the sync origin/main names, so bring that up to date
git fetch

# 1. Mirror the new snapshot (~255 GiB, public, no account; hours)
uvx --from awscli aws s3 sync s3://gbif-open-data-eu-central-1/occurrence/<date>/ ~/Data/gbif/<date>/ --no-sign-request

# 2. Build and check (about five minutes once inputs are cached)
cd app && npm run sync

# 3. Read .sync/review/changes/report.md

# 4. Publish: copies .sync/publish/ into app/data/sync, uploads it to a new syncs/<timestamp>/, bumps latest-sync.txt
npm run sync:publish

# 5. Open the data PR: on a branch, run the git add line it prints, from the repo root. Merging the PR is what goes live.
```

**The printed `git add` line covers only `latest-sync.txt` and `src/config/`.** Check `git status` for anything else changed by hand this month, and add it to the same PR: a changed fixture, or, for a Red List release, `scripts/__tests__/validate-table1a.test.ts` and `src/lib/redlist/narrative-release.ts`. Nothing catches the last if it is forgotten: the assessment text search stays on the old release.

Some months need more: [when CoL moves](#when-col-moves), [when IUCN publishes a release](#when-iucn-publishes-a-release), and [when both do](#when-the-red-list-and-col-both-move). Afterwards, [prune old syncs](#pruning-old-syncs).

### What the sync needs on the machine

`npm run sync` first checks for the tools, the snapshot, a read OpenAlex release, the Red List database and the R2 credentials, and lists everything missing before it empties the build. `npm run sync:preflight` runs the same check alone, for a new machine. It only warns about memory (under 64 GB) and disk (under 100 GB free), and **it doesn't check for BirdLife's workbook**: the first run of a new version without it stops in the inputs step, after the old build is emptied.

- **The GBIF snapshot mirror**, under `~/Data/gbif/<date>/` (~255 GiB; `GBIF_SNAPSHOT_ROOT` moves it).
- **Room** for `~/Data/bhl/` (2.5 GB) and `~/.cache/redlist-dashboard/` (the CoL releases, the matcher's index, the reduced snapshot and OpenAlex works, DuckDB's spill files).
- **One OpenAlex release already read** (`npm run sync:openalex`, days, once per release).
- **BirdLife's workbook**, saved by hand ([Inputs](#inputs)).
- **Memory.** The steps set DuckDB limits of up to 64 GB, and 96 GB for the one-off reduction of a new snapshot, on 8 to 20 threads. They are written in `sql.ts`, `inputs/gbif-snapshot.ts`, `inputs/openalex-snapshot.ts` and `dbt/profiles.yml`, not configurable.
- **Docker, running.** The matcher is built with Maven and served in a container, on `MATCHER_PORT` (default 8190).
- **[uv](https://docs.astral.sh/uv/)**, which installs the pinned dbt on first use, and `curl`, `unzip`, `rsync` and `git` on the PATH.
- **The Red List Postgres**, reachable with the `DB_*` variables in `app/.env.local`, all but `DB_NAME` (below).
- **The R2 credentials** (`R2_*`), to compare with production and to publish.

`app/.env.example` describes the variables, except `BIRDLIFE_CHECKLIST` (above) and `OPENALEX_RELEASE` (below).

**Set `DB_NAME`, `GBIF_SNAPSHOT_ROOT`, `MATCHER_PORT` and `PIPELINE_BUILD_DIR` in the shell**, not in `.env.local`: the sync reads them before it loads that file. Leave `DB_NAME` out of `.env.local` altogether: preflight, the narratives and the range maps would take it from there, and could read another database than the sync.

### Pinning the inputs

A later run in the same month can differ, because some inputs are whatever is current. Each version used is recorded in `sync.json`. To keep one:

| Variable | Pins |
|---|---|
| `GBIF_SNAPSHOT=<YYYY-MM-DD>` | a mirrored snapshot, instead of the newest |
| `COL_XR_DATASET=<ChecklistBank key>` | the XR, instead of the one GBIF indexes that day |
| `INAT_NAMES=<YYYY-MM>` | a cached month's iNaturalist names |
| `BHL_EXPORT=<folder>` | a cached BHL export, such as `2026-12-01T13-29-53`, under `~/.cache/redlist-dashboard/bhl/` |
| `OPENALEX_RELEASE=<release>` | an OpenAlex release already read |
| `DB_NAME=<database>` | the Red List database |

`BHL_EXPORT` and `INAT_NAMES` alone are for a sync that shouldn't move the literature or common names.

`npm run sync:pins [-- <sync.json>]` prints the variables that pin them all to an earlier sync's (by default the one in `app/data/sync`). Use it to rebuild that sync with one change and compare only that: `env $(npm run -s sync:pins) npm run sync`. The matcher's Docker images are pinned by digest in `inputs/matcher.ts`.

### When CoL moves

A new XR renumbers about 2% of ids and moves names between species, so expect a few thousand link and count differences that month.

**If the build stops because the snapshot and the XR disagree**, GBIF has moved to a new XR since the snapshot was made. For that month, set `COL_XR_DATASET` to the snapshot's XR (the one `src/config/col-release.json` names). The next snapshot catches up.

**If the build stops because CoL holds another MolluscaBase version**, update that list's `version`, and the words that name it, in `src/config/described-lists.ts`, then run `npm run sync -- --from link`.

**Once the sync has moved to the new XR**, also regenerate the group root keys the world map's GBIF layer asks GBIF with, since they are CoL ids. From `app/`:

```bash
npx tsx scripts/config/derive-gbif-taxon-keys.ts            # reports what would change
npx tsx scripts/config/derive-gbif-taxon-keys.ts --write    # rewrites src/config/gbif-taxon-keys.json
```

It asks GBIF's live API, so GBIF must be indexing that XR. Commit the file with the data PR.

### When IUCN publishes a release

The release is named once, `REDLIST_RELEASE` in `app/src/config/redlist-release.ts`. The sync's default database (`redlist_<release>`, unless `DB_NAME` is set in the shell) follows it. Paths below are from `app/`.

1. Restore the new database as `redlist_<release>`, bump `REDLIST_RELEASE`, and check that `app/.env.local` sets no `DB_NAME`. Paste the new Table 1a link into `REDLIST_TABLE_1A_URL` beside it, from the Red List's Summary Statistics page: the link has a hash in it, so it can't follow the release on its own.
2. Retype `TABLE_1A`, `TOTAL_EXPECTED` and `TABLE_1A_RELEASE` in `scripts/__tests__/validate-table1a.test.ts` from the new Table 1a. It fails until they match, in CI as soon as the release is bumped and in the sync's checks against the data.
3. Update the described-species estimates on the taxonomy tree's nodes (`src/config/taxonomy-groups.ts`, `src/config/taxonomy-tree.ts`) from the same table. If that test's # Described check then fails for a group with its own list, update `TABLE_1A_GAP` there, with the reason.
4. Save the BirdLife checklist the new release follows ([Inputs](#inputs)) and update its entry in `src/config/described-lists.ts`. The link stage stops if any bird's id or name differs.
5. Run the sync and read the comparison: this month it is mostly the Red List.
6. Bump `NARRATIVE_RELEASE` (`src/lib/redlist/narrative-release.ts`), then rebuild and upload the narratives (`npm run build-narratives`, `npm run upload-narratives-to-r2`), in the same PR. The build writes to `data/narratives/<release>/`, the folder the dev server reads. Files left directly in `data/narratives/` are ignored.
7. Upload the assessments (`npm run upload-assessments-to-r2`, about 378,000 small files) before the PR merges. The Red List tab and the literature timeline read each assessment from `assessments/<release>/` in the data bucket, a folder that follows `REDLIST_RELEASE`: until the upload, the new release has no assessment text, so the build refuses to deploy it (`scripts/build/check-assessments-uploaded.ts`). A run that stopped can be run again; it skips what is already there. It refuses any database but `redlist_<release>`.
8. Upload the range maps of the release's new assessments ([below](#range-maps-for-a-release)).

### When the Red List and CoL both move

Build one change at a time, so each comparison explains one source. Run the first build before bumping `REDLIST_RELEASE`, as its Table 1a test must still be the old release's. From `app/`:

```bash
# Snapshot and XR, on the old Red List, against production
PIPELINE_BUILD_DIR=$(git rev-parse --show-toplevel)/.sync2 npm run sync

# Then steps 1 to 4 above, and the new Red List too, against that build
DB_NAME=<new> npm run sync -- --baseline ../.sync2/publish
```

The first build is only a baseline: read `.sync2/review/changes/report.md`, and don't publish it. If it stops (on a new MolluscaBase version, say), rerun it with the same `PIPELINE_BUILD_DIR`, `--from link` included. After the second build, read `.sync/review/changes/report.md`, run `npm run sync:publish`, regenerate the [group root keys](#when-col-moves), then do steps 6 (narratives, in the same PR), 7 (assessments) and 8 (range maps) above.

`PIPELINE_BUILD_DIR` must be an absolute path: dbt runs from its own folder, and would read a relative one from there.

### Range maps for a release

Maps live in the `dashboard-maps` bucket under `iucn-range-maps/<assessment id>.json`. The uploader skips ids already there, so a release only needs the maps of assessments new since the last upload (for 2026-2, 11,543 of 153,584). The usual local restore has no geometry, and the dump's `assessment_ranges` is about 150 GB restored. So restore only the rows those assessments need, into a PostGIS container. From `app/`:

```bash
# 1. Which assessments need a map: reads the restore without geometry and lists R2 (under a minute)
npx tsx scripts/maps/upload-range-maps.ts --list-missing > /tmp/missing.txt

# 2. PostGIS 16 to match the dump (Homebrew's postgis builds only for Postgres 18+, and the
#    official image has no arm64 build, so it runs under emulation)
docker run -d --platform linux/amd64 --name redlist-geo -p 5434:5432 \
  -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_USER=$USER -v redlist-geo-data:/var/lib/postgresql/data \
  postgis/postgis:16-3.5
DUMP=~/Data/RedList/<release dump>.backup
GEO="psql -h localhost -p 5434 -d redlist_geo"
psql -h localhost -p 5434 -d postgres -c "create database redlist_geo" && $GEO -c "create extension postgis"
for t in assessment_ranges assessment_points; do
  pg_restore -s -t $t -f - $DUMP | sed -n '/CREATE TABLE/,/);/p' | sed -E 's/ DEFAULT nextval\([^)]*\)//'
done | $GEO
pg_dump -d <local restore> -t assessments -t taxons -t assessment_scopes --no-owner --no-privileges \
  | sed -E "s/ DEFAULT nextval\('[^']*'::regclass\)//" | $GEO   # errors about lookup tables and sequences are expected

# 3. Stream the geometry out of the dump, keeping the listed assessments' rows (assessment_id is the
#    second column). Python, reading only each line's start: the rows are whole polygons as hex, and
#    awk, splitting every one into fields, was hours slower. About 15 minutes for 2026-2.
cat > /tmp/keep.py <<'PY'
import sys
ids = {l.strip().encode() for l in open(sys.argv[1])}
copying = False
for line in sys.stdin.buffer:
    if copying and line == b"\\.\n": copying = False
    elif copying:
        if line[:64].split(b"\t", 2)[1] not in ids: continue
    elif line.startswith(b"COPY "): copying = True
    sys.stdout.buffer.write(line)
PY
for t in assessment_points assessment_ranges; do
  pg_restore -a -t $t -f - $DUMP | python3 -I /tmp/keep.py /tmp/missing.txt | $GEO -v ON_ERROR_STOP=1
done
$GEO -c "create index on assessment_ranges(assessment_id); create index on assessment_points(assessment_id); analyze"
```

Then upload against it, a few first with `--ids`, then the rest (about 100 maps a minute). A variable on the command line wins over `.env.local`.

```bash
DB_PORT=5434 DB_NAME=redlist_geo npx tsx scripts/maps/upload-range-maps.ts --ids <id> <id>
DB_PORT=5434 DB_NAME=redlist_geo npx tsx scripts/maps/upload-range-maps.ts
npx tsx scripts/maps/upload-range-maps.ts --list-missing    # should now print none
docker rm -f redlist-geo && docker volume rm redlist-geo-data
```

Maps of superseded assessments stay in the bucket: the app asks for the current assessment's id, so they are never read.

### Rolling back

To put the last good site back at once, promote its deployment in Vercel ([build.md](build.md#where-it-runs)). Then revert the whole data PR, not only its `latest-sync.txt` line, as whatever else it changed belongs to that sync: `src/config/`, the narrative release, the Table 1a test, Specialist Group remits. (With only the line of a remit PR reverted, the deploy fails and the bad sync stays live.) Every sync that was ever live stays in R2.

### Pruning old syncs

Every upload, trial ones included, is a new `syncs/<timestamp>/` of about 0.7 GB, so run this after a monthly sync. `npm run prune-syncs` prints which can go and deletes nothing. `npm run prune-syncs -- --delete` deletes them, and can't be undone. It keeps:

- every sync `main`'s `latest-sync.txt` has ever named: the history of what the site showed, and whatever a rollback needs;
- any sync a remote branch names that `main` never did: a data PR's upload (delete a stale branch to release its sync);
- everything newer than 30 days. The bucket's lock rule (`syncs` prefix, 30 days) refuses to delete or overwrite these whatever the script decides.

### Running parts

| Command | Does |
|---|---|
| `npm run sync -- --from <stage>` | reuses the build's earlier tables. Stages: `link`, `count`, `lists`, `precomputed`, `checks`; the middle three do the same, as their dbt models always run together. Refuses if the releases, or the lists and remits it would reuse, differ from the build's |
| `npm run sync -- --skip-compare` | skips the comparison |
| `npm run sync -- --baseline <data dir>` | compares with another build (its `publish/` folder, or a fetched `app/data/sync`) |
| `PIPELINE_BUILD_DIR=<absolute path> npm run sync` | builds elsewhere |
| `npm run sync:publish -- --no-upload` | copies the build into `app/data/sync/` without uploading, to try it in the app first |
| `npm run sync:compare` | compares `app/data/sync` with production, not the build; for the build, add `-- --candidate ../.sync/publish`. Also takes `--baseline` and `--out`, and exits 1 on unexplained differences unless `--report-only` |

### Tracing a species

`npm run sync:trace -- "<Red List name or SIS id>"` prints why a species is linked as it is, from the build, in the order the sync decides it:

1. **The name**: GBIF's matcher's answer, and the points it gave it and every other candidate (name, authorship, classification, rank, status).
2. **The selection**: the step, the doubts, and each link row: the CoL taxon and species it names, its relation, `match_reason`, `col_treatment` and `counts`, and its description.
3. **The count**: every CoL record whose GBIF records count for it, and the totals the app shows.

Everything it prints is in the build's tables, so it can be checked with DuckDB directly:

- `matches.parquet` holds the matcher's answers and points (`matcher_score`, and the candidates in `alternatives`, each with its `score`: both JSON text), the accepted species each synonym leads to, each candidate's lineage (kingdom to family), and the matching-ws release and XR that answered (`matcher_version`, `matcher_xr`).
- `assessment_link.parquet` holds the link rows.

**Without a build** (only a fetched sync), or for a species awaiting assessment, which `sync:trace` doesn't cover, start with its Taxonomy tab, or query `app/data/sync/`. Check first which of Georeferenced and All records the page shows.

| Species | File | Columns |
|---|---|---|
| assessed | `lists/assessed.parquet` | `match_case`, `match_doubts`, `match_records`, `counted_elsewhere` |
| | `taxonomy/assessment_link.parquet` | `match_description` |
| awaiting | `lists/species/` | `col_id`, `assessed_here`, `counted_elsewhere` |
| | `lists/ne.parquet` | `match_records` |

## Decisions and known limits

Choices made on purpose (those about matching are in [the spec](specs/matching.md#not-done-and-why)):

- **IUCN's group for assessed species, CoL's for the rest**, so Table 1a stays exact.
- **Outdated is as of the sync date**, so a page's numbers don't drift between syncs.
- **Every decision the sync applies to a species is a seed**, with its reason, not a constant in code. What defines a group rather than decides a species is config: the described-species overrides (`app/src/config/col-described-overrides.ts`), the Table 1a group definitions (`app/scripts/lib/taxa.ts`).

Known limits (figures from sync `2026-12-24T09-35-23Z`; the rules' own are [the spec's known risks](specs/matching.md#known-risks)):

- 245 assessed species count nothing. For 168, CoL has no record to match, most of them informal or unpublished names (sp. nov., aff., cf.). The other 77 are names CoL holds only under another assessed species, which counts the records. Another 2,014 count through a match with a doubt, shown with ⚑.
- Ownership walks three levels below where a part-of count starts, the deepest there is in this release. A deeper case would stay with the broader species.
- BOLD BINs filed under a genus or family stay unresolved, as GBIF leaves them.
- Not Evaluated country lists come from the snapshot, so differ a little from gbif.org's live counts.
- `assessed.parquet` keeps lists as `;`-joined strings, because the app's filter SQL expects them.
