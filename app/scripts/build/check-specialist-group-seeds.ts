/**
 * check-specialist-group-seeds: refuse to build against a sync made from other
 * Specialist Group remits than the repo's.
 *
 * The app describes each group's remit from the seeds in the repo
 * (src/config/specialist-groups.seeds.json); the counts and lists come from the
 * sync, which recorded the remits it applied in sync.json. A remit edit merged
 * without a resync would show one remit and count another, so the build stops
 * until latest-sync.txt names a sync of the same rules. A sync from before the
 * record existed only warns.
 *
 * Usage: npx tsx scripts/build/check-specialist-group-seeds.ts   (after fetch-data-from-r2)
 */
import fs from "node:fs";
import path from "node:path";
import { rulesHash } from "../../src/config/specialist-groups.seeds.json";

const syncJson = path.join(__dirname, "..", "..", "data", "sync", "sync.json");
const synced = (JSON.parse(fs.readFileSync(syncJson, "utf-8")) as { specialist_group_rules?: string }).specialist_group_rules;

if (synced === undefined) {
  console.warn("check-specialist-group-seeds: this sync predates its record of the Specialist Group rules; not checked");
} else if (synced !== rulesHash) {
  console.error(`check-specialist-group-seeds: the sync applied Specialist Group rules ${synced}, the repo has ${rulesHash}.\n` +
    "A remit changed without a resync: run `npm run sync`, upload, and bump latest-sync.txt in the same PR.");
  process.exit(1);
} else {
  console.log(`check-specialist-group-seeds: the sync applied the repo's Specialist Group rules (${rulesHash})`);
}
