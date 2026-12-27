# The build

What happens between a sync landing in R2 and a page on the site. The sync ([sync.md](sync.md)) decides the numbers; the build only packages them for the deployed code. Scripts are in [`app/scripts/build/`](../app/scripts/build). What the deployed app then reads, route by route, is [app.md](app.md).

## Sync or build?

| | Sync | Build |
|---|---|---|
| Runs | monthly, by hand | every deploy, or `npm run build` locally |
| Where | your machine (GBIF mirror, Docker, the Red List database) | GitHub Actions, which uploads the result to Vercel |
| Reads | the Red List database, the GBIF snapshot, Catalogue of Life | the sync named in `app/latest-sync.txt`, and the repo's code |
| Writes | a new, immutable `syncs/<timestamp>/` in R2 | `app/data/sync/`, and the static files in `app/public/prebuilt/<sync>/` |
| Changes a number? | yes: every count and link is decided here | never: it reshapes the sync's rows for the browser |
| Goes live when | its `latest-sync.txt` bump merges to `main` | the deployment does |

So a code change rebuilds with the same data, and a data change is a one-line pointer change that rebuilds the same code. Neither can surprise the other.

## Where it runs

The deploy build runs in GitHub Actions ([`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml)), not on Vercel: Vercel bills its builds by the CPU minute, and Actions minutes are free for a public repository. Vercel's own Git builds are off (`git.deploymentEnabled: false` in `app/vercel.json`).

| Trigger | Deploys to |
|---|---|
| push to `main` | production |
| pull request (from a branch of this repo, not a fork) | a preview; the link is on the pull request, under Deployments |
| the workflow run by hand on a branch | a preview of that branch (production, if the branch is `main`) |

What gets no deploy: a branch pushed without a pull request (run the workflow by hand on it), a pull request whose base is not `main`, one with merge conflicts (GitHub runs no pull request workflows until they are resolved), and pull requests from forks and Dependabot. A commit to `main` with `[skip ci]` in its message is not deployed either. A branch cut before the workflow existed needs `main` merged into it first.

Production is whatever deployed last, so the workflow refuses to deploy a commit that is no longer `main`'s head: re-running an old run fails rather than putting older code live. To roll back, promote an earlier deployment in Vercel, or revert the commit.

The workflow runs three Vercel CLI commands from the repository root: `vercel pull` downloads the project's settings and environment variables, `vercel build` runs `npm run build` and writes `.vercel/output`, and `vercel deploy --prebuilt` uploads that. It needs these in the repository's Actions settings, and fails before it builds without them:

| Name | Kind | What |
|---|---|---|
| `VERCEL_TOKEN` | secret | a Vercel access token for the project |
| `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` | variables | the team and project the CLI deploys to |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | secrets | a read-only R2 token for the data bucket |

The R2 keys are here as well as in Vercel because `vercel pull` returns a variable marked Sensitive as empty, and the build needs these two to download the sync. A build-time variable added to Vercel as Sensitive needs the same treatment; one the running app reads does not. The logs of a public repository's workflows are public, where Vercel's build logs were not: the workflow masks the pulled values whose names say they are keys or tokens, and anything the build has no use for is better marked Sensitive in Vercel, so it never reaches the runner.

Vercel's system environment variables (`VERCEL_URL`, `VERCEL_GIT_COMMIT_SHA` and the like) are not set during a build here; they are still set when the deployed app runs. The app's own code reads none of them at build time, but Sentry's build plugin and browser SDK do, so the workflow sets the ones they use: `NEXT_PUBLIC_VERCEL_ENV` (the browser's environment tag, preview or production) and the `VERCEL_GIT_*` commit and repository (the release name, and the commits attached to a production release).

The workflow also stops before building if a variable the build reads came back empty (any `NEXT_PUBLIC_*`, `SENTRY_AUTH_TOKEN`, `R2_ACCOUNT_ID`): such a build would succeed and ship with analytics off or without source maps.

The site has one domain, `dashforlife.org`. Its earlier ones, and the `www.` variants, redirect there permanently with the path and query intact (`redirects()` in `app/next.config.ts`).

## Where things are

```
app/data/sync/              what the build reads: one sync, as src/lib/data/sync-layout.ts lays it out
app/data/narratives/<rel>/  the searchable narratives, per Red List release (local copy; production reads R2)
app/data/overlays/          map layers (local copy; production reads the maps bucket)
app/public/prebuilt/<sync>/ what the build writes: species-lists-2/, search-shards-2/, people/, tree/
```

The pre-built files must be under `public/`: that is what Next serves as static files, from the CDN. The sync timestamp in their path makes every URL immutable, so a new sync is new URLs.

## Steps

`npm run build` runs `prebuild` first (`app/package.json`), in this order:

1. **`fetch-data-from-r2.ts`** reads `app/latest-sync.txt` and downloads every file under `syncs/<timestamp>/` beside `app/data/sync/`, then swaps them in, so that folder holds exactly that sync, and a failed download leaves the old one. Needs the R2 credentials (`R2_*` in `.env.local`; a deploy gets the account and bucket from Vercel through `vercel pull`, and the two keys from the repository's secrets).
2. **`check-specialist-group-seeds.ts`** stops the build if the sync applied other Specialist Group rules than the repo's: a change to them must carry its own sync ([sync.md](sync.md#seeds)).
3. **`check-assessments-uploaded.ts`** stops the build if the Red List release's assessments are not in R2 (`assessments/<release>/complete.json`): the Red List tab reads them there ([sync.md](sync.md#when-iucn-publishes-a-release)).
4. **`fetch-duckdb-ext.ts`** vendors DuckDB's `httpfs` extension for Linux into `app/duckdb-ext/`, so a cold function never downloads it at request time.
5. **`build-species-lists.ts`** writes the rows `/api/redlist/species` would return, per taxon group, as brotli-compressed column files in `app/public/prebuilt/<sync>/species-lists-2/` (the number is the format's: `SPECIES_LISTS_DIR`). The browser filters deeper drilldowns locally.
6. **`build-search-shards.ts`** writes the search dropdown's results, sharded by prefix, to `app/public/prebuilt/<sync>/search-shards-2/` (the number is the format's: `SEARCH_SHARDS_DIR`). The names come from `search-names.ts`: the sync's name index, with a common name found from any of its words on ("ground hornbill" in Northern Ground-hornbill) hyphens and a hybrid's × read as spaces, and apostrophes, quotes and brackets left out; and, in files of their own, the other names, read when no current name matches (old names of assessed species, and species awaiting assessment that GBIF has no records for: about 20MB of the 164MB).
7. **`build-people-shards.ts`** writes the search box's People suggestions (everyone credited on an assessment, by credit line), sharded by the first two letters of each word of their name, to `app/public/prebuilt/<sync>/people/` (about 400 files, 360KB in all). Without them, `/api/people` answers.
8. **`build-tree-children.ts`** writes every expand of the taxonomy tree, unscoped and under each realm, to `app/public/prebuilt/<sync>/tree/`.

Steps 5 to 8 run through **`build-prebuilt.ts`**, which reuses them between deploys (below).

Then `next build`. It doesn't type-check (`typescript.ignoreBuildErrors` in `next.config.ts`); CI's `typecheck` job does, on every PR.

Steps 5 to 8 run at build time rather than in the sync because some of what they write comes from the repo, not the sync: display names, taxonomy constants, the CoL-revision overrides. Building them with the deployed code keeps the two in step. `outdated` is as of the sync's date, not the build's. Each row is produced by the same function the live API route uses, and the sync timestamp in the path makes every URL immutable.

### Reusing them between deploys

They were three-quarters of a deploy (3.6 of 4.8 minutes on 3 cores; search shards alone 2.3), yet they change only when the sync or the code that builds them does. `build-prebuilt.ts` keeps the last set in `app/.next/cache/prebuilt/`, which the deploy workflow saves and restores as an Actions cache named by the same key (`build-prebuilt.ts --print-key`), a key made of the sync name and a hash of every source file the builders import (followed through relative and `@/` imports) plus `package-lock.json`. A hit copies the set into `public/prebuilt/<sync>/`; a miss builds it and replaces the cached one. A data PR always misses (new sync name), as does any PR touching code the builders import. `--no-cache` forces a rebuild.

## Checking the pre-built files

Each pre-built file replaces a live route. All but the people files have a check, run by hand after the matching build step:

```bash
npx tsx scripts/build/check-species-lists.ts [--quick]
npx tsx scripts/build/check-search-shards.ts
npx tsx scripts/build/check-tree-children.ts [--quick]
```

They prove the files still agree with the route, except the search's: it finds more names than its route, so its species are checked against the same search in SQL over the names it was built from. Run them after changing the route, the row format, or the taxonomy code.

## At runtime

API routes query the sync's parquets with DuckDB: the local `app/data/sync/` copy when it's there (development), otherwise R2 over `httpfs`, since the deployed functions leave the large parquets out of their bundle (`next.config.ts`; `species-duckdb.ts` picks the source). Smaller files, the JSON summaries among them, are read from the deployment's own `app/data/sync/`. Everything else on a page comes from live APIs ([app.md](app.md#live-sources) lists them).

## What git holds

None of a sync's data. `app/latest-sync.txt` is the only pointer to it, so a data PR is that one line, plus `app/src/config/` when the sync moves to a new CoL release (the release label and taxon ids, which the code imports). Tests that need real data skip in CI and run in the sync's checks ([sync.md](sync.md#checks)).
