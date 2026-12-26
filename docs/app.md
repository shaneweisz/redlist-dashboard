# The app: where each view gets its data

How the running dashboard reads its data: the API routes, what each reads, and what calls it. The sync that produces the data is [sync.md](sync.md); the deploy build that packages it is [build.md](build.md). This is a map of what is there and why, kept alongside the simplifications it points to.

## Four ways a view gets data

1. **Prebuilt files from the CDN.** The species lists, the search dropdown's first answers, its People suggestions and the taxonomy tree's expands are static files under `public/prebuilt/<sync>/`, fetched straight by the browser (`src/lib/species-lists`, `search-shards`, `people-search-client.ts`, `tree-children`). No function runs. See [build.md](build.md).
2. **API routes over the sync's parquets.** A route queries the sync with DuckDB (`src/lib/data/species-duckdb.ts`). Locally that is `app/data/sync/`; on Vercel the parquets aren't bundled, so `parquetUri()` points DuckDB at `syncs/<latest-sync.txt>/` in R2 over httpfs.
3. **API routes over the sync's JSON.** The small summaries (`summaries/*.json`, `col-revisions.json`, `vernacular-names.json`) are bundled into the functions that need them and read from disk (`src/lib/data/species-store.ts`).
4. **API routes over a live external API.** GBIF, iNaturalist, CITES, ChecklistBank and the literature sources, each behind a route so the key stays server-side and the answer is cached at the edge (`s-maxage`, usually an hour).

No route reads the Red List database: that only happens in the sync. Supabase holds sign-in and the `user_roles` table behind the admin-only map layers.

## The routes

39 route handlers under `app/src/app`: 37 under `api/`, `auth/callback`, and `checklist/manifest` (the web app manifest that lets the checklist be added to a phone's home screen). "Parquet" and "JSON" are the sync's files (see [sync.md](sync.md#what-the-app-reads)).

### Species lists and summaries

| Route | Reads | Called by |
|---|---|---|
| `/api/redlist/species` | parquet: assessed, species/, ne (regional-assessed under a region scope); JSON: taxa-summary, col-revisions | the species table, through `SpeciesCacheContext`, **only when the prebuilt species list can't answer** (an arbitrary rank, or a failed file load). `POST` with GBIF species keys answers a place's awaiting list ([specs/place.md](specs/place.md)) |
| `/api/redlist/species/history` | parquet: assessments; regional-assessments and regional-assessed for a region (`?scope=`, `?scopes=1`) | the detail panel's history, and the Red List tab's scope switch |
| `/api/redlist/regions` | parquet: regional-assessed | the region scope picker (the regions that have assessments of their own) |
| `/api/redlist/synonyms` | parquet: taxa, source_species, species/ (the groups matched to a list of their own) | the detail panel's Taxonomy tab: for a Not Evaluated species, its CoL record's name and authorship and a list species' authorship as its list gives it (`?col=`, `?row=`); for any species, each source's species with its family and synonyms (`?syn_col=`, `?syn_list=`) |
| `/api/redlist/taxa-summary` | JSON: taxa-summary; parquet when scoped to a country, realm or region | the summary table |
| `/api/redlist/taxa-subgroups` | JSON: the children summaries; parquet when scoped, or for live drill-down | the summary table's expands, **when the prebuilt tree can't** (a country or region scope, or two realms at once) |
| `/api/redlist/country-stats` | JSON: country-stats; parquet (regional-assessed) under a region scope | the country view |
| `/api/redlist/realm-stats` | JSON: realm-stats, realm-summary; parquet under a region scope | the Realm view |
| `/api/redlist/credit-candidates` | parquet: assessed, assessments; JSON: vernacular-names | the candidate assessors table |
| `/api/data-sync-date` | `latest-sync.txt` | the "data as of" line |

### Search

| Route | Reads | Called by |
|---|---|---|
| `/api/search` | parquet: name-index, rank-index, synonym-index, assessed, ne, species/ | the search bar, **when a prebuilt shard fails to load or there are none**; a species link and the checklist's Add species, when no current name starts with the query |
| `/api/people` | parquet: assessed | the search bar's People suggestions, **when the prebuilt people files can't answer**; `?warm=1` builds its index as the box is focused |
| `/api/narrative-search`, `/snippets` | narratives parquets (R2 `narratives/<release>/`, per Red List release) | the Assessment text filter (every matching id) and the species list (the matched sentence per row) |

### Live data in the detail panel and maps

These routes ask GBIF's live API, which re-indexes against a newer CoL release a few times a year, between our syncs. So those that ask for one species' records use `liveGbifKeys(key)` (`src/lib/gbif-live-keys.ts`): when GBIF's matcher runs a newer release than our data, both our id and the id GBIF's matcher gives our name there, if that answer really is our name (a respelling allowed; another author's accepted species not). GBIF ORs the two, so a species' records are found while GBIF is still re-filing them, and after. Links to gbif.org go through `/api/gbif-link` for the same reason. Nothing in the sync is involved.

An assessed species the rules link to no CoL species carries `count_note = 'unlinked'` in `assessed.parquet`: nothing is counted, so Total and New GBIF show a dash with the reason on hover (`src/lib/count-note.ts`), not a 0 that reads as "no records exist".

| Route | Reads | Called by |
|---|---|---|
| `/api/occurrences` | GBIF; parquet: assessment_link, assessed, ne, col-split-candidates (the taxa a count claims) | the occurrence map |
| `/api/gbif-link` | the same parquets; GBIF's matcher | every link to gbif.org, as a redirect |
| `/api/literature-link` | parquet: literature-works; OpenAlex | the literature counts' links, as a redirect to OpenAlex filtered to the works counted |
| `/api/species/[key]/breakdown` | GBIF; the same parquets | the map's record-type breakdown and iNat count |
| `/api/species/[key]/inat-photos` | GBIF (iNat dataset) | the map's photo strip |
| `/api/country/stats` | GBIF | the world map's GBIF layer |
| `/api/nearby-species`, `/points` | GBIF, then parquet (assessed, ne, assessment_link; for `/points`, the same parquets as the map) | the species map's nearby-species panel, the checklists, and (`keys=1`: species keys alone, parquet read only to credit records) the dashboard's Place filter |
| `/api/inat/thumbnail` | iNaturalist | table thumbnails; the no-GBIF-match note's observation count |
| `/api/inat/photos` | iNaturalist | the checklist's species sheet |
| `/api/inat/research-grade-count` | iNaturalist | the no-GBIF-match note's research-grade count |
| `/api/redlist/assessment/[id]` | the assessment's stored document (R2 `assessments/<release>/`, per Red List release) | the Red List tab, nearby panel |
| `/api/literature/papers` | parquet: literature-works; OpenAlex; the assessment's stored reference list | the Literature tab's papers: those naming the species in their title or abstract |
| `/api/literature` | OpenAlex, Zenodo, CORE, BHL, Google Books, Tropicos, and the assessment's stored reference list, less the papers above | the Literature tab's "Other mentions", when opened |
| `/api/cites`, `/api/cites/trade` | CITES Species+, trade.cites.org | the CITES tab |
| `/api/wcvp-native-range` | parquet: native-countries (WCVP), assessed | the map's native-range layer (plants) |
| `/api/species/[key]/range-map`, `/aoh`, `/aoh/metadata` | R2 maps bucket; Supabase `user_roles` | the map's range and AOH layers, **admins only** |
| `/api/overlays/[asset]` | R2 maps bucket | the ecoregion and sampling-effort overlays |
| `/api/eol`, `/api/eol/traits` | EOL | nothing now: the EOL tab is switched off |

The map's "GBIF: all, by area" layer isn't in this table: the browser fetches its tiles straight from GBIF's map API (`src/lib/mapping/gbif-record-tiles.ts`), with the ids `/api/occurrences` resolved.

### Sign-in

`/api/auth/me` (who is signed in, and whether they're an admin) and `/auth/callback` (the OAuth return). Both use Supabase.

Sign-in is OAuth through Supabase; `src/config/oauth-providers.ts` lists the providers and which have a button. Roles are in the `user_roles` table and checked on the server (`src/lib/auth/roles.ts`). The only role is `admin`, which opens the range map and Area of Habitat layers. The schema is in `app/supabase/migrations/`, applied by a workflow when a change to it reaches `main`.

`src/proxy.ts` refreshes the session on every page, so the app needs `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` set even when nobody signs in: without them every page is a 500. Placeholder values are enough to run it locally signed out.

## Live sources

| Source | Used for | Key |
|---|---|---|
| GBIF | occurrence records, record-type breakdowns, iNaturalist photos | none |
| iNaturalist | thumbnails and observation counts | none |
| Species+, trade.cites.org | CITES listings, and trade data | `SPECIES_PLUS_API_KEY` (Species+) |
| OpenAlex, Zenodo | literature | none |
| BHL, CORE, Google Books | more literature: historical scans, theses and reports, printed floras | one each, optional |
| Tropicos | floras and checklists that treat a plant name | `TROPICOS_API_KEY`, optional |
| ChecklistBank | a CoL id's name, to find the species when GBIF has moved to a newer CoL release | none |
| Photon (OpenStreetMap) | place search | none |
| EOL TraitBank | the hidden EOL tab | `EOL_TOKEN` |

`app/.env.example` describes each key. Errors go to Sentry, and usage to PostHog (through `/ingest`) and Vercel Analytics.

## Why some views work as they do

### The occurrence map

- **It opens on every record type, with no coordinate cleaning.** Which records count as evidence is the assessor's call, and the cleaning checks (a port of R's CoordinateCleaner) are heuristics with real false positives, so both are opt-in (`src/lib/mapping/record-filter.ts`).
- **Records without coordinates, or with a GBIF geospatial issue, are fetched too.** The map can't draw the first and marks the second; the record list shows both. For a poorly collected species they can be most of what is known.
- **"Native range only" has two sources for vascular plants**, POWO/WCVP (the default) and the Red List assessment's own locations, because they can disagree. Other species have only the assessment's.
- **The mapping tool**, `/mapping/<gbif key>`, is the same map and record list on a page of its own, for turning GBIF's records into an IUCN point file.

### The Literature tab

- **Its papers are the ones the species list counts.** The sync's `literature-works.parquet` holds the ids behind each OpenAlex count, and the tab fetches those from OpenAlex. The headings count the list, which can differ from the species list: OpenAlex merges and removes records between syncs, and the search below adds some.
- **A search for the name adds what the count lacks**: papers since the snapshot, and older ones it missed. The search uses the name and its gender variants, not synonyms, and can't tell homonyms apart as the count does. A name of one word repeated (*Tor tor*, *Bison bison*) must be written that way, as in the count: OpenAlex ignores case and punctuation, and "tor-tor" is also a Batak dance.
- **At most the newest 100 counted papers are listed**, the most ids OpenAlex takes in one request; about 6,000 assessed species have more.
- **Everything else is a second list, closed until opened where the first has over five papers**: works that mention the species only in their full text, often in passing, and the other sources. Mixed into one list of the newest matches, those pushed out the papers about the species.

### How a species' match is shown

The columns behind this are in [sync.md](sync.md#what-the-app-shows-of-a-match).

**The Catalogue of Life match card** has a bar per case, and a ⚑ Flagged count of the species with doubts; each case's label adds how many of its species are flagged. A further bar is for assessed species that CoL has split others off, whose records aren't in the count (`taxonomy/col-revisions.json`, from `col_split_candidates`). The species list shows no ⚑ beside a name; the card's Flagged count lists them.

**A species' Taxonomy tab** is the one account of its count: labels, then a section each for the Red List, the group's own list and the Catalogue of Life. What each says is in [specs/described-lists.md](specs/described-lists.md#the-taxonomy-tab). The labels' words, shared with the match card, are `matchLabel` and `matchHint` in `src/lib/gbif-match.ts`.

**How the tab gets its data.** The deploy build moves the tab's columns out of each group's list file into `<group>.taxonomy.json.br`, which the browser fetches in idle time once the list has loaded. So the list stays small and the tab opens complete. Only two things are asked for when it opens, both from `/api/redlist/synonyms`: a Not Evaluated species' authorship, in CoL and in its list, and each source's own species, family and synonyms. Nothing in the tab calls the Red List or CoL APIs.

### Assessment text search

The query syntax is in `src/lib/redlist/narrative-query.ts`: `"cave roost"`, `guano OR dung`, `drought AND fire`, `caves NOT bats`, `quarr*`. It searches every current assessment, or a region's own under a regional scope.

Its files belong to a Red List release, not a sync, because the text only changes when the Red List publishes. They are under `narratives/<release>/` in the data bucket, and `fetch-data-from-r2` doesn't download them. With a sync on disk the app doesn't set up its R2 connection either, so searching locally needs the release's files copied from the bucket into `app/data/narratives/<release>/`, for the release `src/lib/redlist/narrative-release.ts` names.

### Filters

- **Threats** counts only threatened species (CR, EN, VU) unless changed, because IUCN advises that threat coding on other assessments isn't reliable enough to chart.
- **Credits** opens on Facilitators for birds: every bird assessment is credited to BirdLife International, and the facilitators are the people named.

## What could be simpler

Found while mapping the routes, checked against the code. Nothing here is changed yet.

**Nothing calls these.**
- `/api/eol` and `/api/eol/traits`: the EOL tab is switched off (`SHOW_EOL_TAB = false` in `src/lib/dashboard/values.ts`).

**Work nobody reads.**
- `/api/species/[key]/breakdown` makes a third GBIF request for recent iNat observations (`recentInatObservations`), which no component reads.

**Fallbacks the prebuilt files now mostly answer.** `/api/redlist/species`, `/api/search`, `/api/people` and unscoped `/api/redlist/taxa-subgroups` sit behind the prebuilt files. They are still needed for what the files don't cover (arbitrary ranks, species links and the checklist by a name the search files don't start with, country scopes).

**Thin wrappers.** `/api/data-sync-date` returns `latest-sync.txt`, which the client bundle already carries (`NEXT_PUBLIC_SPECIES_LISTS_SYNC`). `/api/redlist/country-stats` returns a static JSON file, except under a region scope.

**The same thing written several times.** Four routes build their own R2 client (`overlays/[asset]`, `range-map`, `aoh`, `aoh/metadata`); `aoh` and `aoh/metadata` repeat the same key lookup ("Mirror of findAohPngKey") and admin check.

**Names that mislead.** `/api/country/stats` (GBIF counts) beside `/api/redlist/country-stats` (assessment totals). Under `/api/species/[key]/`, `[key]` is an assessment id (`range-map`), a SIS id (`aoh`), or a GBIF/CoL key (`breakdown`, `inat-photos`).
