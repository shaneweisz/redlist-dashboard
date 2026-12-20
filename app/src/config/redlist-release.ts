/**
 * The IUCN Red List release the dashboard is built on: the one place its
 * version is written. Everything that names the release reads it from here: the
 * sync's default database (scripts/sync/sources/assessments.ts), the Table 1a
 * citation behind the described-species estimates (taxonomy-groups.ts), and the
 * Table 1a totals test (scripts/__tests__/validate-table1a.test.ts), which
 * fails until its numbers are updated to the release named here.
 *
 * Bump it when IUCN publishes: docs/sync.md, "When IUCN publishes a release",
 * lists what else moves with it.
 */
export const REDLIST_RELEASE = "2026-2";

/** The release's Postgres database, as the restored dumps are named: redlist_2026_1. */
export const REDLIST_RELEASE_DATABASE = `redlist_${REDLIST_RELEASE.replace(/-/g, "_")}`;

/**
 * IUCN's Table 1a for the release: species assessed and described, per group.
 * Written out whole: IUCN serves it from a CDN path with a hash in it, so it
 * can't be built from the release. Copy it from the Summary Statistics page
 * (iucnredlist.org/resources/summary-statistics) when bumping the release; a
 * test fails while it still names the last one.
 */
export const REDLIST_TABLE_1A_URL = "https://red-list-assets.ams3.cdn.digitaloceanspaces.com/assets/5fb93307bd386fe1/2026-2_rl_table_1a.pdf";
