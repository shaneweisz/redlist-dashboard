/**
 * Every species GBIF has records of in a place (docs/specs/place.md, R4).
 *
 * GBIF lists the species of a search most recorded first and stops at the
 * 10,000th: it pages no further. A large or well-recorded place has more, and
 * the ones past the stop are the least recorded, which are often the ones
 * triage is for. So a list that reaches the stop is asked for again in parts,
 * by the next rank down (kingdoms, then an overflowing kingdom's phyla, and
 * so on), until every part is whole. A small place costs one request, as
 * before.
 */
import { GBIF_FACET_PAGE, nearbyFacetUrl, type NearbyWhere } from "./nearby-species";

/** The furthest GBIF pages a facet. */
export const GBIF_FACET_MAX_OFFSET = 10_000;
/** The ranks a list is split by, in turn, in the checklist's own keys. */
export const SPLIT_RANKS = ["kingdomKey", "phylumKey", "classKey", "orderKey", "familyKey"] as const;

interface FacetResponse { count?: number; facets?: { counts?: { name: string; count: number }[] }[] }
type Ask = (url: string) => Promise<unknown>;

export interface WholeSpeciesList {
  /** Records by species key. */
  counts: Map<string, number>;
  /** A request failed: part of the list is missing. */
  failed: boolean;
  /** A part could not be made whole: species with fewer records than this may be missing. Null when the list is whole. */
  minRecords: number | null;
}

/** Runs at most `n` asks at a time: GBIF is one service, shared. */
function limited(ask: Ask, n: number): Ask {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async (url) => {
    if (running >= n) await new Promise<void>((go) => waiting.push(go));
    running += 1;
    try {
      return await ask(url);
    } finally {
      running -= 1;
      waiting.shift()?.();
    }
  };
}

export async function wholeSpeciesList(
  where: NearbyWhere,
  ask: Ask,
  { deadlineMs = 40_000, concurrency = 6, now = Date.now }: { deadlineMs?: number; concurrency?: number; now?: () => number } = {},
): Promise<WholeSpeciesList> {
  const get = limited(ask, concurrency);
  const started = now();
  const counts = new Map<string, number>();
  let failed = false;
  let minRecords: number | null = null;

  const facet = async (filter: Record<string, string>, field: string, facetOffset: number, facetLimit: number) => {
    const json = (await get(nearbyFacetUrl({ ...where, categories: null, facet: field, filter, facetOffset, facetLimit }))) as FacetResponse;
    return json?.facets?.[0]?.counts ?? [];
  };
  /** A part's next rank down, with the part's records to check the rank names them all. */
  const ranked = async (filter: Record<string, string>, rank: string) => {
    const json = (await get(nearbyFacetUrl({ ...where, categories: null, facet: rank, filter, facetLimit: GBIF_FACET_PAGE }))) as FacetResponse;
    return { counts: json?.facets?.[0]?.counts ?? [], total: json?.count ?? Infinity };
  };
  const add = (rows: { name: string; count: number }[]) => {
    for (const row of rows) counts.set(String(row.name), row.count);
  };
  /** Pages two to ten of a part: all there is of it, or all GBIF gives. */
  const rest = async (filter: Record<string, string>) => {
    const offsets = [];
    for (let offset = GBIF_FACET_PAGE; offset < GBIF_FACET_MAX_OFFSET; offset += GBIF_FACET_PAGE) offsets.push(offset);
    const pages = await Promise.allSettled(offsets.map((offset) => facet(filter, "speciesKey", offset, GBIF_FACET_PAGE)));
    let least = Infinity;
    for (const page of pages) {
      if (page.status === "rejected") { failed = true; continue; }
      add(page.value);
      for (const row of page.value) least = Math.min(least, row.count);
    }
    return least;
  };

  const part = async (filter: Record<string, string>, depth: number): Promise<void> => {
    const first = await facet(filter, "speciesKey", 0, GBIF_FACET_PAGE);
    add(first);
    if (first.length < GBIF_FACET_PAGE) return;
    // A full page: is there more than the paging reaches?
    const beyond = await facet(filter, "speciesKey", GBIF_FACET_MAX_OFFSET, 1);
    if (beyond.length === 0) {
      await rest(filter);
      return;
    }
    const rank = SPLIT_RANKS[depth];
    const below = rank && now() - started < deadlineMs ? await ranked(filter, rank) : null;
    const children = below?.counts ?? [];
    // Its own most recorded 10,000 as well, unless the next rank down names
    // every record of it: they hold any species that rank does not place.
    const whole = below != null && children.reduce((sum, child) => sum + child.count, 0) >= below.total;
    const least = children.length > 0 && whole ? Infinity : await rest(filter);
    if (children.length === 0) {
      // Not split further: what is past the stop stays out, and is said.
      if (Number.isFinite(least)) minRecords = Math.max(minRecords ?? 0, least);
      return;
    }
    const done = await Promise.allSettled(children.map((child) => part({ ...filter, [rank]: String(child.name) }, depth + 1)));
    if (done.some((d) => d.status === "rejected")) failed = true;
  };

  await part({}, 0);
  return { counts, failed, minRecords };
}
