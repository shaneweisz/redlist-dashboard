/**
 * sync: build a full data release from its inputs, then check it.
 *
 * Run monthly, locally, once a new GBIF snapshot is mirrored (docs/sync.md,
 * "Running it each month"). Nothing is uploaded: the build lands in
 * .sync/ at the repo root (working/: what the stages pass on, publish/: what
 * the app reads, review/: what to read before publishing), and `npm run
 * sync:publish` copies publish/ into app/data/sync and uploads it.
 *
 * The sync answers four questions. What species exist (the Catalogue of Life),
 * what IUCN has assessed (the Red List), which CoL species each assessed species
 * is (link), and how many GBIF records each species has (count). Only link and
 * count make judgements; every other stage reshapes data. Read top to bottom,
 * this file is the whole sync: each builder is given the tables it reads, and
 * writes one table, documented at the top of its file. Count and lists are SQL
 * models run by dbt (dbt.ts): there, each model's ref()s are what it reads.
 *
 *   inputs       fetch and cache each input (inputs/), and write the Specialist
 *                Groups' remits from the app's config (sources/specialist-groups.ts)
 *   1 sources    each input as one clean table (sources/)
 *   2 link       which CoL species each assessed species is (link/)
 *   3 count      whose records each GBIF usage's are (dbt/models/count/)
 *   4 lists      what the app reads, joins only (dbt/models/lists/)
 *   5 precomputed  the app's own queries, run ahead of time: the CoL
 *                tables and search indexes in SQL (dbt/models/precomputed/), the
 *                summaries and revisions with the app's code (precomputed/)
 *   6 checks     fixtures and data tests (either stops the sync), then the
 *                comparison with production's sync (checks/)
 *
 * sync.json records every input version and check result, and sync.log
 * everything the run printed; both are published with the data.
 *
 * Usage:  npm run sync [-- --from <stage>] [-- --skip-compare] [-- --baseline <data dir>]
 *   --from lists   reuse the build's earlier tables and run from that stage on
 */

import * as fs from "fs";
import * as path from "path";
import { execFileSync, spawnSync } from "child_process";
import { loadEnvFiles } from "../lib/utils";
import { ensureColInputs, writeColReleasePin } from "./inputs/col";
import { ensureInatNames } from "./inputs/inat-names";
import { resolveSnapshot, ensureSnapshotCounts } from "./inputs/gbif-snapshot";
import { ensureMatcher } from "./inputs/matcher";
import { buildTaxa, demotedCount } from "./sources/taxa";
import { readSourcesReleases, sourcesMismatch, writeSourcesReleases } from "./sources-releases";
import { buildAssessments, REDLIST_DB } from "./sources/assessments";
import { buildOccurrences } from "./sources/occurrences";
import { buildCommonNames } from "./sources/common-names";
import { buildLiteratureMentions, localOpenAlexWorks } from "./sources/literature";
import { ensureBhlMentions } from "./inputs/bhl";
import { listOpenAlexWorks } from "./inputs/openalex-snapshot";
import { buildRankAliases } from "./sources/rank-aliases";
import { readSpecialistGroupSeeds } from "../lib/specialist-group-seeds";
import { rulesHash as SEEDS_JSON_HASH } from "../../src/config/specialist-groups.seeds.json";
import { buildRegionalAssessed } from "./precomputed/regional-assessed";
import { askMatcher } from "./link/matches";
import { buildLink } from "./link/assessment-link";
import { buildListSpecies, describedListsMismatch } from "./link/list-species";
import { mddList } from "./link/lists/mdd";
import { writeListChecklist } from "./link/lists/named";
import { reptileDbList } from "./link/lists/reptiledb";
import { writeWcvpChecklist } from "./link/lists/wcvp";
import { ensureMddInputs } from "./inputs/mdd";
import { ensureReptileDbInputs } from "./inputs/reptiledb";
import { ensureWcvpInputs } from "./inputs/wcvp";
import { ensureBirdlifeInputs } from "./inputs/birdlife";
import { runDbt, exportDbtTables } from "./dbt";
import { assertPreflight } from "./preflight";
import { buildColRevisions } from "./precomputed/col-revisions";
import { buildColSources } from "./precomputed/col-sources";
import { buildSummaries } from "./precomputed/summaries";
import { buildColTaxonIds } from "./precomputed/col-taxon-ids";
import { observe, mismatches, buildVersions, failureKind, rulesInBuild, uncoveredRules } from "./checks/check-fixtures";
import { specialistGroupMismatches } from "./checks/specialist-groups";
import { MATCHING_CASES } from "./checks/fixtures/matching";
import { buildReviewLinks } from "./checks/review-links";
import { compare } from "./checks/compare";
import { ensureBaseline, prodSync } from "./checks/baseline";
import { BUILD_DIR, PUBLISH_DIR, REVIEW_DIR, WORKING_DIR, dbtDir, tables, parquet } from "./paths";
import { lit, openDuckDB, rows } from "./sql";
import { DESCRIBED_LISTS, listOfKind } from "../../src/config/described-lists";

const APP = path.join(__dirname, "..", "..");
const STAGES = ["sources", "link", "count", "lists", "precomputed", "checks"] as const;
type Stage = (typeof STAGES)[number];

/** Tests that read a sync's output (see the checks stage), and the files they read. */
const DATA_TESTS = ["scripts/__tests__/validate-table1a.test.ts", "src/config/__tests__/taxonomy-tree.test.ts", "src/lib/__tests__/countries.test.ts",
  "src/lib/__tests__/col-revisions-data.test.ts"];

export async function sync(opts: { from?: Stage; skipCompare?: boolean; baseline?: string } = {}): Promise<void> {
  const T = tables();
  const from = STAGES.indexOf(opts.from ?? "sources");
  if (from < 0) throw new Error(`sync: --from takes one of ${STAGES.join(", ")}`);
  const runs = (stage: Stage) => STAGES.indexOf(stage) >= from;
  // Before the build is emptied: everything the run needs, every problem at once.
  const preflightLines = await assertPreflight({ compare: !opts.skipCompare });

  // A full run starts the build empty. publish/ is exactly what gets uploaded,
  // so a file only an older version wrote would otherwise be published with every
  // sync after it; a stale table in working/ looks like a real one to anyone
  // tracing a species; and a stale report in review/ would be read as this run's.
  // Downloads and the matcher's answers live in ~/.cache.
  if (from === 0) for (const dir of [WORKING_DIR, PUBLISH_DIR, REVIEW_DIR]) fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(T.syncLog), { recursive: true });
  teeOutput(T.syncLog);
  for (const line of preflightLines) console.log(line);
  const manifest: Record<string, unknown> = { built_at: new Date().toISOString(), commit: git("rev-parse", "HEAD"),
    dirty: git("status", "--porcelain", "--", "scripts", "src").length > 0, ...(from > 0 ? { from: opts.from } : {}) };
  console.log(`sync ${manifest.built_at} at ${String(manifest.commit).slice(0, 8)}${manifest.dirty ? " (uncommitted changes)" : ""}`);
  // Before anything is built: a run that stops part-way must not leave an earlier
  // run's passing sync.json beside its half-rewritten files (--from keeps publish/).
  // publish.ts uploads only a manifest whose status is "passed".
  writeManifest(T.syncJson, manifest, "running");

  let done = step("inputs");
  const col = await ensureColInputs();
  // INAT_NAMES pins a month already cached (e.g. 2026-11), as BHL_EXPORT pins BHL's export.
  const inat = await ensureInatNames(process.env.INAT_NAMES || undefined);
  const snapshot = await ensureSnapshotCounts(resolveSnapshot());
  const matcher = await ensureMatcher(col.xr, col.nameUsage);
  // The described lists other than CoL's (src/config/described-lists.ts): MDD's and the Reptile Database's pinned releases.
  const mdd = await ensureMddInputs();
  const reptiledb = await ensureReptileDbInputs();
  const wcvp = await ensureWcvpInputs();
  // The Red List's birds: BirdLife's checklist, for the subspecies it files under each (saved by hand).
  const birdlife = await ensureBirdlifeInputs();
  // Literature: BHL's monthly export (downloaded if missing), and the OpenAlex
  // works already read in full, never a new release (npm run sync:openalex).
  const bhl = await ensureBhlMentions();
  const openalex = localOpenAlexWorks();
  if (!openalex) throw new Error("sync: no OpenAlex release read yet. Run npm run sync:openalex once (it builds the CoL taxa it needs; days, bandwidth-bound), then sync again");
  // OpenAlex publishes a release quarterly: say when a newer one is waiting to be read.
  const newestOpenAlex = await listOpenAlexWorks().then((r) => r.release).catch(() => null);
  if (newestOpenAlex && newestOpenAlex > openalex.release) {
    console.log(`   OpenAlex ${newestOpenAlex} is out; this sync counts ${openalex.release}. Read it with npm run sync:openalex (days).`);
  }
  // bhl_export is the cache folder BHL_EXPORT takes (npm run sync:pins).
  manifest.literature = { openalex: openalex.release, openalex_newest: newestOpenAlex, bhl: bhl.month,
    bhl_export: bhl.folder };
  manifest.col = { xr: col.xr, checklist: col.checklist };
  manifest.gbif = { snapshot: snapshot.snapshot, citation: snapshot.citation, sourceRows: snapshot.sourceRows };
  manifest.inat = path.basename(path.dirname(inat.species));
  if (mdd) manifest.mdd = { version: mdd.version, doi: mdd.doi };
  if (reptiledb) manifest.reptiledb = { version: reptiledb.version, synonyms: reptiledb.synonymsVersion };
  if (wcvp) manifest.wcvp = { issued: wcvp.issued };
  if (birdlife) manifest.birdlife = { version: birdlife.version };
  const releases = { xr: col.xr.key, checklist: col.checklist.key, snapshot: snapshot.snapshot, openalex: openalex.release, bhl: bhl.version };
  if (from > 0) {
    const why = sourcesMismatch(readSourcesReleases(T.sourcesReleases), releases);
    if (why) throw new Error(`sync: --from ${opts.from} would reuse tables built from other releases (${why}). ` +
      `Run from sources, or pin the build's XR (COL_XR_DATASET).`);
  }
  // The described lists (an MDD release, a group's list) are read at the link stage.
  if (!runs("link")) {
    const why = await describedListsMismatch(T.describedLists);
    if (why) throw new Error(`sync: --from ${opts.from} would reuse species built from other described lists (${why}). Run from link.`);
  }
  // The rank aliases come from the app's code, not the data, so they are written
  // every run, as dbt reads the remit seeds every run it builds: an edited remit
  // takes effect from any stage up to precomputed. sync.json records the rules the
  // build's lists were made from (the deploy build checks it); --from checks
  // reuses those lists, so it refuses rules they weren't made from.
  await buildRankAliases(T.rankAliases);
  const seeds = readSpecialistGroupSeeds();
  if (seeds.rulesHash !== SEEDS_JSON_HASH) {
    throw new Error("sync: src/config/specialist-groups.seeds.json is behind the Specialist Group seeds; run `npm run seeds:json`");
  }
  const rulesFile = path.join(dbtDir(BUILD_DIR), "specialist-group-rules.txt");
  if (!runs("precomputed")) {
    const built = fs.existsSync(rulesFile) ? fs.readFileSync(rulesFile, "utf-8").trim() : "(not recorded)";
    if (built !== seeds.rulesHash) {
      throw new Error(`sync: the build's lists were made from Specialist Group rules ${built}, the seeds are ${seeds.rulesHash}; run from precomputed`);
    }
  }
  manifest.specialist_group_rules = seeds.rulesHash;
  done();

  if (runs("sources")) {
    done = step("1 sources");
    await buildTaxa(col, T.taxa);
    // Against the curated release its XR was built from, nothing is demoted, and
    // the link stage doesn't handle a demotion. One appearing means CoL changed
    // how it builds an XR: stop rather than count it wrongly.
    const demoted = await demotedCount(T.taxa);
    if (demoted > 0) {
      throw new Error(`sync: ${col.checklist.alias} demotes ${demoted.toLocaleString()} ${col.xr.alias} species; ` +
        `the curated release the XR was built from should demote none`);
    }
    await buildAssessments(T.assessments);
    // The same table from regional assessments (Europe, Mediterranean, …), for the region scope.
    await buildAssessments(T.regionalAssessments, "regional");
    await buildOccurrences({ snapshotCounts: snapshot.dir, sourceRows: snapshot.sourceRows, taxa: T.taxa },
      { occurrences: T.occurrences, occurrenceCountries: T.occurrenceCountries });
    await buildCommonNames({ colVernacularNames: col.vernacularNames, taxa: T.taxa, inatNames: inat.species, inatHigherNames: inat.higher }, T.commonNames);
    const mentions = await buildLiteratureMentions({ taxa: T.taxa, openalex, bhlMentions: bhl.mentions }, T.literatureMentions);
    console.log(`   literature: ${mentions.openalex.toLocaleString()} OpenAlex mentions (${openalex.release}), ${mentions.bhl.toLocaleString()} BHL (${bhl.month})`);
    writeSourcesReleases(T.sourcesReleases, releases);
    done();
  }

  if (runs("link")) {
    done = step("2 link");
    const asked = await askMatcher({ assessments: T.assessments, matcher }, T.matches);
    console.log(`   ${asked.asked.toLocaleString()} names asked, ${asked.cached.toLocaleString()} from cache (matching-ws ${matcher.version}, XR ${matcher.datasetKey})`);
    // The CoL species a list files under each assessed species, as checklist names, so the link counts them for it.
    const groupsOf = (kind: string) => Object.entries(DESCRIBED_LISTS).filter(([, l]) => l.kind === kind).map(([g]) => g);
    const mddGroups = groupsOf("mdd");
    const mddNames = mdd && mddGroups.length
      ? { name: "MDD", names: T.mddChecklist, n: await writeListChecklist(mddList(mdd), mddGroups, { assessments: T.assessments, taxa: T.taxa }, T.mddChecklist) } : null;
    if (mddNames) console.log(`   MDD files ${mddNames.n.toLocaleString()} other CoL species under an assessed mammal`);
    const reptileGroups = groupsOf("reptiledb");
    const reptileNames = reptiledb && reptileGroups.length
      ? { name: "the Reptile Database", names: T.reptiledbChecklist, n: await writeListChecklist(reptileDbList(reptiledb), reptileGroups, { assessments: T.assessments, taxa: T.taxa }, T.reptiledbChecklist) } : null;
    if (reptileNames) console.log(`   The Reptile Database files ${reptileNames.n.toLocaleString()} other CoL species under an assessed reptile`);
    const wcvpGroups = Object.entries(DESCRIBED_LISTS).filter(([, l]) => l.kind === "wcvp").map(([g]) => g);
    const wcvpNames = wcvp && wcvpGroups.length
      ? { name: "WCVP", names: T.wcvpChecklist, n: await writeWcvpChecklist(wcvp, wcvpGroups, { assessments: T.assessments, taxa: T.taxa }, T.wcvpChecklist) } : null;
    if (wcvpNames) console.log(`   WCVP files ${wcvpNames.n.toLocaleString()} other CoL species under an assessed plant`);
    await buildLink({ taxa: T.taxa, assessments: T.assessments, matches: T.matches, occurrences: T.occurrences, checklists: [birdlife, mddNames, reptileNames, wcvpNames] }, { link: T.link });
    // The groups whose described list isn't CoL's: their species, matched to the
    // Red List directly and to CoL for GBIF records (docs/specs/described-lists.md).
    const lists = await buildListSpecies({ mdd, reptiledb, molluscabase: listOfKind("molluscabase"), wcvp, checklist: birdlife, assessments: T.assessments, taxa: T.taxa, link: T.link },
      { listSpecies: T.listSpecies, listMatches: T.listMatches, listSynonyms: T.listSynonyms, describedLists: T.describedLists, review: T.listReview, nativeCountries: T.listNativeCountries });
    manifest.described_lists = lists;
    done();
  }

  if (runs("precomputed")) {
    // Count, lists and the precomputed stage's SQL tables are dbt models: `dbt
    // build` runs them in dependency order and tests them, then their tables are
    // written out as files. All of it runs from any of those stages: it takes
    // seconds, and each model reads the ones before it.
    done = step("3 count, 4 lists, 5 precomputed SQL (dbt)");
    runDbt({ buildDir: BUILD_DIR, today: new Date().toISOString().slice(0, 10) });
    fs.writeFileSync(rulesFile, `${seeds.rulesHash}\n`);
    await exportDbtTables(T, BUILD_DIR);
    // assessed.parquet's columns for each region, from the global rows it reuses.
    await buildRegionalAssessed({ regionalAssessments: T.regionalAssessments, assessed: T.assessed }, { assessed: T.regionalAssessed, history: T.regionalHistory });
    done();
  }

  if (runs("precomputed")) {
    // What dbt can't do: the app's own breakdown and revision logic, run ahead of
    // time with the app's code so a precomputed number matches its live one.
    done = step("5 precomputed (app code)");
    await buildColRevisions({ splitCandidates: T.splitCandidates, species: T.species, link: T.appLink, appTaxa: T.appTaxa }, T.colRevisions);
    await buildSummaries({ assessed: T.assessed, ne: T.ne, species: T.species, link: T.appLink,
      specialistGroupSpecies: T.specialistGroupSpecies },
      { taxaSummary: T.taxaSummary, countryStats: T.countryStats, realmStats: T.realmStats, realmSummary: T.realmSummary, table1aChildren: T.table1aChildren, sscChildren: T.sscChildren });
    // Into the repo, not the sync: the app's client code imports these at build time.
    await buildColTaxonIds({ appTaxa: T.appTaxa });
    await buildColSources({ species: T.species, sources: col.baseSources, checklist: col.checklist.alias });
    writeColReleasePin(col.xr, col.checklist);
    done();
  }

  done = step("6 checks");
  Object.assign(manifest, await describeBuild(T, matcher));
  // Every link with its names, versions and evidence, for a person to review.
  const reviewed = await buildReviewLinks(T, { redlist: REDLIST_DB.replace(/^redlist_/, "").replace(/_/g, "-"), colXr: col.xr.alias });
  console.log(`   ${reviewed.toLocaleString()} links written, with names, for reading (${T.reviewLinks})`);
  const conn = await openDuckDB();
  const obs = await observe(conn, PUBLISH_DIR, MATCHING_CASES, T.assessments);
  const failed = MATCHING_CASES.filter((c) => mismatches(c, obs.get(c.name)!).length > 0);
  // Each case says which releases it last passed on: a failure on those is a regression, one on newer ones may be the data moving.
  const versions = buildVersions(manifest as Parameters<typeof buildVersions>[0]);
  manifest.fixtures = { cases: MATCHING_CASES.length, failed: failed.map((c) => ({ name: c.name, kind: failureKind(c, versions) })) };
  if (failed.length > 0) {
    writeManifest(T.syncJson, manifest, "failed");
    throw new Error(`sync: ${failed.length} matching fixtures fail:\n  ${failed.map((c) => `${c.name}: ${mismatches(c, obs.get(c.name)!).join("; ")}\n    ${failureKind(c, versions)}`).join("\n  ")}`);
  }
  // Every rule the link applied needs a named case to read it by.
  const uncovered = uncoveredRules(MATCHING_CASES, await rulesInBuild(conn, PUBLISH_DIR));
  if (uncovered.length > 0) {
    writeManifest(T.syncJson, manifest, "failed");
    throw new Error(`sync: link rules with no matching fixture (add a species to fixtures/matching.ts):\n  ${uncovered.join("\n  ")}`);
  }
  const groupMismatches = await specialistGroupMismatches(conn, T);
  manifest.specialist_groups = { mismatches: groupMismatches };
  if (groupMismatches.length > 0) {
    writeManifest(T.syncJson, manifest, "failed");
    throw new Error(`sync: specialist_group_species disagrees with taxonomy-sql.ts's remits:\n  ${groupMismatches.join("\n  ")}`);
  }
  console.log("   specialist_group_species agrees with taxonomy-sql.ts's remits for every Specialist Group");
  // The tests that check a sync's output against the code (Table 1a totals, the
  // taxonomy tree's summaries, country names). CI has no data and skips them, so
  // this is where they run. The files they read are checked first: a missing one
  // would skip its test, not fail it.
  for (const f of [T.taxaSummary, T.table1aChildren, T.sscChildren, T.countryStats, T.realmStats, T.realmSummary, T.colRevisions]) {
    if (!fs.existsSync(f)) throw new Error(`sync: ${f} was not built`);
  }
  // Piped rather than inherited, so the tests' output reaches sync.log too.
  const tests = spawnSync("npx", ["vitest", "run", ...DATA_TESTS], {
    cwd: APP, encoding: "utf-8", env: { ...process.env, PIPELINE_DATA_DIR: PUBLISH_DIR, FORCE_COLOR: "0" } });
  process.stdout.write(tests.stdout ?? "");
  process.stderr.write(tests.stderr ?? "");
  manifest.data_tests = { files: DATA_TESTS, passed: tests.status === 0 };
  if (tests.status !== 0) {
    writeManifest(T.syncJson, manifest, "failed");
    throw new Error("sync: the data tests fail against this build (output above)");
  }
  if (!opts.skipCompare) {
    const baseline = opts.baseline ? path.resolve(opts.baseline) : await ensureBaseline(prodSync());
    const summary = await compare({ baseline, candidate: PUBLISH_DIR, out: T.compare, candidateSnapshot: snapshot.snapshot });
    manifest.compare = { baseline: path.basename(baseline), report: path.join(T.compare, "report.md"), ...summary };
    console.log(`   ${summary.total.toLocaleString()} differences against ${path.basename(baseline)}, ` +
      `${summary.unexplained.toLocaleString()} unexplained — ${path.join(T.compare, "report.md")}`);
  }
  done();

  writeManifest(T.syncJson, manifest, "passed");
  console.log(`\nBuilt ${PUBLISH_DIR}. Review the report, then: npm run sync:publish`);
}

/** What sync.json records about the Red List and the link, read from the built tables. */
async function describeBuild(T: ReturnType<typeof tables>, matcher: { version: string; datasetKey: string }): Promise<Record<string, unknown>> {
  const conn = await openDuckDB();
  const [rl] = await rows<{ species: number; newest: string }>(conn, `SELECT count(*) FILTER (is_latest)::INT AS species, max(year_published) AS newest
    FROM ${parquet(T.assessments)}`);
  // How each species' records were found (docs/specs/matching.md): by basis, step and doubt.
  const tally = async (sql: string) => Object.fromEntries((await rows<{ k: string; n: number }>(conn, sql)).map((r) => [r.k, r.n]));
  const link = parquet(T.link);
  const byBasis = await tally(`SELECT coalesce(basis, 'none') AS k, count(*)::INT AS n FROM ${link} WHERE role = 'primary' GROUP BY 1 ORDER BY 2 DESC`);
  const steps = await tally(`SELECT step::VARCHAR AS k, count(*)::INT AS n FROM ${link} WHERE role = 'primary' GROUP BY 1 ORDER BY 1`);
  const doubts = await tally(`SELECT d AS k, count(*)::INT AS n FROM (SELECT unnest(string_split(doubts, ';')) AS d FROM ${link} WHERE role = 'primary') GROUP BY 1 ORDER BY 2 DESC`);
  // Occurrences counted for no one: filed outside the release's species.
  const [unowned] = await rows<{ n: number }>(conn, `SELECT coalesce(sum(o.n), 0)::BIGINT AS n FROM ${parquet(T.occurrences)} o
    ANTI JOIN ${parquet(T.usageOwner)} w ON w.usage_key = o.usage_key`);
  // Every described species is counted whole by an assessed species or keeps its
  // own record (it is on the NE list): none may count for no one. A list's
  // species split off an assessment shows the records that assessment counts
  // through its split-into row (lists/ne.sql).
  const hidden = await rows<{ name: string }>(conn, `SELECT s.scientific_name AS name FROM ${parquet(T.species)} s
    WHERE s.awaiting AND s.col_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM ${parquet(T.usageOwner)} w WHERE w.usage_key = s.col_id AND w.col_id = s.col_id)
      AND NOT (s.list <> 'col' AND EXISTS (SELECT 1 FROM ${parquet(T.link)} l WHERE l.col_species_id = s.col_id AND l.relation = 'split into'))
    ORDER BY 1`);
  if (hidden.length > 0) throw new Error(`sync: ${hidden.length} described species are neither counted whole nor own their record: ${hidden.slice(0, 5).map((h) => h.name).join(", ")}`);
  // A group with its own list leaves out the CoL species the list doesn't hold
  // (birds BirdLife lumps, mammals MDD lumps, molluscs MolluscaBase rejects):
  // their records count for no one. Say how many (docs/specs/described-lists.md);
  // domestic forms and humans, left out in every group, aren't counted here.
  const listGroups = Object.keys(DESCRIBED_LISTS);
  const listUncounted = listGroups.length === 0 ? [] : await rows<{ g: string; species: number; records: bigint }>(conn, `
    SELECT t.taxon_group AS g, count(DISTINCT w.col_id)::INT AS species, sum(o.n)::BIGINT AS records
    FROM ${parquet(T.occurrences)} o JOIN ${parquet(T.usageOwner)} w ON w.usage_key = o.usage_key
    JOIN ${parquet(T.taxa)} t ON t.col_id = w.col_id
    WHERE t.taxon_group IN (${listGroups.map(lit).join(", ")})
      AND t.rank = 'species' AND t.status = 'accepted' AND NOT t.demoted AND t.in_base AND t.extinct IS NOT TRUE AND t.ne_excluded IS NULL
      AND w.col_id NOT IN (SELECT col_id FROM ${parquet(T.species)} WHERE awaiting AND col_id IS NOT NULL)
      -- … nor one the list files under a species awaiting assessment, which counts it (lists/ne).
      AND w.col_id NOT IN (SELECT unnest(string_split(l.also_col_ids, ';')) FROM ${parquet(T.listSpecies)} l
                           JOIN ${parquet(T.species)} s USING (row_key) WHERE l.also_col_ids IS NOT NULL AND s.awaiting)
    GROUP BY 1 ORDER BY 1`);
  for (const u of listUncounted) {
    console.log(`   ${u.g}: ${Number(u.records).toLocaleString()} GBIF records of ${u.species.toLocaleString()} CoL species its described list doesn't hold count for no one`);
  }
  return {
    redlist: { database: REDLIST_DB, assessed_species: rl.species, newest_published: rl.newest },
    matching: { matcher: matcher.version, xr: matcher.datasetKey, gbif_matcher: await gbifMatcherSha(), by_basis: byBasis, steps, doubts,
      unowned: Number(unowned.n),
      list_uncounted: Object.fromEntries(listUncounted.map((u) => [u.g, { species: u.species, records: Number(u.records) }])) },
  };
}

/** GBIF's live matcher commit (recorded, not checked), or "unknown". */
async function gbifMatcherSha(): Promise<string> {
  try {
    const res = await fetch("https://api.gbif.org/v2/species/match/metadata?checklistKey=xcol", { signal: AbortSignal.timeout(15_000) });
    const body = res.ok ? await res.json() as { buildInfo?: { sha?: string } } : null;
    return body?.buildInfo?.sha ?? "unknown";
  } catch { return "unknown"; }
}

/**
 * Write sync.json with the run's status: "running" from its first moment,
 * "failed" where a check stops it, "passed" only once every check has.
 */
function writeManifest(file: string, manifest: Record<string, unknown>, status: "running" | "failed" | "passed"): void {
  manifest.status = status;
  fs.writeFileSync(file, JSON.stringify(manifest, null, 2) + "\n");
}

function step(name: string): () => void {
  const start = Date.now();
  console.log(`\n── ${name}`);
  return () => console.log(`   ${name}: ${((Date.now() - start) / 1000).toFixed(0)} s`);
}

/**
 * Copy everything the sync prints into `file` as well as the terminal. It is
 * opened in publish/, so the log is published with the sync (sync.log beside
 * sync.json): each release carries the record of how it was built.
 */
function teeOutput(file: string): void {
  for (const stream of [process.stdout, process.stderr]) {
    const write = stream.write.bind(stream) as (chunk: string | Uint8Array, ...rest: unknown[]) => boolean;
    stream.write = ((chunk: string | Uint8Array, ...rest: unknown[]) => {
      // The file gets plain text; the terminal keeps its colours.
      const text = typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf-8");
      fs.appendFileSync(file, text.replace(/\x1b\[[0-9;]*m/g, ""));
      return write(chunk, ...rest);
    }) as typeof stream.write;
  }
}

function git(...args: string[]): string {
  return execFileSync("git", args, { cwd: APP, encoding: "utf-8" }).trim();
}

const isDirectRun = process.argv[1]?.endsWith("sync/sync.ts") || process.argv[1]?.endsWith("sync/sync.js");
if (isDirectRun) {
  loadEnvFiles();
  const arg = (flag: string) => { const i = process.argv.indexOf(flag); return i >= 0 ? process.argv[i + 1] : undefined; };
  fs.mkdirSync(BUILD_DIR, { recursive: true });
  sync({ from: arg("--from") as Stage | undefined, skipCompare: process.argv.includes("--skip-compare"), baseline: arg("--baseline") })
    .catch((e) => { console.error(e); process.exit(1); });
}
