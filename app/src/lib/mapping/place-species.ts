/**
 * Every species GBIF has records of in a place (docs/specs/place.md, R7).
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
/** How many pages past the first are asked before knowing there are more. */
const FIRST_PAGES = 3;

interface FacetResponse { count?: number; facets?: { counts?: { name: string; count: number }[] }[] }
type Row = { name: string; count: number };
/** One request to GBIF; the signal ends it when the whole ask runs out of time. */
export type Ask = (url: string, signal: AbortSignal) => Promise<unknown>;

export interface WholeSpeciesList {
  /** Records by species key. */
  counts: Map<string, number>;
  /** A request failed, or time ran out: part of the list is missing. */
  failed: boolean;
  /** A part could not be made whole: species with fewer records than this may be missing. Null when the list is whole. */
  minRecords: number | null;
}

/** Runs at most `n` asks at a time: GBIF is one service, shared. */
function limited(ask: Ask, n: number): Ask {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async (url, signal) => {
    if (running >= n) await new Promise<void>((go) => waiting.push(go));
    running += 1;
    try {
      return await ask(url, signal);
    } finally {
      running -= 1;
      waiting.shift()?.();
    }
  };
}

export async function wholeSpeciesList(
  where: NearbyWhere,
  ask: Ask,
  { deadlineMs = 40_000, concurrency = 4, now = Date.now }: {
    /** After this nothing more is asked and what is on its way is ended: the answer is what is held, marked. */
    deadlineMs?: number;
    concurrency?: number;
    now?: () => number;
  } = {},
): Promise<WholeSpeciesList> {
  const get = limited(ask, concurrency);
  const started = now();
  const out = new AbortController();
  const timer = setTimeout(() => out.abort(), deadlineMs);
  const expired = () => out.signal.aborted || now() - started >= deadlineMs;
  const counts = new Map<string, number>();
  let failed = false;
  let minRecords: number | null = null;
  const lacking = (least: number) => {
    if (Number.isFinite(least)) minRecords = Math.max(minRecords ?? 0, least);
    else failed = true;
  };

  const facet = async (filter: Record<string, string>, field: string, facetOffset: number, facetLimit: number) => {
    if (expired()) throw new Error("out of time");
    const json = (await get(nearbyFacetUrl({ ...where, categories: null, facet: field, filter, facetOffset, facetLimit }), out.signal)) as FacetResponse;
    return { counts: json?.facets?.[0]?.counts ?? [], total: json?.count ?? Infinity };
  };
  const add = (rows: Row[]) => {
    for (const row of rows) counts.set(String(row.name), row.count);
  };
  /** The pages at these offsets; the fewest records on them, and whether the last came back full. */
  const pages = async (filter: Record<string, string>, offsets: number[]) => {
    const got = await Promise.allSettled(offsets.map((offset) => facet(filter, "speciesKey", offset, GBIF_FACET_PAGE)));
    let least = Infinity;
    let full = false;
    got.forEach((page, i) => {
      if (page.status === "rejected") { failed = true; return; }
      add(page.value.counts);
      for (const row of page.value.counts) least = Math.min(least, row.count);
      if (i === got.length - 1) full = page.value.counts.length >= GBIF_FACET_PAGE;
    });
    return { least, full };
  };
  const offsetsFrom = (from: number, to: number) => {
    const offsets = [];
    for (let offset = from * GBIF_FACET_PAGE; offset < to * GBIF_FACET_PAGE; offset += GBIF_FACET_PAGE) offsets.push(offset);
    return offsets;
  };
  /** A part's most recorded 10,000, all GBIF pages of it; the fewest records among them. */
  const top = async (filter: Record<string, string>) => {
    const { least } = await pages(filter, offsetsFrom(1, GBIF_FACET_MAX_OFFSET / GBIF_FACET_PAGE));
    return least;
  };

  const part = async (filter: Record<string, string>, depth: number): Promise<void> => {
    const first = (await facet(filter, "speciesKey", 0, GBIF_FACET_PAGE)).counts;
    add(first);
    if (first.length < GBIF_FACET_PAGE) return;
    // A full page: is there more than the paging reaches?
    const beyond = (await facet(filter, "speciesKey", GBIF_FACET_MAX_OFFSET, 1)).counts;
    if (beyond.length === 0) {
      // All of it is within reach: a few pages, and the rest only if those were full.
      const some = await pages(filter, offsetsFrom(1, 1 + FIRST_PAGES));
      if (some.full) await pages(filter, offsetsFrom(1 + FIRST_PAGES, GBIF_FACET_MAX_OFFSET / GBIF_FACET_PAGE));
      return;
    }
    const rank = SPLIT_RANKS[depth];
    const below = rank ? await facet(filter, rank, 0, GBIF_FACET_PAGE) : null;
    const children = below?.counts ?? [];
    if (children.length === 0) {
      // Not split further: what is past the stop stays out, and is said.
      lacking(await top(filter));
      return;
    }
    // Records the next rank down does not place are in none of its parts:
    // the part's own most recorded 10,000 hold those of them that are there,
    // and one with fewer records than the last of those may be missing.
    if (children.reduce((sum, child) => sum + child.count, 0) < below!.total) lacking(await top(filter));
    const done = await Promise.allSettled(children.map((child) => part({ ...filter, [rank]: String(child.name) }, depth + 1)));
    if (done.some((d) => d.status === "rejected")) failed = true;
  };

  try {
    await part({}, 0);
  } catch (error) {
    // The first page itself: nothing is held, so there is no answer to give.
    if (counts.size === 0) throw error;
    failed = true;
  } finally {
    clearTimeout(timer);
  }
  return { counts, failed, minRecords };
}

/** The asks on their way, by place: a second reader of the same place waits on the first's. */
const onTheirWay = new Map<string, Promise<WholeSpeciesList>>();

/** `wholeSpeciesList`, shared between the requests that ask for the same place at once. */
export function wholeSpeciesListOnce(where: NearbyWhere, ask: Ask): Promise<WholeSpeciesList> {
  const key = JSON.stringify(where);
  const going = onTheirWay.get(key);
  if (going) return going;
  const mine = wholeSpeciesList(where, ask).finally(() => onTheirWay.delete(key));
  onTheirWay.set(key, mine);
  return mine;
}
