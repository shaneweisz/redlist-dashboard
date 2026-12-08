import { NextRequest, NextResponse } from "next/server";
import { CACHE_1H } from "@/lib/cache-headers";
import { apiError, parseId } from "@/lib/api-response";
import { inatJson } from "@/lib/inat-fetch";

// How many of an iNaturalist taxon's observations are research grade. The
// taxon record (which /api/inat/thumbnail already reads) has only the total,
// across every quality grade. Only the GBIF tab's "no GBIF match" note asks,
// and only when that total is above zero, so this is a rare call; proxied so
// repeat visits share the edge cache.

export async function GET(request: NextRequest) {
  const taxonId = parseId(request.nextUrl.searchParams.get("taxon_id"));
  if (taxonId == null) {
    return NextResponse.json({ error: "taxon_id must be a positive integer" }, { status: 400 });
  }

  try {
    // per_page=0: the count alone, no observations.
    const data = await inatJson<{ total_results?: number }>(
      `/observations?taxon_id=${taxonId}&quality_grade=research&per_page=0`
    );
    return NextResponse.json({ researchGradeCount: data.total_results ?? 0 }, { headers: CACHE_1H });
  } catch (error) {
    // Uncached, so the next request asks again rather than serving a throttle as "0".
    return apiError("inat/research-grade-count", error, { message: "Could not load the iNaturalist count", status: 502 });
  }
}
