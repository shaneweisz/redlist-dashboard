/**
 * A species' default iNaturalist photo, once per name per page.
 *
 * The dashboard's species table has shown these for a long time, keyed by
 * scientific name through our own proxy route (which shares Vercel's edge
 * cache rather than every browser asking iNaturalist afresh). This is the
 * client-side half of that: the same name asked for twice — two lists, or one
 * list scrolled away and back — makes one request.
 */
/** attribution: iNaturalist's credit line for the photo, licence included. */
export type InatThumbnail = { squareUrl: string | null; mediumUrl: string | null; attribution?: string | null } | null;

const cache = new Map<string, InatThumbnail>();
/** The matched iNaturalist taxon and its observation count (all quality grades). */
export type InatTaxonCount = { id: number; observationsCount: number } | null;
/** iNaturalist's taxon for the name, when the lookup matched one — for linking to its page and its count. */
const taxa = new Map<string, InatTaxonCount>();
const inFlight = new Map<string, Promise<InatThumbnail>>();

/**
 * At most a few in the air at once, the rest queued.
 *
 * Rows ask as they are scrolled to, so a reader dragging the scrollbar down a
 * hundred-species list could otherwise put a hundred requests in flight inside
 * a couple of seconds. Most are absorbed by the edge cache in front of the
 * route, but the first person to look at a species is a real call to
 * iNaturalist, and they ask politely for fewer than sixty a minute. Four at a
 * time is invisible to a reader — the photos still fill in ahead of the scroll
 * — and bounds what we can do to them however fast the list is dragged.
 */
const MAX_IN_FLIGHT = 4;
let running = 0;
const queue: (() => void)[] = [];

function withLimit<T>(work: () => Promise<T>): Promise<T> {
  const start = () => {
    running += 1;
    return work().finally(() => {
      running -= 1;
      queue.shift()?.();
    });
  };
  if (running < MAX_IN_FLIGHT) return start();
  return new Promise<T>((resolve, reject) => {
    queue.push(() => start().then(resolve, reject));
  });
}

/** What is already held for this name, if it has been asked for. */
export function cachedThumbnail(name: string, opts?: { anyRank?: boolean }): InatThumbnail | undefined {
  return cache.get(opts?.anyRank ? `any:${name}` : name);
}

/** iNaturalist's taxon id for a species name, once its photo has been looked up. */
export function cachedInatTaxonId(name: string): number | null | undefined {
  const t = taxa.get(name);
  return t === undefined ? undefined : (t?.id ?? null);
}

/** What is already held for this species' iNaturalist taxon, if it has been asked for. */
export function cachedInatTaxon(name: string): InatTaxonCount | undefined {
  return taxa.get(name);
}

/**
 * The species' iNaturalist taxon and observation count, from the same lookup
 * (and cache) as its thumbnail, so a species already in the table costs nothing.
 * null when iNaturalist has no exact match, or could not be reached.
 */
export function loadInatTaxon(name: string): Promise<InatTaxonCount> {
  return loadThumbnail(name).then(() => taxa.get(name) ?? null);
}

/** Where a name's photo is looked up: our own route in front of iNaturalist. */
export const thumbnailLookupUrl = (name: string, opts?: { anyRank?: boolean }) =>
  `/api/inat/thumbnail?name=${encodeURIComponent(name)}${opts?.anyRank ? "&rank=any" : ""}`;

/** anyRank: look up a higher taxon (order, class...) rather than a species. */
export function loadThumbnail(name: string, opts?: { anyRank?: boolean }): Promise<InatThumbnail> {
  const key = opts?.anyRank ? `any:${name}` : name;
  const held = cache.get(key);
  if (held !== undefined) return Promise.resolve(held);
  const already = inFlight.get(key);
  if (already) return already;

  const p = withLimit(() => fetch(thumbnailLookupUrl(name, opts)))
    .then((r) => (r.ok ? r.json() : { inatDefaultImage: null }))
    .then((body) => {
      const image = (body?.inatDefaultImage ?? null) as InatThumbnail;
      taxa.set(
        key,
        typeof body?.inatTaxonId === "number"
          ? { id: body.inatTaxonId, observationsCount: typeof body.inatObservationsCount === "number" ? body.inatObservationsCount : 0 }
          : null,
      );
      cache.set(key, image);
      return image;
    })
    // A species iNaturalist has no photo for and a request that failed look the
    // same to the reader — an icon — so a failure is cached like an absence
    // rather than retried on every scroll.
    .catch(() => {
      cache.set(key, null);
      return null;
    })
    .finally(() => inFlight.delete(key));

  inFlight.set(key, p);
  return p;
}
