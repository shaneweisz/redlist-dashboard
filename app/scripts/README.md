# app/scripts

Everything here runs outside the web app, and each folder is one answer to *when does it run?* The app itself (`app/src/`) never imports from here; scripts import from `src/` where the two must agree, such as a row format the browser decodes.

| Folder | Runs | Where | Writes | Docs |
|---|---|---|---|---|
| [`sync/`](sync) | monthly, by hand (`npm run sync`) | your machine: needs the GBIF mirror, Docker, the Red List database | a new `syncs/<timestamp>/` in R2 | [docs/sync.md](../../docs/sync.md) |
| [`build/`](build) | every deploy (`prebuild`), and locally on `npm run build` | GitHub Actions | `app/data/sync/` from R2, then static files in `app/public/prebuilt/<sync>/` | [docs/build.md](../../docs/build.md) |
| [`narratives/`](narratives) | each Red List release (twice a year) | your machine: the Red List database | `narratives/<release>/` in R2 | [docs/app.md](../../docs/app.md#assessment-text-search) |
| [`maps/`](maps) | when a map source changes | your machine | rasters and overlays in the maps bucket, reference data in `src/lib/` | each script's header |
| [`config/`](config) | by hand, when CoL moves | your machine | committed config in `src/config/` | the script's header |
| [`lib/`](lib) | (shared) | | | |
| [`ci/`](ci) | on every pull request | GitHub Actions | the coverage comment | |

Tests for all of them are in [`__tests__/`](__tests__).

## npm commands

Run from `app/`. A script without a command here runs with `npx tsx scripts/<folder>/<script>.ts`.

| Command | What it does |
|---|---|
| `npm run dev` | start the development server |
| `npm run build` / `npm run start` | production build (runs `prebuild` first) / serve it |
| `npm run lint` | ESLint |
| `npm test` / `npm run test:watch` | Vitest, once / watching |
| `npm run test:coverage` | tests with a coverage report of the `src` logic layer, in `coverage/` |
| **Build** | |
| `npm run fetch-data-from-r2` | download the sync `latest-sync.txt` names into `data/sync/` |
| `npm run fetch-duckdb-ext` | vendor DuckDB's `httpfs` extension for Vercel's runtime |
| `npm run build-prebuilt` | the pre-built static files, reused from the build cache when nothing they depend on has changed |
| `npm run build-species-lists` / `build-search-shards` / `build-people-shards` / `build-tree-children` | each pre-built set on its own |
| **Sync** | |
| `npm run sync` | build and check a data release |
| `npm run sync:publish` | copy the build into `data/sync/`, upload it, bump `latest-sync.txt` |
| `npm run sync:preflight` | check this machine has what a sync needs (`npm run sync` does this first) |
| `npm run sync:pins` | print the variables that pin a sync's inputs to an earlier sync's |
| `npm run sync:compare` | compare a data directory with the sync production serves |
| `npm run sync:trace -- "<species>"` | why one species is linked as it is, and what its count is made of |
| `npm run sync:select` | print every species' selection from the build |
| `npm run sync:lineage` | serve dbt's docs for the build |
| `npm run sync:openalex` | read a new OpenAlex release in full (days; once per release) |
| `npm run seeds:json` | write the Specialist Group seeds as the JSON the app reads |
| `npm run upload-data-to-r2` | upload `data/sync/` as a new sync (`sync:publish` runs it) |
| `npm run prune-syncs` | list old syncs in R2 that were never live (`-- --delete` removes them) |
| **Publish** | |
| `npm run build-narratives` / `upload-narratives-to-r2` | the assessment text search files, once per Red List release |

## sync/

The monthly data release. `sync.ts` is the whole sync, read top to bottom: one section per stage, each builder given the tables it reads. Every builder's file starts with its table's description (what a row is, what it is built from, its columns, its decisions) ([docs/sync.md](../../docs/sync.md) explains the design). The sources and link stages are TypeScript; count, lists and the precomputed stage's SQL tables are dbt models (`dbt/`); the summaries and CoL revision flags are TypeScript again, because they run the app's own code. `npm run sync -- --from <stage>` reruns from a stage on.

| | |
|---|---|
| `sync.ts` | the recipe: inputs, then the six stages, then `sync.json` (which starts every run as `running` and ends `passed` only when every check has) |
| `paths.ts` | where the cache (`~/.cache/redlist-dashboard/`) and the build (`.sync/` at the repo root: `working/`, `publish/`, `review/`) live, and the name of every file a sync builds |
| `sql.ts` | `openDuckDB` and small SQL helpers for the TypeScript stages |
| `dbt.ts` | runs `dbt build` (through uv) between the TypeScript stages, and writes its tables out as the files everything after reads, sorted and partitioned for the app |
| `sources-releases.ts` | the releases the sources stage built from, so `--from` refuses to reuse tables from other releases |
| `publish.ts`, `upload-data-to-r2.ts` | `npm run sync:publish`: refuse a build whose `sync.json` isn't `passed` (so does `upload-data-to-r2` alone), copy `.sync/publish/` into `app/data/sync/`, upload it as a new `syncs/<timestamp>/` and bump `app/latest-sync.txt` |
| `prune-syncs.ts` | `npm run prune-syncs`: which old syncs in R2 can go: those that were never live; `-- --delete` removes them |
| `preflight.ts` | what a sync needs on the machine, checked before the build is emptied (`npm run sync:preflight` alone) |
| `pins.ts` | `npm run sync:pins`: the variables that rebuild with an earlier sync's inputs |
| `trace.ts` | `npm run sync:trace -- "<name or SIS id>"`: why one species is linked as it is, and what its count is made of, from a build |
| `lineage.ts` | `npm run sync:lineage`: serves dbt's docs for the build (every model's SQL, columns, tests and lineage graph) |
| **`inputs/`** | fetch and cache each input, by version |
| `col.ts`, `col-xr.ts`, `col-checklist.ts` | Catalogue of Life: the XR GBIF indexes and the curated checklist it was built from; `col.ts` also writes `src/config/col-release.json` |
| `inat-names.ts` | iNaturalist's English common names, per calendar month |
| `gbif-snapshot.ts` | the GBIF snapshot mirror (`~/Data/gbif/<date>/`): found, checked complete, reduced once to per-usage counts |
| `matcher.ts` | GBIF's name matcher (matching-ws), built, indexed and served in Docker |
| `bhl.ts` | the Biodiversity Heritage Library's monthly export (`~/Data/bhl/`), reduced to the binomials on each page |
| `openalex-snapshot.ts` | `npm run sync:openalex`: reads an OpenAlex works release in full (days); a sync only uses one already read |
| **`sources/`** | 1: each input as one clean table (`.sync/working/sources/`) |
| `taxa.ts`, `taxon-groups.ts` | every CoL usage, with its species and Table 1a group |
| `assessments.ts` | every global assessment, from the Red List database (read-only); run a second time for the regional ones |
| `occurrences.ts` | GBIF records per usage, georeferenced or not, by date; and by country |
| `common-names.ts` | every common name CoL and iNaturalist give, and the one each would show |
| `literature.ts` | each OpenAlex or BHL work's CoL binomials |
| **`link/`** | 2: which CoL species each assessed species is (`.sync/working/link/`) |
| `matches.ts` | GBIF's matcher's answer for every Red List name |
| `select.ts`, `select-inputs.ts`, `name-rules.ts` | the selection rule of docs/specs/matching.md, the build it reads (`npm run sync:select`), and its one name library |
| `assessment-link.ts`, `rules.ts` | `assessment_link`, one row per record; one owner per record |
| **`dbt/`** | 3 to 5: the SQL stages, as dbt models (dbt-oss with DuckDB, pinned in `pyproject.toml` and `uv.lock`); a model's `ref()`s are what it reads, its `_*.yml` holds its tests |
| `models/sources.yml` | the tables the TypeScript stages wrote, as dbt sources |
| `models/count/` | 3: `usage_owner` (the counting rule, as a table), `record_counts` (each species' totals, in both record modes and since its assessment), `paper_credits`, `paper_works`, `paper_counts` (its literature) |
| `seeds/` | the SSC Specialist Groups and their remits (`specialist_groups.csv`, `specialist_group_rules.csv`), one row per name a group takes in or leaves out |
| `models/lists/` | 4: what the app reads, joins only: `assessed`, `assessment_history`, `species`, `ne`, `app_taxa`, `vernacular_names`, `specialist_group_remits`, `specialist_group_species` |
| `models/precomputed/` | 5: the split-off signal's CoL table (`col_split_candidates`) and the search bar's indexes (`name_index`, `rank_index`, `synonym_index`) |
| `macros/`, `tests/` | shared SQL, and the tests that span models |
| **`precomputed/`** | 5: the app's own queries, run ahead of time with the app's code |
| `regional-assessed.ts` | `assessed.parquet`'s columns per region, and the regional history (run with the dbt step, from `lists/assessed`) |
| `col-revisions.ts` | the species CoL split off each assessed one |
| `summaries.ts` | per-group, per-country and per-tree-node totals |
| `col-taxon-ids.ts` | the CoL id of every taxonomy-tree name (written into `src/config/`: `col-taxon-ids.json`, `col-taxon-aliases.json`) |
| `col-sources.ts` | the title and version of each CoL source checklist a described species comes from (written into `src/config/col-sources.json`) |
| **`checks/`** | 6: what a build is held to before it is published |
| `check-fixtures.ts`, `fixtures/matching.ts` | the named matching cases, and that every link rule has one (either stops the sync) |
| `specialist-groups.ts` | `specialist_group_species` against the app's own remit filters (stops the sync) |
| `compare.ts`, `compare/`, `baseline.ts` | the field-by-field comparison with the sync production serves (`npm run sync:compare`; for review, never stops it) |
| **`seeds/`** | every decision the sync applies, one TSV per kind, each row with its reason (`seeds.ts` lists them) |

The data tests the checks stage runs (`DATA_TESTS` in `sync.ts`) are ordinary vitest files that skip without a sync's data, which is why CI skips them.

## config/

`derive-gbif-taxon-keys.ts`: by hand, when CoL moves ([docs/sync.md](../../docs/sync.md#when-col-moves)): the group root keys `/api/country/stats` queries GBIF with (`src/config/gbif-taxon-keys.json`). Without `--write` it only reports; it asks GBIF's live API, so run it once GBIF indexes the new release.

## build/

Run in this order by `prebuild` (`app/package.json`):

| | |
|---|---|
| `fetch-data-from-r2.ts` | downloads the sync `app/latest-sync.txt` names into `app/data/sync/` |
| `check-specialist-group-seeds.ts` | stops the build if the sync applied other Specialist Group rules than the repo's |
| `fetch-duckdb-ext.ts` | vendors DuckDB's `httpfs` extension for Vercel's runtime |
| `build-species-lists.ts`, `build-search-shards.ts`, `build-people-shards.ts`, `build-tree-children.ts` | pre-built species lists, search dropdown, its People suggestions and taxonomy tree in `app/public/prebuilt/<sync>/` |
| `check-species-lists.ts`, `check-search-shards.ts`, `check-tree-children.ts` | by hand: prove each pre-built file answers like the live route it replaces (the search dropdown's: like the names it was built from, which are more than its route's) |

## narratives/

`build-narratives.ts` reads every assessment's narrative text from the Red List database into four search parquets in `app/data/narratives/<release>/`; `upload-narratives-to-r2.ts` publishes them under `narratives/<release>/`. Run once per Red List release.

## maps/

Run by hand when their source changes: `upload-range-maps.ts` and `upload-aoh-maps.ts` (range maps and Area of Habitat rasters), `build-sampling-effort-layer.ts`, `build-ecoregions-layer.ts` and `upload-overlays-to-r2.ts` (map overlays), `fetch-coordinate-cleaning-refdata.ts` (reference data committed under `src/lib/`).

## lib/

`utils.ts` (env loading, `DATA_DIR`, a JSONL logger the map uploaders use, a concurrency helper), `taxa.ts` (the 29 Table 1a group definitions), `r2.ts` (the one R2 client every script uses, and downloading a sync), `redlist-db.ts` (the Red List database, opened read-only, for the scripts outside the sync).
