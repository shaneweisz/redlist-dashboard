import { NextResponse } from "next/server";
import { getRealmStats } from "@/lib/data/scoped-taxa-summary-duckdb";
import { CACHE_1H } from "@/lib/cache-headers";
import { apiError } from "@/lib/api-response";

/**
 * The Realm view's rows (Terrestrial, Freshwater, Marine): assessed species
 * and how many are outdated, per realm, plus `all`. Computed live from
 * assessed.parquet (one small aggregate), so no sync file.
 */
export async function GET() {
  try {
    return NextResponse.json({ stats: await getRealmStats() }, { headers: CACHE_1H });
  } catch (error) {
    // Reported and answered without a cache header, so the next request asks again.
    return apiError("redlist/realm-stats", error, { message: "Realm stats failed" });
  }
}
