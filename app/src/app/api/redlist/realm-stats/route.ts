import { NextRequest, NextResponse } from "next/server";
import { getRealmRows, getRealmStats } from "@/lib/data/scoped-taxa-summary-duckdb";
import { REALMS } from "@/lib/realms";
import { getPrecomputedRealmStats } from "@/lib/data/species-store";
import { CACHE_1H } from "@/lib/cache-headers";
import { apiError } from "@/lib/api-response";
import { parseRegion, REGION_PARAM } from "@/lib/region-scope";

/**
 * The Realm view's rows (Terrestrial, Freshwater, Marine): assessed species
 * and how many are outdated, per realm, plus `all`. Read from the sync's
 * summaries/realm-stats.json; a sync from before that file is counted live
 * over assessed.parquet in R2 (about 3s cold), with the same SQL
 * (lib/data/realm-stats.ts). `rows`: per realm, the taxa it opens into, each
 * with its % assessed there (getRealmRows), from realm-summary.json.
 * With `scope=` (a region, lib/region-scope.ts): that region's assessments,
 * counted live (the precomputed files are global), without the % assessed.
 */
export async function GET(request: NextRequest) {
  try {
    const region = parseRegion(request.nextUrl.searchParams.get(REGION_PARAM));
    const stats = (region ? null : getPrecomputedRealmStats()) ?? await getRealmStats(region);
    const rows = Object.fromEntries(await Promise.all(REALMS.map(async (r) => [r, await getRealmRows(r, region)] as const)));
    return NextResponse.json({ stats, rows }, { headers: CACHE_1H });
  } catch (error) {
    // Reported and answered without a cache header, so the next request asks again.
    return apiError("redlist/realm-stats", error, { message: "Realm stats failed" });
  }
}
