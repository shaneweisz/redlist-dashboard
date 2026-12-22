/**
 * Cache-Control headers for API responses.
 *
 * s-maxage:              cache at Vercel's edge CDN (avoids origin transfer)
 * stale-while-revalidate: serve stale while refreshing in background
 *
 * Browser cache (max-age) is kept short so users still get fresh-ish data
 * on hard refresh, while the edge absorbs most repeat traffic.
 *
 * Both are `public`: the edge serves one user's response to the next. So they
 * are for answers that are the same for everyone and that are answers. A
 * response behind a sign-in check takes GATED_CACHE_1H (lib/api-response.ts)
 * instead, and a fallback sent because something upstream failed takes no
 * cache header at all.
 */

/** 1 hour edge cache — for data that changes infrequently (species lists, stats, assessments). */
export const CACHE_1H = {
  "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=60",
};

/**
 * 1 day edge cache, barely stale: for a species' GBIF records. GBIF takes in
 * new ones over days, and each miss is several calls to it and a wait of
 * seconds. A day is as old as they get, not a week.
 */
export const CACHE_1D_FRESH = {
  "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=60",
};

/**
 * 1 day edge cache, a week stale — for lookups that almost never change and
 * that cost a third party something each time: a species' default iNaturalist
 * photo is the same photo for months, and every miss is a call to their API.
 */
export const CACHE_1D = {
  "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800",
};

/** 5 minute edge cache — for data derived from live external APIs (search, iNaturalist photos). */
export const CACHE_5M = {
  "Cache-Control": "public, s-maxage=300, stale-while-revalidate=60",
};
