/**
 * GET /api/narrative-search?q=&limit=&offset=&fuzzy=&taxa=
 *
 * The assessments answering `q`, best first, with the field and the sentence
 * that answers it. The query is a small language rather than a checkbox — see
 * lib/redlist/narrative-query.ts — so quoting, excluding, alternatives and
 * prefixes all arrive in `q` itself. `fuzzy=true` also matches words a letter
 * away from the ones typed. `taxa` is the dashboard's own taxon token (the same
 * one the home page's `taxa=` carries, including a live-drilldown one like
 * `flowering_plants~dioscoreales~dioscoreaceae`), narrowing the search to that
 * group.
 *
 * See lib/data/narratives-duckdb.ts for why this reads a term index rather than
 * the prose, and scripts/narratives/build-narratives.ts for how the three files are built.
 */
import { NextRequest, NextResponse } from "next/server";
import { CACHE_1H } from "@/lib/cache-headers";
import { searchNarratives } from "@/lib/data/narratives-duckdb";
import { apiError, parseIntParam } from "@/lib/api-response";

/** The query language caps at eight terms (narrative-query.ts); nothing real is longer. */
const MAX_QUERY_LENGTH = 300;

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const q = (sp.get("q") ?? "").trim();
  if (q.length < 2 || q.length > MAX_QUERY_LENGTH) {
    return NextResponse.json(
      { error: `q is required, and must be between 2 and ${MAX_QUERY_LENGTH} characters` },
      { status: 400 }
    );
  }
  // Whole numbers or nothing: a NaN here used to reach the SQL as "LIMIT NaN".
  const limit = parseIntParam(sp.get("limit"), { def: 20, min: 1, max: 50, clamp: true });
  const offset = parseIntParam(sp.get("offset"), { def: 0, min: 0, max: 1_000_000 });
  if (limit == null || offset == null) {
    return NextResponse.json({ error: "limit and offset must be whole numbers" }, { status: 400 });
  }

  try {
    const started = Date.now();
    const result = await searchNarratives({
      query: q,
      limit,
      offset,
      fuzzy: sp.get("fuzzy") === "true",
      taxa: sp.get("taxa"),
    });
    return NextResponse.json({ ...result, ms: Date.now() - started }, { headers: CACHE_1H });
  } catch (error) {
    // Reported and answered without a cache header, so the next request asks again.
    return apiError("narrative-search", error, { message: "Search failed" });
  }
}
