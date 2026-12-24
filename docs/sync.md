# The data sync

How the dashboard's data is built, why it works the way it does, and how to run it. The code is the reference: every builder's file opens with what its table holds (what a row is, what it is built from, its columns, its decisions). This explains the design and points to it. What happens after a sync, on every deploy, is in [build.md](build.md).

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

Every table and what it reads, which shows how many moving parts there are behind those five boxes:

![Every table in the sync](https://f005.backblazeb2.com/file/dashboard-pr-screenshots/pr-681-specialist-group-seeds/04-sync-overview-full.png)

Generated: `python3 -I docs/diagrams/sync_overview.py <out.dot>`, then `neato -n2 -Tpng -Gdpi=110`.

## What a sync is

A sync is one immutable set of data files, named by the time it was uploaded (`syncs/2026-11-04T16-18-27Z/` in the `dashboard-data` R2 bucket). Production reads whichever sync `app/latest-sync.txt` names on `main`. Building and uploading a sync changes nothing anyone sees; merging the one-line `latest-sync.txt` change is what goes live, and reverting it goes back.

It is built monthly, on a local machine, from the inputs below and nothing else (it reads a 255 GiB GBIF mirror, which is why it doesn't run in CI). `npm run sync` takes about five minutes once the inputs are on disk; a new CoL release adds about 15 minutes, once, to index it for the matcher.

The design has one idea: **every number comes from four tables, by one rule.** The old sync answered "how many GBIF records does this species have?" separately for each place the number appeared, with two matching chains that disagreed, and each disagreement was a bug. Now the question has one answer, computed once.

## The stages

`app/scripts/sync/sync.ts` is the whole sync, read top to bottom: one section per stage, and in each a call per table, given the tables it reads.

| Stage | Folder | What it does |
|---|---|---|
| inputs | `inputs/` | fetch and cache each input: CoL, iNaturalist names, the GBIF snapshot (reduced once to per-usage counts), the matcher, BHL's names |
| 1 sources | `sources/` | each input as one clean table: `taxa`, `assessments`, `occurrences`, `occurrence_countries`, `common_names`, `literature_mentions`, the IUCN/CoL class and order aliases |
| 2 link | `link/` | which CoL species each assessed species is: `matches`, then `assessment_link`; and the species of each group whose described list isn't CoL's (`list_species`, `described_lists`) |
| 3 count | `dbt/models/count/` | whose records each GBIF usage's are: `usage_owner`, then each species' totals in `record_counts`, and its literature works in `paper_counts` (credited through the same ownership; a bare name in a paper goes to the species CoL accepts under it, so another author's synonym of that name filed elsewhere doesn't make it ambiguous) |
| 4 lists | `dbt/models/lists/` | what the app reads, joins only: `assessed`, assessment history, `species/`, `ne`, the app's `taxa`, `specialist_group_remits`, `specialist_group_species`. The regional lists (`regional-assessed`, `regional-assessments`) are built from `assessed` straight after, by `precomputed/regional-assessed.ts` |
| 5 precomputed | `dbt/models/precomputed/`, `precomputed/` | the app's own queries run ahead of time: the CoL tables and search indexes (SQL), then the summaries and the CoL split-off flags with the app's own code, so a precomputed number is the one its live view computes |
| 6 checks | `checks/` | fixtures and data tests (either stops the sync), the comparison with production. `sync.json` says `running` from a run's first moment and `passed` only after these; `sync:publish` uploads nothing else |

Stages meet at a single table: `assessment_link` out of link, `usage_owner` out of count. Their columns are each stage's contract with the rest, so the inside of a stage can be rewritten without touching the others.

- **`seeds/`** holds every decision the sync applies, one file per kind and one row per decision with its reason: `domesticated-and-humans.tsv` (domestic forms and humans), and the taxonomy tree's CoL homonyms and equivalents.
- **`dbt/seeds/`** holds the SSC Specialist Groups (`specialist_groups.csv`) and their remits (`specialist_group_rules.csv`: one row per name a group takes in or leaves out, with its reason), as dbt seeds. A section's "No / Other SSC Group" lists only what it adds: the other groups' names are its exclusions, derived. The app reads the same rows, from `src/config/specialist-groups.seeds.json`, which `npm run seeds:json` writes (a test fails while it is behind). A remit changes the counts only with a resync, so a remit PR carries its sync: sync.json records the rules the sync applied, and the build refuses a sync of other rules than the repo's.
- **Count, lists and the precomputed SQL are dbt models** (`dbt/`, dbt-oss with DuckDB, installed by uv on first use). A model's `ref()`s are what it reads; its `.yml` holds its tests. `npm run sync:lineage` serves dbt's docs for the build: every model's SQL, columns, tests and lineage graph. By hand, from `app/scripts/sync/dbt`:

```bash
export SYNC_BUILD_DIR=$(git rev-parse --show-toplevel)/.sync SYNC_DATE=$(date +%F) SYNC_DUCKDB_TMP=~/.cache/redlist-dashboard/duckdb-tmp
uv run dbt build --profiles-dir . --select record_counts+    # a model and everything downstream of it
uv run dbt show --profiles-dir . --inline "select * from {{ ref('assessed') }} where id = 15951"
```

A run builds into `.sync/` at the repo root, in three folders, by what you do with them:

```
.sync/
  working/     what the stages pass to each other, never published: sources/ link/ count/ lists/,
               and dbt/ (its sync.duckdb, compiled SQL and logs)
  publish/     exactly what sync:publish uploads and what the app reads: lists/ taxonomy/ search/ summaries/,
               sync.json, sync.log
  review/      what you read before publishing: changes/ (report.md, the comparison with production),
               and links.parquet (every link, readable, with its doubts)
```

A full run empties all three first, so nothing an older version wrote survives. Downloaded inputs stay in `~/.cache/redlist-dashboard/`, shared by every checkout.

## Inputs

Each is cached under `~/.cache/redlist-dashboard/` and fetched again only when its version moves.

| Input | What it gives | Version | Code |
|---|---|---|---|
| **Catalogue of Life XR** | every name usage, with lineage | the release the GBIF snapshot is filed under, not CoL's newest | `inputs/col-xr.ts` |
| **CoL curated release** | which species are curated, and which usages it holds | the one the XR was built from | `inputs/col-checklist.ts` |
| **IUCN Red List Postgres** | every global assessment, taxonomy, synonyms, credits | the database named by `DB_NAME` | `sources/assessments.ts` |
| **GBIF monthly snapshot** | every occurrence record, keyed by CoL id | newest mirrored date under `~/Data/gbif/` | `inputs/gbif-snapshot.ts` |
| iNaturalist taxonomy | one English common name per species, and per order and family (preferred to CoL's in the tree's labels and checklist headings) | the calendar month | `inputs/inat-names.ts` |
| Mammal Diversity Database | the described mammals (a group's own described list, `src/config/described-lists.ts`) | the release pinned there, by its Zenodo record | `inputs/mdd.ts` |
| The Reptile Database | the described reptiles and their synonyms | the release pinned in `src/config/described-lists.ts`, by its two workbooks' file names (three releases a year: bump the pin, then sync from link) | `inputs/reptiledb.ts` |
| WCVP (Kew) | the described vascular plants, their match to the Red List, and each one's native countries for the occurrence map | the release date pinned in `src/config/described-lists.ts`; Kew serves only its current release, so the download stops if its date is another: bump the pin, then sync from link | `inputs/wcvp.ts` |
| BirdLife's checklist | the subspecies and synonyms BirdLife files under each bird species, so a CoL species that is one of them counts for its assessment | the version pinned in `src/config/described-lists.ts`; **saved by hand** as `~/.cache/redlist-dashboard/birdlife/<file>` (or `BIRDLIFE_CHECKLIST`), since BirdLife's site refuses automated downloads | `inputs/birdlife.ts` |
| GBIF's name matcher | matching-ws, run locally in Docker | pinned (v1.0.12), indexed once per XR | `inputs/matcher.ts` |
| OpenAlex works | papers whose title or abstract names a CoL binomial | the newest release read in full; reading one takes days, so a sync never starts it (`npm run sync:openalex`; on a new machine run it once before the first sync, and it builds the CoL taxa it needs) | `inputs/openalex-snapshot.ts` |
| Biodiversity Heritage Library | the binomials BHL's name-finding confirmed on each scanned page | its monthly TSV export (2.5 GB, under `~/Data/bhl/`) | `inputs/bhl.ts` |

- **OpenAlex is kept as text, not mirrored.** The works snapshot is ~700 GiB, refreshed quarterly; each file is downloaded, reduced to the works that name a CoL binomial or sit in a biology or environment field (~15 GiB in all, `~/.cache/redlist-dashboard/openalex/<release>/works/`), and deleted. A changed name rule re-reads that, not the snapshot, but only finds names in what was kept: a work outside those fields is kept only when it names a binomial of the CoL release it was read against, so a new release's names, and capitals or abbreviation-only mentions, reach those works at the next quarterly read.
- **The Red List database is a colleague's.** It is opened read-only, and the build asks Postgres to confirm that before reading anything.
- **A snapshot is only exact if it is complete.** GBIF's mirrors silently lacked one file in twenty from 2025-07 to 2026-10 ([gbif/occurrence#609](https://github.com/gbif/occurrence/issues/609)), so the build refuses a snapshot with gaps in its file numbering, or whose row count doesn't match the GBIF download it came from.

Since October 2026 GBIF indexes records against the CoL XR, so **a GBIF taxon key is a CoL id**. That is what makes one taxonomy possible: matching an assessed species to CoL also decides its GBIF records.

## The counting rule

> A species counts the records of every usage whose `species_id` is that species (its own name, its synonyms, its subspecies, their BINs), **minus usages a separately assessed species owns**.

`usage_owner` is that rule as a table: for every CoL usage whose records count, the one species they count for. Every GBIF number on the dashboard is `occurrences` joined to it, with a different filter: georeferenced or all records, since the assessment date, by country, by group. A usage has at most one owner; `usage_owner` refuses to build if any has two.

**Ownership** is what "minus" means. Most assessed species simply own their CoL species and everything under it. The exceptions come from IUCN and CoL drawing species boundaries differently:

- **A split.** IUCN assesses *Zosterops simplex*; CoL files it as a subspecies of *Z. japonicus*. *Z. simplex* owns that subspecies, and *Z. japonicus* counts everything else.
- **A lump.** IUCN assesses *Fringilla polatzeki*; CoL files the name as a synonym under the subspecies *F. teydea polatzeki*. *F. polatzeki* owns the usages bearing its name, and only those. Where CoL files the name under several species, it owns each one by the same authors, not another author's homonym (*Ilex wallichii* Hook.f., not Steudel's).

**Two record modes.** Every count is published twice, and the Georeferenced / All records toggle (`src/lib/gbif-records.ts`) picks one for the whole page. *All records* (the default) is every record, the number gbif.org shows; *georeferenced* is the ones with coordinates and no geospatial issue. Both count every record type, museum specimens and fossils included. A species with no records in a mode reads 0; its since-assessment count is NULL only when there is no window (an undated assessment, or one after the sync).

### Worked examples

From sync `2026-11-04T16-18-27Z`, georeferenced records.

| Species | What CoL does | Counted | Total |
|---|---|---|---:|
| *Quercus robur* | accepted, same name | its species, all usages under it | 1,548,346 |
| *Zosterops japonicus* | accepted; a split sits under it | its species, minus *Z. simplex*'s 572,306 | 298,292 |
| *Zosterops simplex* | a subspecies of *Z. japonicus* | that subspecies and everything under it | 572,306 |
| *Hylatomus pileatus* | holds the Pileated Woodpecker twice: *H. pileatus* (156) and *Dryocopus pileatus* (5.2M) | both halves (each *is*) | 5,229,882 |
| *Fringilla polatzeki* | a synonym filed under the subspecies *F. teydea polatzeki* | its own usages only, not *F. teydea*'s 7,000+ | 715 |

## Matching: which CoL records represent an assessed species

**The rules are [docs/specs/matching.md](specs/matching.md)**, the source of truth: which CoL records each assessed species is (with a relation: *is*, *part of*, *split into* or *refused*), its doubts, the counting rule and the Not Evaluated list. This section is how to run and review it.

`link/`: `matches.ts` asks GBIF's matcher, matching-ws, running locally against the XR the sync uses, with the Red List lineage as hints and no authority; `select.ts` is the spec's selection, over `name-rules.ts`, the one name library; `select-inputs.ts` reads the build into it (`npm run sync:select` prints every species' selection); `assessment-link.ts` writes `assessment_link`, one row per record. `list-species.ts` writes the species of the groups with their own described list ([specs/described-lists.md](specs/described-lists.md)): MDD's mammals and the Reptile Database's reptiles, matched to the Red List directly and to CoL only for GBIF records by one ladder (`lists/named.ts`), and the Red List's own birds; it writes the assessments no MDD species matches, and the doubts, to `review/list-matches.tsv`. The hardest part, and the most likely place for a wrong number: a species matched to the wrong CoL species shows someone else's records.

![How an assessed species is linked](https://f005.backblazeb2.com/file/dashboard-pr-screenshots/pr-639-gbif-match/46-link-flow.png)

(The diagram predates the spec; `docs/diagrams/link_flow.py` is to be redrawn from it.)

**Changing a rule.** The rules settle every species, with no overrides and no queue. A doubt is what a reader sees (⚑, with its sentence), not a work item. When a count looks wrong, trace the species (`npm run sync:trace`, or `.sync/review/links.parquet`, which has every row with the names, versions and evidence beside it), then see [when a rule changes](specs/matching.md#changing-a-rule): the spec and the code change together, with a fixture. Many species with the same doubt may point to a rule worth changing. `sync.json`'s `matching` records the counts by basis, step and doubt.

**What the app shows of a match.** `lists/assessed.parquet` carries each species' `match_case` (how CoL holds it: [the spec's cases](specs/matching.md#cases)), `match_doubts`, `match_other_names`, and for any match that isn't one plain name, `match_records`: the CoL records involved, each counted, also counted, or named only, with its share of the all-records count (the records under it, or under a usage below it no closer listed record claims; what none claims is listed by the CoL species it falls under, so the shares sum to the count). The Catalogue of Life match card has a bar per case, a bar for the species CoL split off one without counting (`taxonomy/col-revisions.json`, from `col_split_candidates`), and a ⚑ Flagged count (species with doubts; each case's label adds how many of its species are flagged); the list shows no ⚑ beside a name (the card's Flagged count lists them); a species' Taxonomy tab is the one account of its count: the match's labels, its case unless a plain same-name match and each doubt ⚑, named as the match card names them and explained on hover (`matchLabel`, `matchHint` in `lib/gbif-match.ts`; the link's sentences, `match_note`, stay in `assessed.parquet` for reviewing, and the app doesn't read them); the Red List's name and synonyms with their authorities (`redlist_authority`, and `redlist_synonyms`: the synonyms the link was made from, with their authors, JSON; both on every assessed row, so they show at once) and its taxonomic notes (`taxonomic_notes`, plain text, from the database's assessment documentation, stripped as the narratives are); for a plain match, the one CoL record it counts through (`col_name` where CoL spells it otherwise, `col_authorship`, and `col_record_id` where a linked species has no GBIF records and so no `gbif_species_key`); then the CoL records the count is made of, by the species GBIF files them under, each with its share (the only counts shown, each a link to its GBIF records) and a link to ChecklistBank; then the records under those CoL species that are counted for another assessed species (`counted_elsewhere`, on `lists/assessed` and, for a Not Evaluated species, `lists/species`: [the spec](specs/matching.md#what-the-dashboard-shows-of-a-count)), by that species, outside the count's total and with no label or flag; then, behind a click, Related in Catalogue of Life: records named in the match that CoL files under another species (`role: not`), and any split-off species. The deployed build moves the Red List names, the notes, the plain-match CoL record and the records counted elsewhere out of each group's list file into `<group>.taxonomy.json.br`, which the browser fetches in idle time once the list has loaded, so the list stays as small as before and the tab opens complete; only a Not Evaluated species looks up its CoL authorship (`/api/redlist/synonyms`, reading `taxa.parquet`). Nothing in the tab calls the Red List or CoL APIs. The other reasons behind each link (`match_reason`, `col_treatment`, `match_description`) stay in `assessment_link` and `.sync/review/links.parquet`, for reviewing links.

`.sync/review/links.parquet` columns to read first:

| Column | Answers | Values |
|---|---|---|
| `relation` | what the record is to the species | `is`, `part of`, `split into`, `refused`; `none` (nothing taken, or a candidate row); `duplicate` (another species owns it) |
| `match_reason` | how the Red List name found its record | `exact, unique`, `exact, homonym, author decides`, `exact, duplicate in CoL`, `spelling variant` (and `, …`), or why nothing was taken (`no candidate`, `informal or qualified name`). A covered row's says why it is there: `CoL duplicate` (`, respelled`, `, Red List synonym`), `name under another species`, `refused`, `Red List synonym, split` / `, filed elsewhere` / `, assessed separately`, `candidate`, `other group` |
| `col_treatment` | what CoL makes of the record | `accepted`, `synonym, other name`, `synonym, other spelling`, `lumped, unassessed`, `lumped, assessed`, `split`; a covered row's, the record's CoL status |
| `counts` | what the row counts | `the whole CoL species`, `only records under its own name`, `nothing` |
| `match_description` | the row in one sentence, with names, authors and ids | "GBIF's matcher answered *Sorbus greenii* T.C.G.Rich [..], synonym of *Aria greenii* … Counts every record of *Aria greenii*." |

### Versions

![The versions a sync holds together](https://f005.backblazeb2.com/file/dashboard-pr-screenshots/pr-629-retire-matching-passes/03-versions.png)

Generated from a build and GBIF's live index: `python3 -I docs/diagrams/versions.py .sync <out.dot>`, then `dot -Tpng -Gdpi=110`. The orange arrows are the ones a person has to keep right.

A link is between one Red List release and one CoL release, both recorded in `sync.json` and named in the footer. The CoL release is the XR the GBIF snapshot is filed under: every occurrence carries that XR's ids, so it is the only release the records can be counted in without guessing. Everything CoL-related uses it, including the Catalogue of Life match card, so a page describes one taxonomy.

It trails CoL's newest by up to a few months: GBIF re-indexes a few times a year, and the next snapshot catches up. Following CoL's newest instead was tried and dropped (PR #626): it meant guessing where GBIF's next re-index would file each record, and the guess failed silently. GBIF's *live* API moves before the snapshot does, so the app's live panels also ask with the id GBIF's matcher gives our name in its newer release (`src/lib/gbif-live-keys.ts`, see [app.md](app.md)).

## The Not Evaluated list

`species/`'s `awaiting` rows, which every reader filters on. For a CoL group: every *described* CoL species (`described`: accepted, curated, not extinct, not domesticated or human per `seeds/domesticated-and-humans.tsv`; for molluscs, from MolluscaBase only) that no assessed species counts whole, with or without GBIF records (the rule is [the spec's](specs/matching.md#counting-and-the-ne-list)). For a group with its own described list ([specs/described-lists.md](specs/described-lists.md)): the list's species no assessment matches (mammals: MDD's; reptiles: the Reptile Database's; birds: none, the Red List is the list). `row_key` names each row (`col-<col_id>`, or `mdd-<id>` for an MDD species CoL doesn't hold, which has no GBIF records). A list leaves out CoL species it doesn't hold (BirdLife's and MDD's lumps, molluscs MolluscaBase lacks): their GBIF records count for no one, and the checks stage prints them per group (`sync.json`'s `matching.list_uncounted`). `ne.parquet`, built by `dbt/models/lists/ne.sql` and keyed by `col_id` (also its GBIF key), adds the counts for those with records. Two notes ride on `species/`: `may_be_assessed`, the assessed species with a doubt it may be, which the app flags, and `assessed_here`, assessed species whose part-of records lie under it or whose name it holds, which the app shows as a note. A third, `systems`, is the realm CoL's `environment` gives it (Terrestrial, Freshwater, Marine; brackish left out): a realm's % assessed counts its unassessed species by it, only for the groups `REALM_PERCENT_GROUPS` (`lib/realms.ts`) lists, where CoL records one for nearly every species. The precomputed stage warns if one of them drops below 95%.

## What the app reads

`.sync/publish/` is exactly what is uploaded to `syncs/<timestamp>/` and what `app/data/sync/` holds after a fetch. [`src/lib/data/sync-layout.ts`](../app/src/lib/data/sync-layout.ts) is the one list of its files; what reads each is in [app.md](app.md).

| Folder | What |
|---|---|
| `lists/` | `assessed.parquet` (one row per assessed species), `regional-assessed.parquet` (the same columns plus `region`, one row per species and region, from regional assessments; the dashboard reads it under `?scope=`), `assessments.parquet` (history), `regional-assessments.parquet` (the same per region, for the Red List tab's scope switch), `ne.parquet`, `species/` (every species of each group's described list, by group), `literature-works.parquet` (the OpenAlex and BHL works behind each literature count) |
| `taxonomy/` | the app's `taxa` and `assessment_link`, the CoL tables and split-off flags, the tree's common names |
| `search/` | the name, rank and synonym indexes |
| `summaries/` | per-group and per-country totals |
| | `sync.json` (every input version and check result) and `sync.log` (everything the run printed) |

Four files go into the repo instead, because app code imports them at build time: `src/config/col-release.json`, `src/config/col-taxon-ids.json`, `src/config/col-taxon-aliases.json` and `src/config/col-sources.json` (the CoL source checklists behind the described species, which the Source checklist card names and filters by). The sync rewrites them in the working tree on every run (in the precomputed stage, before the checks), so `git status` after a sync shows whether they moved; that is why a data PR after a CoL release move touches `src/config/` too.

## Checks

- **Invariants stop the build**: the Red List session is read-only, the snapshot complete, each GBIF usage counts towards at most one species, every domesticated-species name is an accepted CoL species, Specialist Group membership covers its sections, and the occurrence table holds exactly the snapshot's records.
- **Matching fixtures stop the build**: `checks/fixtures/matching.ts` holds the named cases, each a species that once showed the wrong number, or an example of the spec, with what must stay true of it: the link, the GBIF key, the records, the NE list, its doubts (exactly) and the records it counts with their relations (`selected`). **Every label and doubt has one:** the build stops if it gives any species a `match_reason` or doubt no case names, so a new rule arrives with a real species to read it by. Expectations are by name, since CoL renumbers about 2% of ids each release, with the authorities that tell homonyms apart, compared as authors. Each says which releases it last passed on (`confirmed`), so a failure says whether it is a regression in the code or the data moving; a `why` that no longer holds ends with an update saying when, against which release, and what the data shows now.
- **Only a run that passed is published**: `sync.json` carries the run's `status`: `running` from the start of every run (a `--from` run included, so a run that stops part-way never leaves an earlier run's passing record beside its half-rewritten files), `failed` where a check stopped it, `passed` at the end. `npm run sync:publish` and `npm run upload-data-to-r2` both refuse anything but `passed` (`publishRefusal` in `upload-data-to-r2.ts`). The gate reads `sync.json` only: it can't tell whether the files beside it were changed since, so publish from a build (`sync:publish`), not from an edited `app/data/sync`.
- **Data tests stop publishing**: assessed totals per group against IUCN's Table 1a, the tree's summaries against its config, and so on (`DATA_TESTS` in `sync.ts`). When the Red List publishes, `validate-table1a.test.ts` fails until updated: that is its job.
- **The comparison is for review**: `checks/compare.ts` diffs the new sync against production's, field by field, and gives each difference a reason from `compare/reasons.ts` or marks it unexplained. A reason must be bounded by what the change predicts, or it can hide a bug. Read the unexplained list by size, **falls first**: a number dropping is where a matching regression shows.

## Running it each month

GBIF publishes a snapshot on the 1st of each month ([registry](https://registry.opendata.aws/gbif/)).

```bash
# 1. Mirror the new snapshot (~255 GiB, public, no account; hours)
uvx --from awscli aws s3 sync s3://gbif-open-data-eu-central-1/occurrence/<date>/ ~/Data/gbif/<date>/ --no-sign-request

# 2. Build and check (about five minutes once inputs are cached)
cd app && npm run sync

# 3. Read .sync/review/changes/report.md

# 4. Publish: copies .sync/publish/ into app/data/sync, uploads it to a new syncs/<timestamp>/, bumps latest-sync.txt
npm run sync:publish

# 5. Open the data PR with the git add line it prints. Merging it is what goes live.
```

**What the sync needs on the machine.** `npm run sync` checks all of it first, and lists everything missing before it empties the build; `npm run sync:preflight` runs the same check alone, for a new machine.

- The GBIF snapshot mirror under `~/Data/gbif/<date>/` (~255 GiB; `GBIF_SNAPSHOT_ROOT` moves it), and room for `~/Data/bhl/` (2.5 GB) and `~/.cache/redlist-dashboard/` (the CoL releases, the matcher's index, the reduced snapshot and OpenAlex works, DuckDB's spill files).
- One OpenAlex release already read (`npm run sync:openalex`, days, once per release).
- Memory: the steps set DuckDB limits of 64 GB (96 GB for the one-off reduction of a new snapshot), and 16 to 20 threads; they are written in `sql.ts`, `inputs/gbif-snapshot.ts`, `inputs/openalex-snapshot.ts` and `dbt/profiles.yml`, not configurable.
- Docker, running (the matcher is built with Maven and served in a container, on `MATCHER_PORT`, default 8190).
- [uv](https://docs.astral.sh/uv/) (it installs the pinned dbt on first use), and `curl`, `unzip`, `rsync` and `git` on the PATH.
- The Red List Postgres, reachable with `DB_*` in `app/.env.local`, and the R2 credentials (`R2_*`) to compare with production and to publish. `app/.env.example` lists every variable.
- `git fetch` first: the comparison's baseline is the sync `origin/main` names.

Not pinned by default, so a later run of the same month can differ: the iNaturalist names and BHL export are whatever is current (`INAT_NAMES`, `BHL_EXPORT` keep a cached one), and the XR is the one GBIF indexes that day (`COL_XR_DATASET` pins it). Each version used is recorded in `sync.json`, and `npm run sync:pins [-- <sync.json>]` prints the variables that pin them all to an earlier sync's (by default the one in `app/data/sync`), to rebuild it with one change and compare only that: `env $(npm run -s sync:pins) npm run sync`. The matcher's Docker images are pinned by digest in `inputs/matcher.ts`.

**When CoL moves.** A new XR renumbers about 2% of ids and moves names between species, so expect a few thousand link and count differences that month. The sync takes the XR GBIF indexes now, but a snapshot is filed under the XR GBIF indexed when it was made; between GBIF moving and the next snapshot they disagree, and the build stops. For that month, set `COL_XR_DATASET` to the snapshot's XR (the one `src/config/col-release.json` names).

Once the sync has moved to the new XR, also regenerate the group root keys the world map's GBIF layer asks GBIF with, since CoL ids move between releases: from `app/`, `npx tsx scripts/config/derive-gbif-taxon-keys.ts` reports what would change and `--write` rewrites `src/config/gbif-taxon-keys.json`. It asks GBIF's live API, so it needs GBIF to be indexing that XR. Commit it with the data PR.

**When IUCN publishes a release.** The release is named once, `REDLIST_RELEASE` in `app/src/config/redlist-release.ts`; the sync's default database (`redlist_<release>`, unless `DB_NAME` says otherwise) follows it.

1. Restore the new database and bump `REDLIST_RELEASE`, and paste the new Table 1a link into `REDLIST_TABLE_1A_URL` beside it (from the Red List's Summary Statistics page: the link has a hash in it, so it can't follow the release on its own).
2. Retype `TABLE_1A`, `TOTAL_EXPECTED` and `TABLE_1A_RELEASE` in `scripts/__tests__/validate-table1a.test.ts` from the new Table 1a; it fails until they match, in CI as soon as the release is bumped and in the sync's checks against the data.
3. Update the described-species estimates on the taxonomy tree's nodes (`src/config/taxonomy-groups.ts`, `taxonomy-tree.ts`) from the same table.
4. Run the sync and read the comparison: this month it is mostly the Red List.
5. Bump `NARRATIVE_RELEASE` (`src/lib/redlist/narrative-release.ts`), then rebuild and upload the narratives (`npm run build-narratives`, `npm run upload-narratives-to-r2`), in the same PR. The build writes to `data/narratives/<release>/`, the folder the dev server reads; files from an earlier release, left in `data/narratives/`, are ignored rather than searched.
6. Upload the range maps of the release's new assessments (below).

**Range maps for a release.** Maps live in the `dashboard-maps` bucket under `iucn-range-maps/<assessment id>.json`, and the uploader skips ids already there, so a release only needs the maps of assessments new since the last upload (for 2026-2, 11,543 of 153,584). The usual local restore has no geometry, and the dump's `assessment_ranges` is about 150 GB restored, so restore only the rows those assessments need, into a PostGIS container. From `app/`:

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

Then upload against it: `DB_PORT=5434 DB_NAME=redlist_geo npx tsx scripts/maps/upload-range-maps.ts` (a variable on the command line wins over `.env.local`), after a few with `--ids` first. About 100 maps a minute. `--list-missing` again should then print none. Remove the container and its volume afterwards (`docker rm -f redlist-geo && docker volume rm redlist-geo-data`).

Maps of superseded assessments stay in the bucket: the app asks for the current assessment's id, so they are never read.

When the Red List and CoL both move in one month, build one change at a time so each comparison explains one source:

```bash
PIPELINE_BUILD_DIR=../.sync2 npm run sync                        # snapshot + XR, against production
DB_NAME=<new> npm run sync -- --baseline ../.sync2/publish        # + Red List, against that
```

**Rolling back.** Revert the data PR: its `latest-sync.txt` change and, if it carried one, its `src/config/` change, which belongs to that sync's CoL release. Every sync that was ever live stays in R2.

**Pruning old syncs.** Every upload is a new `syncs/<timestamp>/` of about 0.7 GB, trial uploads included; the ones that never went live were two thirds of the bucket. `npm run prune-syncs` prints which can go and deletes nothing; `-- --delete` carries it out, and can't be undone. It keeps every sync `main`'s `latest-sync.txt` has ever named (the full history of what the site showed, and whatever a rollback needs), any sync a remote branch names that `main` never did (a data PR's upload; delete a stale branch to release its sync), and everything newer than 30 days. The bucket's lock rule (`syncs` prefix, 30 days) refuses to delete or overwrite anything newer, whatever the script decides. Run it after a monthly sync.

**Running parts.** `npm run sync -- --from <stage>` (`link`, `count`, `lists`, `precomputed`, `checks`) reuses the build's earlier tables, and refuses if the releases it resolves differ from the build's. `--skip-compare` skips the comparison; `--baseline <data dir>` compares against another build (its `publish/` folder, or a fetched `app/data/sync`). `PIPELINE_BUILD_DIR` builds elsewhere; `GBIF_SNAPSHOT=<date>` pins a snapshot. `npm run sync:publish -- --no-upload` copies the build into `app/data/sync/` without uploading, to try it in the app first. `npm run sync:compare` runs the comparison alone (`--baseline`, `--candidate`, `--out`, `--report-only`). `BHL_EXPORT=<cache folder>` (e.g. `2026-11-01T12-49-51`, under `~/.cache/redlist-dashboard/bhl/`) and `INAT_NAMES=<YYYY-MM>` keep a cached month's BHL export and iNaturalist names instead of fetching this month's, for a sync that shouldn't move the literature or common names.

### Tracing a species

`npm run sync:trace -- "<Red List name or SIS id>"` prints why a species is linked as it is, from the build, in the order the sync decides it:

1. **The name:** GBIF's matcher's answer, and the points it gave it and every other candidate (name, authorship, classification, rank, status).
2. **The selection:** the step, the doubts, and each link row: the CoL taxon and species it names, its relation, `match_reason`, `col_treatment` and `counts`, and its description.
3. **The count:** every CoL record whose GBIF records count for it, and the totals the app shows.

```
$ npm run sync:trace -- "Cipangopaludina chinensis"
1. The name
  The matcher answered: Cipangopaludina chinensis (J. E. Gray, 1833) [VFND, ambiguous_synonym species], EXACT, 100% sure
    points: name 110, authorship 0, classification 50, rank 6, status -1 = 165
  Other candidates it weighed:
    Cipangopaludina chinensis (Gray, 1834) [VHXLS, provisionally_accepted species]: name 110, ..., status -5 = 161
2. The selection
  Step 1; doubts: none
  primary  CoL species Cipangopaludina chinensis (Gray, 1834) [VHXLS]
  ...
```

Everything it prints is in the build's tables, so anything it shows can be checked with DuckDB directly: `matches.parquet` holds the matcher's answers and points (`matcher_score`, and the candidates in `alternatives`, each with its `score`: both JSON text), the accepted species each synonym leads to and each candidate's lineage (kingdom to family), and the matching-ws release and XR that answered (`matcher_version`, `matcher_xr`), and `assessment_link.parquet` the link rows, with `match_reason`, `col_treatment`, `counts` and `match_description`.

## Decisions and known limits

Choices made on purpose:

- **IUCN's group for assessed species, CoL's for the rest**, so Table 1a stays exact.
- **Only a species counted whole leaves the NE list**: a record counted only under its own name, or refused, leaves the rest of its species there, with a note.
- **Outdated is as of the sync date**, so a page's numbers don't drift between syncs.
- **One CoL release for everything**, named in the footer.
- **Every decision the sync applies to a species is a seed**, with its reason, not a constant in code. What defines a group rather than decides a species is config in `app/src/config/`: the described-species overrides (`col-described-overrides.ts`), the Table 1a group definitions (`scripts/lib/taxa.ts`).

Known limits (sync of 16 November 2026):

- 245 species have no match and count nothing: 146 informal or unpublished names CoL doesn't hold (sp. nov., aff., cf., an ined. name not in CoL), 92 where CoL has nothing at species level to pick, 5 synonyms of no species and 2 misapplied names. 713 more count through a flagged match (homonyms the authors don't settle, picks by the author citation where the matcher answers only the genus or a homonym the citation rules out, different spellings, lower confidence, synonyms by other authors, ambiguous names), shown with ⚑. A flagged species that newly counts takes the records under its own name from the broader CoL species, as any lumped species does (*Polygonum punctatum* from *Persicaria punctata*).
- Ownership walks three levels below a lumped species' root; a deeper case would go uncounted.
- BOLD BINs filed under a genus or family stay unresolved, as GBIF leaves them.
- NE country lists come from the snapshot, so differ a little from gbif.org's live counts.
- The link's concept rules are checked against real data only (the fixtures); the acceptance rule, the reviews and counting rule also have unit tests.
- `assessed.parquet` keeps lists as `;`-joined strings, because the app's filter SQL expects them.
