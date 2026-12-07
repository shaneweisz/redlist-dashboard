/**
 * publish: put a built sync into app/data/sync and upload it to R2.
 *
 * Refuses a build whose sync.json doesn't say its run passed (publishRefusal).
 * Makes app/data/sync exactly the build's publish/ (removing what the build
 * doesn't have), then uploadSync (upload-data-to-r2.ts) uploads it to a fresh
 * syncs/<timestamp>/ and bumps latest-sync.txt. Production switches only when
 * that change is merged. The narratives and map overlays are siblings of
 * app/data/sync, so they are neither touched nor uploaded.
 *
 * Usage:  npm run sync:publish [-- --no-upload]
 */

import * as fs from "fs";
import * as path from "path";
import { execFileSync } from "child_process";
import { DATA_DIR, loadEnvFiles } from "../lib/utils";
import { PUBLISH_DIR } from "./paths";
import { uploadSync } from "./upload-data-to-r2";
import { syncPath } from "../../src/lib/data/sync-layout";

/** What publish reads of a build's sync.json. */
export interface PublishManifest {
  status?: string;
  fixtures?: { failed?: ({ name: string } | string)[] };
  data_tests?: { passed?: boolean };
}

/**
 * Why a build can't be published, or null when it can. A build is published
 * only if its sync.json says the run that wrote it passed: sync.ts marks the
 * manifest "running" before it builds anything, so a run that stopped part-way
 * (or a manifest from before the status existed) is refused, whatever an
 * earlier run recorded about its checks.
 */
export function publishRefusal(manifest: PublishManifest): string | null {
  if (manifest.fixtures?.failed?.length) {
    return `the build's fixtures failed: ${manifest.fixtures.failed.map((f) => (typeof f === "string" ? f : f.name)).join(", ")}`;
  }
  if (manifest.status === "running") return "the build's last run didn't finish (sync.json says running); run npm run sync again";
  if (manifest.status === "failed") return "the build's last run failed its checks (see sync.log)";
  if (manifest.status !== "passed") return "the build's sync.json records no status; run npm run sync again (-- --from checks reruns only the checks)";
  if (manifest.data_tests?.passed !== true) return "the build's data tests didn't pass (see npm run sync's checks)";
  return null;
}

export async function publish(opts: { upload?: boolean } = {}): Promise<void> {
  if (!fs.existsSync(path.join(PUBLISH_DIR, syncPath("sync.json")))) {
    throw new Error(`publish: no finished build at ${PUBLISH_DIR} (run npm run sync first)`);
  }
  const manifest = JSON.parse(fs.readFileSync(path.join(PUBLISH_DIR, syncPath("sync.json")), "utf-8"));
  const refusal = publishRefusal(manifest);
  if (refusal) throw new Error(`publish: ${refusal}`);

  const appData = path.join(__dirname, "..", "..", "data", "sync");
  if (path.resolve(DATA_DIR) !== path.resolve(appData)) throw new Error("publish: unset PIPELINE_DATA_DIR; publish writes app/data/sync");
  fs.mkdirSync(appData, { recursive: true });
  execFileSync("rsync", ["-a", "--delete", `${PUBLISH_DIR}/`, `${appData}/`], { stdio: "inherit" });
  console.log(`Copied ${PUBLISH_DIR} → ${appData}`);
  if (opts.upload !== false) await uploadSync();
  // The sync's data lives in R2 only; git holds the pointer, and the CoL
  // release and taxon-id configs the sync writes into src/config/.
  console.log(`\nStage the data PR with:\n  git add app/latest-sync.txt app/src/config/`);
}

const isDirectRun = process.argv[1]?.endsWith("sync/publish.ts") || process.argv[1]?.endsWith("sync/publish.js");
if (isDirectRun) {
  loadEnvFiles();
  publish({ upload: !process.argv.includes("--no-upload") }).catch((e) => { console.error(e); process.exit(1); });
}
