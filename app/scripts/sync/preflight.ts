/**
 * preflight: does this machine have what a sync needs? Every check runs, and
 * every problem is listed at once, before the sync empties the build: a run
 * that would fail an hour in on a missing tool or a closed database fails here
 * in seconds, with the whole list (docs/sync.md, "What the sync needs on the
 * machine").
 *
 * Problems stop the sync; warnings don't (a smaller machine is slower, not wrong).
 *
 * Usage:  npm run sync:preflight   (npm run sync runs it first)
 */

import * as fs from "fs";
import * as os from "os";
import { spawnSync } from "child_process";
import { loadEnvFiles } from "../lib/utils";
import { connectRedListDb } from "../lib/redlist-db";
import { CACHE_ROOT } from "./paths";
import { resolveSnapshot } from "./inputs/gbif-snapshot";
import { localOpenAlexWorks } from "./sources/literature";

export interface Preflight { problems: string[]; warnings: string[] }

/** The memory the DuckDB steps are set to use (sql.ts, dbt/profiles.yml). */
const MEMORY_GB = 64;
/** Free space below which the cache's DuckDB spill and a new snapshot reduction may not fit. */
const FREE_GB = 100;

const runs = (cmd: string, args: string[]) => spawnSync(cmd, args, { stdio: "ignore" }).status === 0;

function freeGb(dir: string): number | null {
  try {
    const s = fs.statfsSync(dir);
    return (s.bavail * s.bsize) / 1024 ** 3;
  } catch {
    return null;
  }
}

export async function preflight(opts: { compare?: boolean } = {}): Promise<Preflight> {
  const problems: string[] = [];
  const warnings: string[] = [];

  const missing = ["git", "curl", "unzip", "rsync", "uv", "docker"].filter((t) => !runs("which", [t]));
  if (missing.length) problems.push(`not on the PATH: ${missing.join(", ")}`);
  if (!missing.includes("docker") && !runs("docker", ["info"])) problems.push("Docker isn't running (the matcher runs in a container)");

  try {
    const snap = resolveSnapshot();
    if (!snap.files.length) problems.push(`the GBIF snapshot ${snap.date} has no occurrence files (${snap.dir})`);
  } catch (e) {
    problems.push(`no GBIF snapshot: ${(e as Error).message} (docs/sync.md, "Running it each month", step 1)`);
  }

  if (!localOpenAlexWorks()) problems.push("no OpenAlex release read yet: run npm run sync:openalex once (days)");

  try {
    const db = await connectRedListDb();
    await db.end();
  } catch (e) {
    // A refused connection is an AggregateError with an empty message; its code says what happened.
    const err = e as Error & { code?: string; errors?: (Error & { code?: string })[] };
    const why = err.message || err.code || err.errors?.[0]?.code || err.errors?.[0]?.message || String(e);
    problems.push(`the Red List database: ${why} (DB_* in app/.env.local)`);
  }

  if (opts.compare !== false) {
    const r2 = ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"].filter((k) => !process.env[k]);
    if (r2.length) problems.push(`${r2.join(", ")} unset: the comparison with production reads R2 (or pass --skip-compare)`);
  }

  const memGb = os.totalmem() / 1024 ** 3;
  if (memGb < MEMORY_GB) warnings.push(`${memGb.toFixed(0)} GB of memory; the steps are set for ${MEMORY_GB} GB and will spill to disk`);
  fs.mkdirSync(CACHE_ROOT, { recursive: true });
  const free = freeGb(CACHE_ROOT);
  if (free != null && free < FREE_GB) warnings.push(`${free.toFixed(0)} GB free under ${CACHE_ROOT}; a new snapshot's reduction and DuckDB's spill can need more`);

  return { problems, warnings };
}

/** Throw if anything stops the sync; else the lines to log (sync.ts logs them once sync.log is open). */
export async function assertPreflight(opts: { compare?: boolean } = {}): Promise<string[]> {
  const { problems, warnings } = await preflight(opts);
  if (problems.length) throw new Error(`sync: this machine can't run a sync yet:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  return [...warnings.map((w) => `   preflight warning: ${w}`),
    "   preflight: tools, snapshot, OpenAlex, Red List database and credentials all present"];
}

const isDirectRun = process.argv[1]?.endsWith("sync/preflight.ts");
if (isDirectRun) {
  loadEnvFiles();
  assertPreflight({ compare: !process.argv.includes("--skip-compare") })
    .then((lines) => lines.forEach((l) => console.log(l)))
    .catch((e) => { console.error((e as Error).message); process.exit(1); });
}
