import { NextRequest, NextResponse } from "next/server";
import { getCountryStats } from "@/lib/data/species-store";
import { getLiveCountryStats, getRealmCounts, liveWhere } from "@/lib/data/scoped-taxa-summary-duckdb";
import { parseRegion, REGION_PARAM } from "@/lib/region-scope";
import { parseRealms, REALMS_PARAM } from "@/lib/realms";
import { CACHE_1H } from "@/lib/cache-headers";
import { apiError } from "@/lib/api-response";

/**
 * Per-country totals across ALL species (unfiltered by taxon) — the
 * country-view landing page's world map reads this instead of loading the
 * full species dataset client-side just to aggregate it in the browser.
 * Distinct from /api/country/stats, which queries GBIF observation counts
 * (a different data source) per taxon.
 *
 * Under a region scope (?scope=Europe) or a realm (?systems=Freshwater) the
 * totals are computed live: the precomputed file is global and every realm.
 *
 * `?realmCounts` answers the map's Realm picker instead: assessed species per
 * realm in the picked places (`country=`, every place when absent), whatever
 * realm is picked, as `{ realms }`.
 */
export async function GET(request: NextRequest) {
  try {
    const params = request.nextUrl.searchParams;
    const region = parseRegion(params.get(REGION_PARAM));
    if (params.has("realmCounts")) {
      const countries = params.get("country")?.split(",").map((c) => c.trim()).filter(Boolean) ?? [];
      const realms = await getRealmCounts(liveWhere(countries, [], region) ?? "TRUE", region);
      return NextResponse.json({ realms }, { headers: CACHE_1H });
    }
    const where = liveWhere([], parseRealms(params.get(REALMS_PARAM)), region);
    const stats = where ? await getLiveCountryStats(where, region) : getCountryStats();
    return NextResponse.json({ stats }, { headers: CACHE_1H });
  } catch (error) {
    // Reported and answered without a cache header, so the next request asks again.
    return apiError("redlist/country-stats", error, { message: "Country stats failed" });
  }
}
