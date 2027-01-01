# Dash for Life

A web dashboard for **IUCN Red List assessment triage**: which species need reassessing, which have never been assessed, and what evidence has appeared since. It links Red List assessments to GBIF occurrence records, the Catalogue of Life, published literature and CITES trade data.

**Use it at [dashforlife.org](https://dashforlife.org).** No account needed.

![The landing page: described species, how many are assessed and how many need updating, for each taxonomic group](https://f005.backblazeb2.com/file/dashboard-pr-screenshots/readme/01-landing-v4.png)

It helps answer questions like:

- Which species haven't been reassessed in 10 years or more?
- Which of those have new occurrence records since their last assessment?
- Which described species have never been assessed?
- Where are the gaps, by taxon, country, realm, Specialist Group or place?

## What you can do

**Narrow down to the species that matter.** Pick a group, then click the charts to filter by status, assessment year, GBIF records, country, threats, assessors and more. Every filter updates the other charts and the species list, and is kept in the URL, so any view can be shared as a link.

![Threatened amphibians last assessed over 10 years ago: filter charts and a country map on the left, the matching species on the right](https://f005.backblazeb2.com/file/dashboard-pr-screenshots/readme/02-filtered-amphibians.png)

**Look at the evidence for one species.** Open a species to see its GBIF records on a map, the literature about it, its taxonomy, CITES listings and trade, and its Red List assessments.

![The Atacama Toad open beside the species list, with its GBIF records mapped along the coast of Chile](https://f005.backblazeb2.com/file/dashboard-pr-screenshots/readme/03-species-gbif-map.png)

**And also:**

- **Search** by scientific name, common name or, for assessed species, an old name, or for a person or institution credited on assessments.
- **Search the assessment text**, with phrases, `AND`, `OR`, `NOT` and wildcards (`quarr*`).
- **Find species by place**: those with GBIF records around a point or inside a protected area ([spec](docs/specs/place.md)).
- **See what else is threatened nearby**, from any point on a species' map.
- **Prepare occurrence data**: filter and flag records, add map overlays, and work through them in a full-page [mapping tool](docs/app.md#the-occurrence-map).
- **Make a checklist** of the species expected at a place, and tick them off as you see them.

## Where the numbers come from

- **Assessments** come from the IUCN Red List database.
- **Occurrence counts** come from a monthly GBIF snapshot. A species counts the records filed under its name, synonyms and subspecies, minus any that belong to another assessed species ([the counting rule](docs/sync.md#the-counting-rule)).
- **The Catalogue of Life** joins the two: each assessed species is matched to it by [written rules](docs/specs/matching.md), with doubtful matches flagged. It is also the main source of the described species still awaiting assessment, though some groups use [a specialist list](docs/specs/described-lists.md) instead.

The app's footer names the releases in use. Species maps, literature and trade data are fetched live, so they can be newer than the counts.

## How data reaches the dashboard

| | When | Where it runs | What it does | Docs |
|---|---|---|---|---|
| **Sync** | monthly, by hand | the maintainer's machine | builds every count, link and species list, and uploads them to a private Cloudflare R2 bucket | [docs/sync.md](docs/sync.md) |
| **Build** | every deploy | GitHub Actions | packages the sync named in `app/latest-sync.txt` for the site; never changes a number | [docs/build.md](docs/build.md) |
| **Occasional publishes** | when their source changes | the maintainer's machine | assessment text, range maps, map overlays | [app/scripts/README.md](app/scripts/README.md) |
| **Live requests** | as you browse | Vercel | API routes over the sync and external sources | [docs/app.md](docs/app.md) |

A new sync goes live only when its one-line change to `app/latest-sync.txt` is merged to `main`. Reverting that pull request rolls it back ([how](docs/sync.md#rolling-back)).

## Running it locally

The data is in a private bucket, so you need R2 credentials from the maintainer. Without them you can still read the code and run most of the tests.

You also need Node 24 (the version CI uses) and, for the tests, [uv](https://docs.astral.sh/uv/).

Create `app/.env.local`:

```bash
R2_ACCOUNT_ID=...
R2_ACCESS_KEY_ID=...
R2_SECRET_ACCESS_KEY=...

# Every page needs these set. Placeholders work if you don't need sign-in.
SUPABASE_URL=http://localhost:54321
SUPABASE_PUBLISHABLE_KEY=placeholder
```

Then:

```bash
cd app
npm install
npm run fetch-data-from-r2   # downloads the current sync into app/data/sync/
npm run dev                  # http://localhost:3000
```

Other keys are optional: `SPECIES_PLUS_API_KEY` fills in the CITES tab, and most of the rest add literature sources. [`app/.env.example`](app/.env.example) describes them all. Searching the assessment text also needs [its own files](docs/app.md#assessment-text-search).

Before opening a pull request, run the checks CI runs:

```bash
npm test
npm run lint
npx tsc --noEmit
```

The app is Next.js, React and TypeScript, with DuckDB querying Parquet files, MapLibre for maps and Supabase for sign-in. It is hosted on Vercel.

## Documentation

- [docs/app.md](docs/app.md): the API routes, and where each view gets its data
- [docs/sync.md](docs/sync.md): the monthly sync, and how to run it
- [docs/build.md](docs/build.md): building and deploying
- [docs/specs/](docs/specs): the rules for matching, described species lists and places
- [docs/principles.md](docs/principles.md): what decisions about the dashboard are weighed against
- [app/scripts/README.md](app/scripts/README.md): every script and npm command
- [CHANGELOG.md](CHANGELOG.md): what has changed
- [CLAUDE.md](CLAUDE.md): conventions for contributors, human or not

Questions, bugs and ideas are welcome as [GitHub issues](https://github.com/shaneweisz/redlist-dashboard/issues).

## License and citation

The code is under the [MIT License](LICENSE). The data is not: Red List data is under the [IUCN Red List Terms of Use](https://www.iucnredlist.org/terms/terms-of-use), and GBIF, Catalogue of Life and other sources keep their own licenses.

To cite the dashboard or the data behind it, see [How to cite](https://dashforlife.org/cite).
