/**
 * A place's awaiting list, asked for by key (docs/specs/place.md, R22).
 *
 * The browser has every species key of a place (its answer, at most 10,000),
 * so the awaiting species there are asked for by those keys, in place of the
 * taxon's whole awaiting list narrowed in the browser.
 */
import { toCacheEntry, type SpeciesCacheEntry } from "@/contexts/species-cache-logic";
import { SPECIES_API } from "@/lib/dashboard/values";

/** GBIF's species facet stops at 10,000 (R7), so no place has more keys. */
export const PLACE_KEYS_MAX = 10_000;

const KEY = /^[A-Za-z0-9]{1,12}$/;

/** The well-formed keys of a request's list, each once; anything else is left out. */
export function placeKeysOf(keys: readonly unknown[]): string[] {
  const out = new Set<string>();
  for (const k of keys) if (typeof k === "string" && KEY.test(k)) out.add(k);
  return [...out];
}

/** What marks a species-cache address as one place answer's list. */
const MARK = "&placeAnswer=";

/**
 * The cache's address for a taxon's awaiting list in a place: the list's own
 * address and the id of the place's answer (null: not answered yet). The id is
 * the answer's, not the place's, so a place asked again never shows the rows
 * of the answer before; and it holds no coordinates. It is a name only: the
 * rows come from `loadPlaceAwaiting`, never from a request for this address.
 */
export function placeListAddress(listUrl: string, answerId: number | null): string {
  return `${listUrl}${MARK}${answerId ?? "pending"}`;
}

/**
 * The cache's entries with `url`'s added. Only one place answer's lists are
 * kept, the newest answer's: an earlier answer's go when one of a later
 * answer arrives, and one of an earlier answer arriving late is not kept.
 */
export function withListEntry(
  entries: Record<string, SpeciesCacheEntry>, url: string, entry: SpeciesCacheEntry,
): Record<string, SpeciesCacheEntry> {
  const at = url.indexOf(MARK);
  if (at < 0) return { ...entries, [url]: entry };
  const answer = url.slice(at);
  const idOf = (mark: string) => Number(mark.slice(MARK.length));
  const next: Record<string, SpeciesCacheEntry> = {};
  for (const [u, e] of Object.entries(entries)) {
    const i = u.indexOf(MARK);
    if (i >= 0 && idOf(u.slice(i)) > idOf(answer)) return entries;
    if (i < 0 || u.slice(i) === answer) next[u] = e;
  }
  next[url] = entry;
  return next;
}

/** The awaiting species under `taxon` among `keys`. No keys, no request. */
export async function loadPlaceAwaiting(taxon: string, keys: readonly string[], signal: AbortSignal): Promise<SpeciesCacheEntry> {
  if (!keys.length) return toCacheEntry({});
  const res = await fetch(SPECIES_API, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ taxon, keys }),
    signal,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Species API returned ${res.status}`);
  }
  return toCacheEntry(await res.json());
}
