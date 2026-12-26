/**
 * Browser loader for the pre-built per-group species-list files
 * (scripts/build/build-species-lists.ts → public/prebuilt/<sync>/<SPECIES_LISTS_DIR>/).
 *
 * A species-list request (the same `/api/redlist/species?taxon=…[&category=NE]` URL the
 * cache has always been keyed on) is answered by fetching the static files for the
 * taxon_groups that taxon needs and concatenating them. Every deeper drilldown is then
 * a local filter over rows already in memory (RedListView's speciesMatchesNode), so the
 * server never runs a species-list query for the dashboard.
 *
 * Group files are cached here at module level, so every URL, every compare-mode panel
 * and the TaxaSummary species popover share one download per group. The only background
 * fetch is the loaded groups' Taxonomy-tab fields (loadTaxonomy), in idle time. No other
 * prefetch: a cold click costs ~0.3-2.6s (plants, the largest), and loading
 * every group up front would cost hundreds of MB of browser memory and bandwidth nobody
 * asked for.
 *
 * Returns null whenever the files can't answer — no manifest (e.g. `next dev` without a
 * build-species-lists run, or an old tab whose sync's files are gone after a deploy), or
 * a taxon that isn't a tree node (an arbitrary rank like ?taxa=turdidae) — and the caller
 * falls back to the live API route, which still answers everything it always did.
 */
import { NODE_INDEX } from "@/lib/taxonomy-utils";
import { REGION_PARAM } from "@/lib/region-scope";
import { dynamicNodeFilter, isDynamicNodeId } from "@/lib/dynamic-taxon";
import { canonicalizeTaxonId } from "@/lib/data/taxonomy-constants";
import type { RedListSpecies } from "@/hooks/useRedListSpeciesQuery";
import type { SpeciesCacheEntry } from "@/contexts/species-cache-logic";
import { packedRows } from "./packed";
import {
  decodeColumns,
  SPECIES_LISTS_DIR,
  speciesListFileName,
  taxonomyFileName,
  type TaxonomyFields,
  type ColumnarSpeciesList,
  type SpeciesListKind,
  type SpeciesListManifest,
} from "./format";


const SYNC = process.env.NEXT_PUBLIC_SPECIES_LISTS_SYNC ?? "";
const base = () => `/prebuilt/${SYNC}/${SPECIES_LISTS_DIR}`;

/** How long after a file fails it is asked for once more. */
export const FILE_RETRY_MS = 500;

async function readOnce<T>(url: string): Promise<{ status: number; data: T | null }> {
  const res = await fetch(url);
  if (res.status >= 500) throw new Error(`${url} returned ${res.status}`);
  return { status: res.status, data: res.ok ? (await res.json()) as T : null };
}

/**
 * One of the files, read a second time when the connection or the server
 * failed, part-way through its body included: "all" needs every group's, so
 * one dropped download would lose it. A file that isn't there (404: no
 * data) is not asked for again; one that failed twice throws.
 */
async function readFile<T>(url: string): Promise<{ status: number; data: T | null }> {
  try {
    return await readOnce<T>(url);
  } catch {
    await new Promise((r) => setTimeout(r, FILE_RETRY_MS));
    return readOnce<T>(url);
  }
}

// ─── Manifest ─────────────────────────────────────────────────────────────

let manifestPromise: Promise<SpeciesListManifest | null> | null = null;

export function loadManifest(): Promise<SpeciesListManifest | null> {
  if (!SYNC) return Promise.resolve(null);
  manifestPromise ??= readFile<SpeciesListManifest>(`${base()}/manifest.json`)
    .then(({ data: m }) => (m && m.v === 1 && m.sync === SYNC ? m : null))
    // Not kept: a later request asks again, where a missing manifest (null above) is this deployment's answer.
    .catch(() => { manifestPromise = null; return null; });
  return manifestPromise;
}

// ─── Which groups a taxon needs ───────────────────────────────────────────

/**
 * The taxon_groups whose files hold every row the live route would return for `taxon`,
 * or null when the files can't answer (not a tree node). Mirrors the route's
 * resolveWhere: a static node filters by its taxonGroups only (deeper narrowing happens
 * client-side), "all" is every group, and a dynamic drilldown node is its root's groups
 * — narrowed here, using the manifest's per-group class/order names, to the groups that
 * can contain the node's class or order (insects~order:coleoptera → beetles only).
 */
export function groupsForTaxon(taxon: string, manifest: SpeciesListManifest): string[] | null {
  const id = canonicalizeTaxonId(taxon);
  const all = Object.keys(manifest.groups);
  if (id === "all") return all;
  const node = NODE_INDEX.get(id);
  if (node) return node.filter.taxonGroups.filter((g) => manifest.groups[g]);
  if (isDynamicNodeId(id)) {
    const filter = dynamicNodeFilter(id);
    if (!filter) return null;
    const groups = filter.taxonGroups.filter((g) => manifest.groups[g]);
    // Narrow by the most specific of order/class the node pins. matchesFilter falls back
    // to class_name when order_name is empty, so a group qualifies if the value appears
    // as either — the manifest's `names` holds both.
    const pinned = filter.orderNames?.[0] ?? filter.classNames?.[0];
    if (!pinned) return groups;
    const v = pinned.toLowerCase();
    return groups.filter((g) => manifest.groups[g].names.includes(v));
  }
  return null;
}

// ─── Group files ──────────────────────────────────────────────────────────

/** How many awaiting files are read at once. A file as parsed takes several times the room of its packed
 *  rows, so reading all 30 together would need far more memory than keeping them does. */
const AWAITING_AT_ONCE = 3;
let awaitingReads = 0;
let awaitingQueue: { group: string; go: () => void }[] = [];

async function inAwaitingTurn<T>(group: string, read: () => Promise<T>): Promise<T> {
  if (awaitingReads < AWAITING_AT_ONCE) awaitingReads++;
  else await new Promise<void>((go) => awaitingQueue.push({ group, go })); // handed the turn of the one that finishes
  try {
    return await read();
  } finally {
    const next = awaitingQueue.shift();
    if (next) next.go(); else awaitingReads--;
  }
}

/** A group asked for again while it waits goes first: opened from All Species, it isn't kept behind the rest. */
function awaitingNext(group: string) {
  const waiting = awaitingQueue.filter((q) => q.group === group);
  if (waiting.length) awaitingQueue = [...waiting, ...awaitingQueue.filter((q) => q.group !== group)];
}

const groupLoads = new Map<string, Promise<RedListSpecies[]>>();

/** Load one group file, sharing any download already started for it. */
export function loadGroup(group: string, kind: SpeciesListKind): Promise<RedListSpecies[]> {
  const key = `${group}.${kind}`;
  let load = groupLoads.get(key);
  if (!load) {
    const read = () => readFile<ColumnarSpeciesList>(`${base()}/${speciesListFileName(group, kind)}`)
      .then(({ status, data }) => {
        if (!data) throw new Error(`species-list ${group}.${kind} returned ${status}`);
        return packedRows<RedListSpecies>(data);
      });
    load = kind === "ne" ? inAwaitingTurn(group, read) : read();
    load.catch(() => groupLoads.delete(key)); // a later request retries
    groupLoads.set(key, load);
  } else if (kind === "ne") awaitingNext(group);
  return load;
}

// ─── Taxonomy-tab fields ──────────────────────────────────────────────────

const whenIdle = (f: () => void) =>
  typeof requestIdleCallback === "function" ? requestIdleCallback(f, { timeout: 2000 }) : setTimeout(f, 300);

const taxonomyLoads = new Map<string, Promise<Map<number, TaxonomyFields>>>();

/** One group's Taxonomy-tab fields by sis_taxon_id; empty when this sync's files have none (built before the split). */
export function loadTaxonomy(group: string): Promise<Map<number, TaxonomyFields>> {
  let load = taxonomyLoads.get(group);
  if (!load) {
    load = loadManifest().then(async (m) => {
      if (!m?.groups[group]?.taxonomy) return new Map<number, TaxonomyFields>();
      const res = await fetch(`${base()}/${taxonomyFileName(group)}`);
      if (!res.ok) throw new Error(`taxonomy ${group} returned ${res.status}`);
      const rows = decodeColumns<TaxonomyFields & { sis_taxon_id: number }>(await res.json() as ColumnarSpeciesList);
      return new Map(rows.map(({ sis_taxon_id, ...f }) => [sis_taxon_id, f]));
    });
    load.catch(() => taxonomyLoads.delete(group)); // a later request retries
    taxonomyLoads.set(group, load);
  }
  return load;
}

// ─── A species-list request, answered from the files ──────────────────────

function parseSpeciesUrl(url: string): { taxon: string; ne: boolean } | null {
  const q = url.indexOf("?");
  if (q < 0) return null;
  const sp = new URLSearchParams(url.slice(q + 1));
  // The files hold global assessments only; a region scope is the route's.
  if (sp.get(REGION_PARAM)) return null;
  return { taxon: sp.get("taxon") || "all", ne: sp.get("category") === "NE" };
}

/**
 * Answer a `/api/redlist/species?…` URL from the group files: the same rows and flags
 * the route returns. Null means "can't — use the route" (see the module comment).
 */
export async function speciesEntryFromFiles(url: string): Promise<SpeciesCacheEntry | null> {
  const req = parseSpeciesUrl(url);
  if (!req) return null;
  const manifest = await loadManifest();
  if (!manifest) return null;
  const groups = groupsForTaxon(req.taxon, manifest);
  if (!groups) return null;
  const kind: SpeciesListKind = req.ne ? "ne" : "assessed";

  // No size cap: the live route caps Not Evaluated lists at 400k rows (it can't build a
  // bigger response), but the files load any group in full, held in columns (packed.ts).
  const parts = await Promise.all(groups.map((g) => loadGroup(g, kind)));
  // Their Taxonomy-tab fields, when the browser is idle: ready before a tab opens. Only once every
  // list is in, and not for "all", where they are 7MB of which a species' tab needs one group's (it asks).
  if (!req.ne && canonicalizeTaxonId(req.taxon) !== "all") whenIdle(() => { for (const g of groups) loadTaxonomy(g).catch(() => {}); });
  const species = parts.length === 1 ? parts[0] : parts.flat();
  return { species, truncated: false, tooLarge: false, neTotal: null };
}
