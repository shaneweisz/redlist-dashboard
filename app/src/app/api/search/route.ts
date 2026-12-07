import { NextRequest, NextResponse } from "next/server";
import { searchSpecies, suggestTaxa } from "@/lib/data/species-duckdb";
import { CACHE_5M } from "@/lib/cache-headers";
import { apiError, parseIntParam } from "@/lib/api-response";

/** Longer than any scientific or common name. */
const MAX_QUERY_LENGTH = 100;

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const query = searchParams.get("q") || "";
  const limit = parseIntParam(searchParams.get("limit"), { def: 10, min: 1, max: 50, clamp: true }) ?? 10;

  // Over the cap is answered like too short: nothing to find. A name that long
  // matches nothing, and unmatched queries are the ones that fall through to
  // the full scans of species/ and the synonym index.
  if (query.length < 2 || query.length > MAX_QUERY_LENGTH) {
    return NextResponse.json({ results: [], taxa: [] }, { headers: CACHE_5M });
  }

  try {
    // Species hits and higher-rank taxon suggestions scan the same warm parquets;
    // run them together so the dropdown can pin "Browse Felidae →" above the species.
    const [results, taxa] = await Promise.all([
      searchSpecies(query, limit),
      suggestTaxa(query),
    ]);
    return NextResponse.json({ results, taxa }, { headers: CACHE_5M });
  } catch (error) {
    // Reported and answered without a cache header, so the next request asks again.
    return apiError("search", error, { message: "Search failed" });
  }
}
