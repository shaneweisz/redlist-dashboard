/**
 * GET /api/narrative-search/snippets?q=&fuzzy=&ids=1,2,3
 *
 * For each of these assessments, the sentence that best answers `q` and the
 * section it is in: what a species row shows under its name while the
 * dashboard's Assessment text filter is on. Asked for the rows on screen only,
 * since a filter can match tens of thousands of assessments and nobody reads
 * past the first page.
 */
import { NextRequest, NextResponse } from "next/server";
import { CACHE_1H } from "@/lib/cache-headers";
import { narrativeSnippets } from "@/lib/data/narratives-duckdb";
import { apiError } from "@/lib/api-response";
import { MAX_TEXT_QUERY_LENGTH } from "@/lib/redlist/narrative-query";

/** A page of the species list, with room to spare. */
const MAX_IDS = 100;

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const q = (sp.get("q") ?? "").trim();
  if (q.length < 2 || q.length > MAX_TEXT_QUERY_LENGTH) {
    return NextResponse.json(
      { error: `q is required, and must be between 2 and ${MAX_TEXT_QUERY_LENGTH} characters` },
      { status: 400 }
    );
  }
  const raw = (sp.get("ids") ?? "").split(",").filter(Boolean);
  const ids = raw.map(Number);
  if (ids.length === 0 || ids.length > MAX_IDS || ids.some((n) => !Number.isSafeInteger(n) || n <= 0)) {
    return NextResponse.json(
      { error: `ids must be 1 to ${MAX_IDS} positive whole numbers, comma-separated` },
      { status: 400 }
    );
  }
  try {
    const hits = await narrativeSnippets({ query: q, fuzzy: sp.get("fuzzy") === "true", ids });
    return NextResponse.json(
      { snippets: hits.map(({ assessment_id, field, snippet }) => ({ assessment_id, field, snippet })) },
      { headers: CACHE_1H }
    );
  } catch (error) {
    return apiError("narrative-search/snippets", error, { message: "Could not load the sentences" });
  }
}
