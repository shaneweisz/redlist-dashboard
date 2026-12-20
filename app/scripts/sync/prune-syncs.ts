/**
 * prune-syncs: delete old syncs from the dashboard-data R2 bucket, keeping the
 * ones that matter.
 *
 * Every upload is a new syncs/<timestamp>/ of about 0.7 GB, and trial uploads
 * that never went live sit beside the ones that did, so the bucket only grows.
 * This keeps:
 *
 *   - the sync main's latest-sync.txt names
 *   - a sync a remote branch names that main never did (a data PR's upload)
 *   - every sync newer than 30 days (the bucket's lock refuses to delete those
 *     anyway)
 *   - a sync that was live on main within the last 30 days: an earlier
 *     deployment reads its own sync from R2, so these are what a rollback in
 *     Vercel, or reverting a recent data PR, still needs
 *   - the last sync of each month that was live: the monthly history
 *
 * and deletes the rest. "Live" comes from the history of app/latest-sync.txt
 * on origin/main, which this fetches first: the syncs main itself named, not
 * the ones a pull request went through on its way there.
 *
 * Prints the plan and deletes nothing unless --delete is given. Deleting can't
 * be undone, and reverting a data PR to a deleted sync fails its build.
 *
 * Needs R2_ACCOUNT_ID, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY, with write
 * access for --delete (and R2_DATA_BUCKET_NAME, default dashboard-data).
 *
 * Usage:  npm run prune-syncs               the plan
 *         npm run prune-syncs -- --delete   carry it out
 */

import { execFileSync } from "node:child_process";
import path from "node:path";
import { DeleteObjectsCommand, ListObjectsV2Command, type S3Client } from "@aws-sdk/client-s3";
import { loadEnvFiles } from "../lib/utils";
import { r2Client, dataBucket } from "../lib/r2";

const REPO_DIR = path.join(__dirname, "..", "..", "..");
const POINTER = "app/latest-sync.txt";
const SYNC_NAME = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z$/;

/** One sync in the bucket. */
export interface StoredSync {
  name: string;
  bytes: number;
  objects: number;
}

/** A stretch of days a sync was the one main named; until is null while it still is. */
export interface LivePeriod {
  sync: string;
  from: string; // YYYY-MM-DD
  until: string | null;
}

export interface PruneDecision extends StoredSync {
  keep: boolean;
  reason: string;
}

/** The day a sync was uploaded, from its name (2026-11-04T16-18-27Z). */
function dayOf(sync: string): string {
  return sync.slice(0, 10);
}

function daysBefore(day: string, days: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

/**
 * Which stored syncs to keep and which to delete (the rules in the file
 * header, first match wins).
 *
 * @param branchSyncs a sync a remote branch names → that branch
 * @param today YYYY-MM-DD
 */
export function planPrune(
  stored: StoredSync[],
  live: LivePeriod[],
  branchSyncs: Map<string, string>,
  today: string,
  recentDays = 30,
): PruneDecision[] {
  const cutoff = daysBefore(today, recentDays);
  const current = new Set(live.filter((p) => p.until === null).map((p) => p.sync));
  const lastLive = new Map<string, string>(); // sync → the last day it was live
  for (const p of live) {
    if (p.until === null) continue;
    if ((lastLive.get(p.sync) ?? "") < p.until) lastLive.set(p.sync, p.until);
  }
  const everLive = new Set(live.map((p) => p.sync));
  const lastOfMonth = new Map<string, string>(); // YYYY-MM → its last sync that was live
  for (const s of stored) {
    if (!everLive.has(s.name)) continue;
    const month = s.name.slice(0, 7);
    if ((lastOfMonth.get(month) ?? "") < s.name) lastOfMonth.set(month, s.name);
  }

  return [...stored]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((s) => {
      const keep = (reason: string): PruneDecision => ({ ...s, keep: true, reason });
      const drop = (reason: string): PruneDecision => ({ ...s, keep: false, reason });
      // A folder that isn't named like a sync is not this script's to judge.
      if (!SYNC_NAME.test(s.name)) return keep("not a sync name");
      if (current.has(s.name)) return keep("live on main");
      const branch = branchSyncs.get(s.name);
      if (branch && !everLive.has(s.name)) return keep(`named by branch ${branch}`);
      if (dayOf(s.name) > cutoff) return keep(`newer than ${recentDays} days`);
      const until = lastLive.get(s.name);
      if (until && until > cutoff) return keep(`live until ${until}`);
      if (lastOfMonth.get(s.name.slice(0, 7)) === s.name) return keep(`last live sync of ${s.name.slice(0, 7)}`);
      return drop(until ? `live until ${until}` : "never live");
    });
}

function git(...args: string[]): string {
  return execFileSync("git", args, { cwd: REPO_DIR, encoding: "utf-8", maxBuffer: 64 * 1024 * 1024 }).trim();
}

function pointerAt(ref: string): string | null {
  try {
    return execFileSync("git", ["show", `${ref}:${POINTER}`], { cwd: REPO_DIR, encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"] }).trim() || null;
  } catch {
    return null; // the ref has no latest-sync.txt
  }
}

/** Every period a sync was live, from the commits that changed latest-sync.txt on origin/main. */
export function livePeriods(): LivePeriod[] {
  const commits = git("log", "origin/main", "--first-parent", "--reverse", "--format=%H %cs", "--", POINTER)
    .split("\n")
    .filter(Boolean)
    .map((l) => ({ sha: l.split(" ")[0], day: l.split(" ")[1] }));
  const periods: LivePeriod[] = [];
  for (const c of commits) {
    const sync = pointerAt(c.sha);
    const last = periods[periods.length - 1];
    if (!sync || last?.sync === sync) continue;
    if (last) last.until = c.day;
    periods.push({ sync, from: c.day, until: null });
  }
  return periods;
}

/** The sync each remote branch names. */
function remoteBranchSyncs(): Map<string, string> {
  const out = new Map<string, string>();
  for (const ref of git("for-each-ref", "--format=%(refname:short)", "refs/remotes/origin").split("\n")) {
    if (!ref || ref === "origin/HEAD" || ref === "origin/main" || ref === "origin") continue;
    const sync = pointerAt(ref);
    if (sync && !out.has(sync)) out.set(sync, ref.replace(/^origin\//, ""));
  }
  return out;
}

async function listSyncs(client: S3Client, bucket: string): Promise<{ stored: StoredSync[]; keys: Map<string, string[]> }> {
  const bySync = new Map<string, StoredSync>();
  const keys = new Map<string, string[]>();
  let token: string | undefined;
  do {
    const r = await client.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: "syncs/", ContinuationToken: token }));
    for (const o of r.Contents ?? []) {
      if (!o.Key) continue;
      const name = o.Key.split("/")[1];
      const s = bySync.get(name) ?? { name, bytes: 0, objects: 0 };
      s.bytes += o.Size ?? 0;
      s.objects++;
      bySync.set(name, s);
      keys.set(name, [...(keys.get(name) ?? []), o.Key]);
    }
    token = r.IsTruncated ? r.NextContinuationToken : undefined;
  } while (token);
  return { stored: [...bySync.values()], keys };
}

const gb = (bytes: number): string => `${(bytes / 1e9).toFixed(2)} GB`;

async function main(): Promise<void> {
  loadEnvFiles();
  const doDelete = process.argv.includes("--delete");
  git("fetch", "--quiet", "--prune", "origin");
  const live = livePeriods();
  if (!live.some((p) => p.until === null)) throw new Error(`prune-syncs: can't read ${POINTER} on origin/main`);

  const client = r2Client();
  const bucket = dataBucket();
  const { stored, keys } = await listSyncs(client, bucket);
  const today = new Date().toISOString().slice(0, 10);
  const plan = planPrune(stored, live, remoteBranchSyncs(), today);

  for (const d of plan) console.log(`${d.keep ? "keep  " : "DELETE"}  ${d.name}  ${gb(d.bytes).padStart(8)}  ${d.reason}`);
  const kept = plan.filter((d) => d.keep);
  const gone = plan.filter((d) => !d.keep);
  const sum = (ds: PruneDecision[]): number => ds.reduce((a, d) => a + d.bytes, 0);
  console.log(`\nkeep   ${String(kept.length).padStart(4)} syncs  ${gb(sum(kept))}`);
  console.log(`delete ${String(gone.length).padStart(4)} syncs  ${gb(sum(gone))}`);

  if (!doDelete) {
    console.log("\nNothing deleted. Run with --delete to carry this out; it can't be undone.");
    return;
  }
  let failed = 0;
  for (const d of gone) {
    const all = keys.get(d.name) ?? [];
    for (let i = 0; i < all.length; i += 1000) {
      const r = await client.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: all.slice(i, i + 1000).map((Key) => ({ Key })), Quiet: true } }));
      for (const e of r.Errors ?? []) {
        failed++;
        if (failed <= 10) console.error(`  not deleted: ${e.Key} (${e.Code})`);
      }
    }
    console.log(`deleted  ${d.name}`);
  }
  if (failed) throw new Error(`prune-syncs: ${failed} objects were not deleted (the bucket's lock refuses objects newer than its retention period)`);
}

const isDirectRun = process.argv[1]?.endsWith("sync/prune-syncs.ts") || process.argv[1]?.endsWith("sync/prune-syncs.js");
if (isDirectRun) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
