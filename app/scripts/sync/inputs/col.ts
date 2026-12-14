/**
 * The Catalogue of Life inputs, cached by dataset key:
 *   - the XR GBIF indexes (col-xr.ts): the usages the taxa table is built from
 *   - the curated release that XR was built from (col-checklist.ts): which
 *     species are curated, and which usages catalogueoflife.org shows
 *   - the checklist's Base sources: tell curated species from the XR's tail of
 *     single fossil papers, and name the source of each described species
 *
 * Each lands in ~/.cache/redlist-dashboard/col/<kind>-<key>/ and is reused
 * until the key moves.
 *
 * Once a sync is built, writeColReleasePin records both releases in
 * src/config/col-release.json, which the app cites as its CoL source.
 *
 * Usage (fetch only):  npx tsx scripts/sync/inputs/col.ts
 */

import * as fs from "fs";
import * as path from "path";
import { loadEnvFiles } from "../../lib/utils";
import { CACHE_ROOT, cachedDir } from "../paths";
import { resolveXrDataset, fetchXr, type XrDatasetInfo } from "./col-xr";
import { resolveChecklistDataset, fetchChecklist, type ChecklistInfo } from "./col-checklist";

export interface ColInputs {
  xr: XrDatasetInfo;
  checklist: ChecklistInfo;
  nameUsage: string;
  reference: string;
  vernacularNames: string;
  checklistNameUsage: string;
  baseSourceIds: string[];
  /** The Base sources' titles and versions, for the app to name the source behind a count. */
  baseSources: ColSource[];
}

/** A curated source of the release, as ChecklistBank describes it. */
export interface ColSource {
  key: string;
  title: string;
  /** CoL's short name for it; for a WoRMS section, which part ("WoRMS Mollusca"). */
  alias: string | null;
  version: string | null;
  doi: string | null;
  url: string | null;
}

const COL_CACHE = path.join(CACHE_ROOT, "col");
const PIN = path.join(__dirname, "..", "..", "..", "src", "config", "col-release.json");

/**
 * The curated release's Base sources: the GSDs a described species comes from.
 * Cached under its own name, as the cache before it kept only the keys.
 */
async function baseSources(checklist: ChecklistInfo): Promise<ColSource[]> {
  const dir = await cachedDir(path.join(COL_CACHE, `base-source-meta-${checklist.key}`), async (d) => {
    const res = await fetch(`https://api.checklistbank.org/dataset/${checklist.key}/source`);
    if (!res.ok) throw new Error(`col: Base source list fetch failed (${checklist.key}): ${res.status}`);
    const sources: ColSource[] = ((await res.json()) as Record<string, unknown>[])
      .filter((s) => s.key != null)
      .map(sourceFrom);
    if (sources.length === 0) throw new Error(`col: ${checklist.alias} lists no Base sources`);
    fs.writeFileSync(path.join(d, "sources.json"), JSON.stringify(sources, null, 2) + "\n");
  });
  return JSON.parse(fs.readFileSync(path.join(dir, "sources.json"), "utf-8")) as ColSource[];
}

const sourceFrom = (s: Record<string, unknown>): ColSource => {
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  return { key: String(s.key), title: str(s.title) ?? String(s.key), alias: str(s.alias), version: str(s.version), doi: str(s.doi), url: str(s.url) };
};

/**
 * Sources of the XR beyond the curated Base ones (regional lists, the IUCN Red
 * List itself), as the XR describes each: an assessed species can be linked to
 * a CoL species only the XR holds. One request per source, each cached: the
 * XR's whole source list is too long for ChecklistBank to answer in one.
 */
export async function xrSources(xrKey: string, keys: readonly string[]): Promise<ColSource[]> {
  const out: ColSource[] = [];
  for (const key of keys) {
    const dir = await cachedDir(path.join(COL_CACHE, `xr-source-meta-${xrKey}`, key), async (d) => {
      const res = await fetch(`https://api.checklistbank.org/dataset/${xrKey}/source/${encodeURIComponent(key)}`);
      if (!res.ok) throw new Error(`col: source ${key} of ${xrKey} fetch failed: ${res.status}`);
      fs.writeFileSync(path.join(d, "source.json"), JSON.stringify(sourceFrom((await res.json()) as Record<string, unknown>), null, 2) + "\n");
    });
    out.push(JSON.parse(fs.readFileSync(path.join(dir, "source.json"), "utf-8")) as ColSource);
  }
  return out;
}

export async function ensureColInputs(): Promise<ColInputs> {
  const xr = await resolveXrDataset(pinnedXrKey());
  const checklist = await resolveChecklistDataset(xr);
  const xrDir = await cachedDir(path.join(COL_CACHE, `xr-${xr.key}`), (d) => fetchXr(xr, d));
  const clDir = await cachedDir(path.join(COL_CACHE, `checklist-${checklist.key}`), (d) => fetchChecklist(checklist, d));
  const sources = await baseSources(checklist);
  return {
    xr,
    checklist,
    nameUsage: path.join(xrDir, "NameUsage.tsv"),
    reference: path.join(xrDir, "Reference.tsv"),
    vernacularNames: path.join(xrDir, "VernacularName.tsv"),
    checklistNameUsage: path.join(clDir, "NameUsage.tsv"),
    baseSourceIds: sources.map((s) => s.key),
    baseSources: sources,
  };
}

/** Record the releases a sync was built from, for the app's "Source" link. */
export function writeColReleasePin(xr: XrDatasetInfo, checklist: ChecklistInfo, file = PIN): void {
  fs.writeFileSync(file, JSON.stringify({ ...xr, checklist }, null, 2) + "\n");
  console.log(`   wrote ${path.relative(process.cwd(), file)} (${xr.alias}; checklist ${checklist.alias})`);
}

/** The XR the last sync was built from, if any. */
function pinnedXrKey(): string | null {
  try {
    return (JSON.parse(fs.readFileSync(PIN, "utf-8")) as { key?: string }).key ?? null;
  } catch {
    return null;
  }
}

const isDirectRun = process.argv[1]?.endsWith("inputs/col.ts");
if (isDirectRun) {
  loadEnvFiles();
  ensureColInputs()
    .then((c) => console.log(JSON.stringify({ ...c, baseSourceIds: c.baseSourceIds.length, baseSources: c.baseSources.length }, null, 2)))
    .catch((e) => { console.error(e); process.exit(1); });
}
