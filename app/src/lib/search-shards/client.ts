/**
 * The search dropdown, answered in the browser from static prefix shards
 * (lib/search-shards/format.ts) instead of /api/search.
 *
 * A two-letter shard is fetched once (~tens of KB from the CDN) and every further
 * keystroke under it is a local filter + rank — no request at all. Ranking is
 * lib/search-shards/rank.ts, the same code the server's tier-0 search runs.
 *
 * When no current name starts with the query, the search box asks a second set of shards,
 * the other names (searchOther): old names of assessed species, and species GBIF has no
 * records for. It asks /api/search only when this deployment has no shards (`next dev`
 * without a build) or one fails to load. `search`, for everything else (a species link,
 * the checklist), asks the route for whatever the first set can't answer.
 *
 * A taxon alone is an answer: a family, order or class name ("Testudinidae") starts no
 * species name, and is no species' synonym or CoL-only name, so the route's later tiers
 * would only scan the large parquets (~20 s cold) to find nothing.
 */
import type { SearchResult, TaxonSuggestion } from "@/lib/data/species-duckdb";
import { decodeColumns } from "@/lib/species-lists/format";
import { foldName, hexKey, prefixKey, SEARCH_SHARDS_DIR, type SearchShard, type SearchShardManifest } from "./format";
import { rankOther, rankSpecies, rankTaxa, type ShardOtherRow, type ShardSpeciesRow, type ShardTaxonRow } from "./rank";

export interface SearchResponse {
  results: SearchResult[];
  taxa: TaxonSuggestion[];
}

const SYNC = process.env.NEXT_PUBLIC_SPECIES_LISTS_SYNC ?? "";
const base = () => `/prebuilt/${SYNC}/${SEARCH_SHARDS_DIR}`;

let manifestPromise: Promise<SearchShardManifest | null> | null = null;
function loadManifest(): Promise<SearchShardManifest | null> {
  if (!SYNC) return Promise.resolve(null);
  manifestPromise ??= fetch(`${base()}/manifest.json`)
    .then((res) => (res.ok ? (res.json() as Promise<SearchShardManifest>) : null))
    .then((m) => (m && m.v === 2 && m.sync === SYNC ? m : null))
    // A network error, not a deployment without shards: the next search asks again.
    .catch(() => { manifestPromise = null; return null; });
  return manifestPromise;
}

interface LoadedShard { complete: boolean; p3: Set<string>; species: ShardSpeciesRow[]; taxa: ShardTaxonRow[] }
const files = new Map<string, Promise<unknown>>();
/** A shard file, decoded, fetched once. */
function load<T>(path: string, decode: (s: SearchShard) => T): Promise<T> {
  let p = files.get(path) as Promise<T> | undefined;
  if (!p) {
    p = fetch(`${base()}/${path}`)
      .then((res) => {
        if (!res.ok) throw new Error(`search shard ${path} returned ${res.status}`);
        return res.json() as Promise<SearchShard>;
      })
      .then(decode);
    p.catch(() => files.delete(path)); // a later keystroke retries
    files.set(path, p);
  }
  return p;
}
const loadShard = (path: string) => load<LoadedShard>(path, (s) => ({
  complete: s.complete,
  p3: new Set(s.p3 ?? []),
  species: decodeColumns<ShardSpeciesRow>(s.species),
  taxa: decodeColumns<ShardTaxonRow>(s.taxa),
}));
const loadOther = (path: string) => load(path, (s) => decodeColumns<ShardOtherRow>(s.species));

/**
 * The dropdown's answer from the shards, or null when they can't give it (no shards for
 * this deployment, or no species or taxon name starts with the query — the route's later
 * tiers take over). Throws only if a shard that should exist fails to load.
 */
export async function searchFromShards(query: string, limit = 10): Promise<SearchResponse | null> {
  // The route answers fewer than 2 UTF-16 units with nothing; match it exactly.
  if (query.length < 2) return { results: [], taxa: [] };
  const q = foldName(query);
  const k2 = prefixKey(q, 2);
  if (!k2) return null; // too short once folded ("a-"), or one astral character
  const manifest = await loadManifest();
  if (!manifest) return null;
  if (!(k2 in manifest.p2)) return null; // nothing starts with these two letters

  let shard = await loadShard(`p2/${hexKey(k2)}.json.br`);
  if (!shard.complete && q !== k2) {
    const k3 = prefixKey(q, 3)!;
    if (!shard.p3.has(k3)) return null;
    shard = await loadShard(`p3/${hexKey(k3)}.json.br`);
  }
  const results = rankSpecies(shard.species, q, limit);
  const taxa = rankTaxa(shard.taxa, q);
  if (results.length === 0 && taxa.length === 0) return null;
  return { results, taxa };
}

/**
 * searchFromShards, telling its two empty answers apart: null when no name starts with
 * the query, "unavailable" when there are no shards here or one fails to load.
 */
export async function searchFast(query: string, limit = 10): Promise<SearchResponse | null | "unavailable"> {
  try {
    // First and once: asked again after, a manifest that failed and then loads would
    // pass for "no match" though no shard was read.
    if (query.length >= 2 && !(await loadManifest())) return "unavailable";
    return await searchFromShards(query, limit);
  } catch {
    return "unavailable";
  }
}

/**
 * The other names that start with the query, for the search box once no current name does.
 * Kept out of `search`: a species link that found an old name would open another species,
 * or none, rather than ask the route. Throws if a file fails to load; null without shards.
 */
export async function searchOther(query: string, limit = 10): Promise<SearchResponse | null> {
  const manifest = await loadManifest();
  if (!manifest) return null;
  const q = foldName(query);
  const k2 = prefixKey(q, 2), k3 = prefixKey(q, 3);
  const thirds = k2 && k3 ? manifest.other[k2] : undefined;
  if (thirds === undefined) return { results: [], taxa: [] };
  if (thirds && !thirds.includes(k3!.slice(k2!.length))) return { results: [], taxa: [] };
  const rows = await loadOther(thirds ? `other3/${hexKey(k3!)}.json.br` : `other2/${hexKey(k2!)}.json.br`);
  return { results: rankOther(rows, q, limit), taxa: [] };
}

/** The live route: slower (~20 s cold), and finds what starts no name. */
export async function searchRoute(query: string, limit = 10, signal?: AbortSignal): Promise<SearchResponse> {
  signal?.throwIfAborted();
  const res = await fetch(`/api/search?q=${encodeURIComponent(query)}&limit=${limit}`, { signal });
  if (!res.ok) throw new Error("Search failed");
  const data = await res.json();
  return { results: data.results ?? [], taxa: data.taxa ?? [] };
}

/** Shards first, the live route for whatever they can't answer. */
export async function search(query: string, limit = 10, signal?: AbortSignal): Promise<SearchResponse> {
  const fast = await searchFast(query, limit);
  return fast && fast !== "unavailable" ? fast : searchRoute(query, limit, signal);
}
