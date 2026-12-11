/**
 * pins: the environment that makes a sync use the same inputs as an earlier
 * one, from its sync.json. Used to rebuild a sync with one change (a code fix)
 * so the comparison shows only that change.
 *
 * Usage:  npm run sync:pins [-- <sync.json>]   (default: app/data/sync's)
 * Then:   env $(npm run -s sync:pins) npm run sync -- …   (env: the shell won't
 *         take assignments from a substitution)
 */

import * as fs from "fs";
import * as path from "path";
import { DATA_DIR } from "../lib/utils";
import { syncPath } from "../../src/lib/data/sync-layout";

interface Manifest {
  gbif?: { snapshot?: string };
  col?: { xr?: { key?: string } };
  inat?: string;
  literature?: { openalex?: string; bhl?: string; bhl_export?: string };
  redlist?: { database?: string };
}

/** NAME=value pins for the inputs a sync.json records, and what it can't pin. */
export function pinsOf(m: Manifest): { env: Record<string, string>; unpinned: string[] } {
  const env: Record<string, string> = {};
  const unpinned: string[] = [];
  if (m.gbif?.snapshot) env.GBIF_SNAPSHOT = m.gbif.snapshot;
  if (m.col?.xr?.key) env.COL_XR_DATASET = m.col.xr.key;
  const inat = m.inat?.match(/(\d{4}-\d{2})$/)?.[1];
  if (inat) env.INAT_NAMES = inat;
  if (m.literature?.openalex) env.OPENALEX_RELEASE = m.literature.openalex;
  if (m.literature?.bhl_export) env.BHL_EXPORT = m.literature.bhl_export;
  else unpinned.push(`BHL export (this sync records only its month, ${m.literature?.bhl ?? "?"}: pick the folder under ~/.cache/redlist-dashboard/bhl/)`);
  if (m.redlist?.database) env.DB_NAME = m.redlist.database;
  return { env, unpinned };
}

const isDirectRun = process.argv[1]?.endsWith("sync/pins.ts");
if (isDirectRun) {
  const file = process.argv[2] ?? path.join(DATA_DIR, syncPath("sync.json"));
  const { env, unpinned } = pinsOf(JSON.parse(fs.readFileSync(file, "utf-8")) as Manifest);
  console.log(Object.entries(env).map(([k, v]) => `${k}=${v}`).join(" "));
  for (const u of unpinned) console.error(`not pinned: ${u}`);
}
