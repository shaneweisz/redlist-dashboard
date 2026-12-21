/**
 * The search box's People suggestions, answered in the browser from the
 * pre-built shards (layout in lib/people-search.ts) and ranked by rankPeople,
 * the route's own ranking. /api/people answers only when this deployment has
 * no shards (`next dev` without a build) or one fails to load.
 */
import { decodeColumns } from "@/lib/species-lists/format";
import { hexKey } from "@/lib/search-shards/format";
import {
  indexCredits, queryShardKey, rankPeople,
  type IndexedCredit, type PeopleShardManifest, type PersonCredit, type PersonSuggestion,
} from "@/lib/people-search";
import type { ColumnarSpeciesList } from "@/lib/species-lists/format";

/** People per query: few enough that species and the rest stay in view. */
export const PEOPLE_LIMIT = 3;

const SYNC = process.env.NEXT_PUBLIC_SPECIES_LISTS_SYNC ?? "";
const base = () => `/prebuilt/${SYNC}/people`;

let manifestPromise: Promise<PeopleShardManifest | null> | null = null;
function loadManifest(): Promise<PeopleShardManifest | null> {
  if (!SYNC) return Promise.resolve(null);
  manifestPromise ??= fetch(`${base()}/manifest.json`)
    .then((res) => (res.ok ? (res.json() as Promise<PeopleShardManifest>) : null))
    .then((m) => (m && m.v === 1 && m.sync === SYNC ? m : null))
    .catch(() => null);
  return manifestPromise;
}

const shards = new Map<string, Promise<IndexedCredit[]>>();
function loadShard(key: string): Promise<IndexedCredit[]> {
  let p = shards.get(key);
  if (!p) {
    p = fetch(`${base()}/p2/${hexKey(key)}.json.br`)
      .then((res) => {
        if (!res.ok) throw new Error(`people shard ${key} returned ${res.status}`);
        return res.json() as Promise<{ v: 1; people: ColumnarSpeciesList }>;
      })
      .then((s) => indexCredits(decodeColumns<PersonCredit>(s.people)));
    p.catch(() => shards.delete(key)); // a later keystroke retries
    shards.set(key, p);
  }
  return p;
}

/**
 * Fetch the manifest early (the box calls this when focused), so the first
 * name typed waits only for its own small shard. Without shards, ask the route
 * to build its index instead.
 */
export function preloadPeople(): void {
  void loadManifest().then((m) => {
    if (!m) fetch("/api/people?warm=1").catch(() => {});
  });
}

/** People matching `query`, best first. */
export async function searchPeople(query: string, signal?: AbortSignal): Promise<PersonSuggestion[]> {
  try {
    const manifest = await loadManifest();
    if (manifest) {
      const key = queryShardKey(query);
      if (!key || !manifest.keys.includes(key)) return [];
      return rankPeople(await loadShard(key), query, PEOPLE_LIMIT);
    }
  } catch {
    // A shard failed to load: the route still answers.
  }
  signal?.throwIfAborted();
  const res = await fetch(`/api/people?q=${encodeURIComponent(query)}`, { signal });
  if (!res.ok) throw new Error("People search failed");
  return ((await res.json()) as { people: PersonSuggestion[] }).people;
}
