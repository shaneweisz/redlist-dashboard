/**
 * The species GBIF has records of in a place (docs/specs/place.md, R7).
 *
 * GBIF lists the species of a search most recorded first, a thousand to a
 * page, and stops at the 10,000th. That is as far as this goes: at most
 * eleven requests for a place, however large. A place with more species than
 * that is answered with its 10,000 most recorded, and says so.
 */
import { GBIF_FACET_PAGE, nearbyFacetUrl, type NearbyWhere } from "./nearby-species";

/** The furthest GBIF pages a facet. */
export const GBIF_FACET_MAX_OFFSET = 10_000;
const PAGES = GBIF_FACET_MAX_OFFSET / GBIF_FACET_PAGE;
/** How many pages past the first are asked before knowing there are more. */
const FIRST_PAGES = 3;

interface FacetResponse { facets?: { counts?: { name: string; count: number }[] }[] }
/** One request to GBIF; the signal ends it when the whole ask runs out of time. */
export type Ask = (url: string, signal: AbortSignal) => Promise<unknown>;

export interface PlaceSpeciesList {
  /** Records by species key. */
  counts: Map<string, number>;
  /** A request failed, or time ran out: part of the list is missing. */
  failed: boolean;
  /** The place has more species than GBIF lists: the 10,000th has this many records, so one with as many or fewer may be left out. Null when the list is whole. */
  minRecords: number | null;
}

export async function placeSpeciesList(
  where: NearbyWhere,
  ask: Ask,
  { deadlineMs = 40_000, now = Date.now }: {
    /** After this nothing more is asked and what is on its way is ended: the answer is what is held, marked. */
    deadlineMs?: number;
    now?: () => number;
  } = {},
): Promise<PlaceSpeciesList> {
  const started = now();
  const out = new AbortController();
  const timer = setTimeout(() => out.abort(), deadlineMs);
  const counts = new Map<string, number>();
  let failed = false;
  let least = Infinity;

  const page = async (facetOffset: number, facetLimit = GBIF_FACET_PAGE) => {
    if (out.signal.aborted || now() - started >= deadlineMs) throw new Error("out of time");
    const json = (await ask(nearbyFacetUrl({ ...where, categories: null, facetOffset, facetLimit }), out.signal)) as FacetResponse;
    return json?.facets?.[0]?.counts ?? [];
  };
  /** Pages `from` up to `to`, together; whether the last came back full. */
  const pages = async (from: number, to: number) => {
    const got = await Promise.allSettled(Array.from({ length: to - from }, (_, i) => page((from + i) * GBIF_FACET_PAGE)));
    let full = false;
    got.forEach((result, i) => {
      if (result.status === "rejected") { failed = true; return; }
      for (const row of result.value) {
        counts.set(String(row.name), row.count);
        least = Math.min(least, row.count);
      }
      if (i === got.length - 1) full = result.value.length >= GBIF_FACET_PAGE;
    });
    return full;
  };

  try {
    // The first page itself: if it does not come there is no answer to give.
    const first = await page(0);
    for (const row of first) {
      counts.set(String(row.name), row.count);
      least = Math.min(least, row.count);
    }
    // A few pages, and the rest only if those were full: most places end early.
    const more = first.length >= GBIF_FACET_PAGE
      && await pages(1, 1 + FIRST_PAGES)
      && await pages(1 + FIRST_PAGES, PAGES);
    // All ten full: is there an eleven-thousandth species?
    const beyond = more && !failed ? (await page(GBIF_FACET_MAX_OFFSET, 1).catch(() => { failed = true; return []; })).length > 0 : false;
    return { counts, failed, minRecords: beyond && Number.isFinite(least) ? least : null };
  } finally {
    clearTimeout(timer);
  }
}

/** The asks on their way, by place: a second reader of the same place waits on the first's. */
const onTheirWay = new Map<string, Promise<PlaceSpeciesList>>();

/** `placeSpeciesList`, shared between the requests that ask for the same place at once. */
export function placeSpeciesListOnce(where: NearbyWhere, ask: Ask): Promise<PlaceSpeciesList> {
  const key = JSON.stringify(where);
  const going = onTheirWay.get(key);
  if (going) return going;
  const mine = placeSpeciesList(where, ask).finally(() => onTheirWay.delete(key));
  onTheirWay.set(key, mine);
  return mine;
}
