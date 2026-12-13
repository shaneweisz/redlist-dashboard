/**
 * GET /api/narrative-search?q=&fuzzy=&scope=
 *
 * Every current assessment whose text answers `q`, as ids, best first: the
 * global ones, or with `scope` a region's (Europe, Mediterranean, …), as the
 * dashboard's ?scope= reads them. This is
 * what the dashboard's Assessment text filter narrows the species to. The
 * query is a small language rather than a checkbox — see
 * lib/redlist/narrative-query.ts — so quoting, excluding, alternatives and
 * prefixes all arrive in `q` itself. `fuzzy=true` also matches words a letter
 * away from the ones typed.
 *
 * Ids only: the sentences are /api/narrative-search/snippets', for the rows on
 * screen. See lib/data/narratives-duckdb.ts for why this reads a term index
 * rather than the prose, and scripts/narratives/build-narratives.ts for how
 * the files are built.
 */
import { NextRequest, NextResponse } from "next/server";
import { CACHE_1H } from "@/lib/cache-headers";
import { matchNarratives } from "@/lib/data/narratives-duckdb";
import { apiError } from "@/lib/api-response";
import { MAX_TEXT_QUERY_LENGTH } from "@/lib/redlist/narrative-query";
import { parseRegion, REGION_PARAM } from "@/lib/region-scope";

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const q = (sp.get("q") ?? "").trim();
  if (q.length < 2 || q.length > MAX_TEXT_QUERY_LENGTH) {
    return NextResponse.json(
      { error: `q is required, and must be between 2 and ${MAX_TEXT_QUERY_LENGTH} characters` },
      { status: 400 }
    );
  }
  try {
    const started = Date.now();
    const result = await matchNarratives({ query: q, fuzzy: sp.get("fuzzy") === "true", region: parseRegion(sp.get(REGION_PARAM)) });
    return NextResponse.json({ ...result, ms: Date.now() - started }, { headers: CACHE_1H });
  } catch (error) {
    // Reported and answered without a cache header, so the next request asks again.
    return apiError("narrative-search", error, { message: "Search failed" });
  }
}
