import { NextResponse } from "next/server";
import { getRealmStats } from "@/lib/data/scoped-taxa-summary-duckdb";
import { getPrecomputedRealmStats } from "@/lib/data/species-store";
import { CACHE_1H } from "@/lib/cache-headers";
import { apiError } from "@/lib/api-response";

/**
 * The Realm view's rows (Terrestrial, Freshwater, Marine): assessed species
 * and how many are outdated, per realm, plus `all`. Read from the sync's
 * summaries/realm-stats.json; a sync from before that file is counted live
 * over assessed.parquet in R2 (about 3s cold), with the same SQL
 * (lib/data/realm-stats.ts).
 */
export async function GET() {
  try {
    const stats = getPrecomputedRealmStats() ?? await getRealmStats();
    return NextResponse.json({ stats }, { headers: CACHE_1H });
  } catch (error) {
    // Reported and answered without a cache header, so the next request asks again.
    return apiError("redlist/realm-stats", error, { message: "Realm stats failed" });
  }
}
