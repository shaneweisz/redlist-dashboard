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
export const REDLIST_RELEASE = "2026-1";

/** The release's Postgres database, as the restored dumps are named: redlist_2026_1. */
export const REDLIST_RELEASE_DATABASE = `redlist_${REDLIST_RELEASE.replace(/-/g, "_")}`;

/** IUCN's Table 1a for the release: species assessed and described, per group. */
export const REDLIST_TABLE_1A_URL = `https://nc.iucnredlist.org/redlist/content/attachment_files/${REDLIST_RELEASE}_RL_Table1a.pdf`;
