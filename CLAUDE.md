# Guiding principles

For choosing when a decision isn't obvious. When two of these conflict, say which one you traded away.

1. **Numbers people can trust.** Accuracy comes first. A count links to where it can be checked, and where it differs from the source's own figure (Catalogue of Life, GBIF, the Red List's Table 1a) we can say why. Name the source without taking its side: "lumped in Catalogue of Life", not "lumped". Where a recognised method or authority exists, follow it instead of inventing one.
2. **For Red List assessors and Specialist Groups.** Ask whether they would use it and agree with it. When unsure whether a GBIF record belongs, show it, labelled, and let them filter.
3. **Simple enough to explain.** Before adding a rule, a file, a column or a control, ask whether it is a net improvement or something to regret, and remove a feature nobody uses. The sync and the matching should take a few sentences to explain; keep their specs (docs/sync.md, docs/specs/) in step with the code. Prefer a rule that can be explained to a patch for one species.
4. **The lasting fix.** There is no deadline. Earlier behaviour and old links don't bind us where they were wrong. A cheaper step for now is fine when it is called that.
5. **A quiet, fast, consistent interface.** Few words, and one term for one thing. A spinner while loading, never a zero or a stale value. Whole lists, not "+ n more". Nothing clipped by accident, and nothing that jumps as it loads.
6. **Respect the sources.** Restricted Red List data (range and habitat maps) stays behind sign-in, and each source's terms and rate limits are kept.

# Working conventions for this repo

These apply to anyone (or any agent) opening a PR against redlist-dashboard, not just a specific assistant's preferences.

## Keep the PR description current

Treat the PR body as a living summary, not a one-time snapshot. Every time a commit changes what the PR does, what it fixes, or what's been verified, update the body's Summary/Test-plan sections to match (`gh pr edit --body ...`) — don't just leave the original description stale with fixes trailing below in comments. A reviewer should be able to read the PR body alone and get the current, complete picture.

## One piece of work, one PR

Fold the follow-ups and cleanups found along the way into the PR, so it is reviewed and reverted as a whole; unrelated work gets its own. Have a large change reviewed independently before it merges. A matching or counting case that taught us something becomes a test.

## Always verify UI changes in a real browser

For any UI-facing change, complete an actual browser drive-through (navigate, interact, screenshot) before calling it done. Playwright is already an `app/` devDependency. If a view comes up empty or full of zeros, first check whether the precomputed `app/data/*.json` behind it is stale and needs regenerating (see the README's "How data reaches the dashboard" and docs/sync.md, e.g. `npm run fetch-data-from-r2` re-fetches the sync `latest-sync.txt` names) before assuming the UI is broken.

## Branch in the main checkout, unless it has work in progress

Start new work on a branch in the main checkout. Use a git worktree (a branch checked out to its own sibling folder, `../redlist-dashboard-<name>`) only when the main checkout already has work in progress: uncommitted changes, or a branch other than `main` checked out. That keeps the in-progress work from being clobbered; otherwise a worktree only costs a fresh `npm install` and data fetch. Remove a worktree once its branch is merged.

## Data resyncs: uploading to R2 is safe, merging `latest-sync.txt` is what goes live

No sync data is committed: `app/data/sync/` is fetched from R2, and a data PR is the one-line `app/latest-sync.txt` change (plus `app/src/config/` after a CoL release move).

`npm run upload-data-to-r2` (`scripts/sync/upload-data-to-r2.ts`) pushes `app/data/sync/` to a timestamped `syncs/<timestamp>/` prefix in the `dashboard-data` R2 bucket and updates the repo-tracked `app/latest-sync.txt` pointer file locally — but production only starts reading the new sync once that `latest-sync.txt` change is committed, pushed, and merged to main (prod's build/deploy pipeline is what actually fetches from R2 via `fetch-data-from-r2.ts`, keyed off whatever `latest-sync.txt` says on main). So it's safe to run the upload from a feature branch/worktree at any point once local data looks right — the upload itself is inert for prod until the `latest-sync.txt` bump lands on main via a normal PR merge. No need to hold off on uploading just because a PR is still in review.

## PR screenshots: Backblaze B2, not the repo

Don't commit screenshots to the repo (`docs/pr-screenshots/` or anywhere else) — images committed to git stay in the object history forever, even after being deleted in a later commit, so screenshot-heavy PRs become a permanent, un-reclaimable addition to repo/clone size.

Instead:
1. Resize to ~1000px wide (`sips --resampleWidth 1000 <file> --out <file>`), or crop to the part of the page that matters — legible in a PR body, meaningfully smaller than a raw viewport capture.
2. Upload to the public Backblaze B2 bucket named by `B2_BUCKET` via its S3-compatible API (`@aws-sdk/client-s3`, already a dependency), using `B2_KEY_ID`/`B2_APPLICATION_KEY`/`B2_ENDPOINT` from `app/.env.local` — `endpoint: B2_ENDPOINT`, `region` = the `us-east-005`-style segment of that endpoint. Set `ContentType: "image/png"`.
3. Key convention: `pr-<number>-<short-feature-slug>/<NN>-<description>.png` — lead with the actual PR number (durable, collision-proof, and groups a PR's screenshots together).
4. Embed as `https://f005.backblazeb2.com/file/<B2_BUCKET>/<key>` in the PR body. GitHub proxies any public HTTPS image through Camo, so this renders identically to a GitHub-hosted image.
5. If a screenshot needs replacing after a follow-up commit changes the UI, **always upload it under a new key** (e.g. append `-v2`, `-v3`, ...) — never overwrite an existing key (check with `HeadObjectCommand` first). GitHub's Camo image proxy (`camo.githubusercontent.com`), which every embedded image goes through, caches by URL, not content, and doesn't reliably revalidate when the object changes — a PR can keep rendering the old screenshot indefinitely (observed directly when this lived on R2: overwriting `01-map-only.png` in place left the PR showing the stale image well after the object itself had updated). A new key is a URL Camo has never seen, so it's guaranteed to render fresh.
6. Before calling a UI-touching PR done, re-check *every* screenshot already in the body against the current app, not just ones you're actively adding — an older screenshot from an earlier phase of the same PR is exactly as stale as one from a different PR if the UI it shows has since changed.
