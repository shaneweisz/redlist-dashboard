/**
 * GET /api/narrative-search/<assessment id>
 *
 * Every narrative field of one assessment, in full — what a search result
 * expands into when a reader wants the rest of the section rather than the
 * sentence around their words.
 *
 * Its own request rather than part of the search: a page of ten results is ten
 * assessments' complete prose, most of which nobody opens.
 */
import { NextRequest, NextResponse } from "next/server";
import { CACHE_1H } from "@/lib/cache-headers";
import { getNarrative } from "@/lib/data/narratives-duckdb";
import { apiError, parseId } from "@/lib/api-response";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ assessmentId: string }> }
) {
  const { assessmentId } = await params;
  const id = parseId(assessmentId);
  if (id == null) {
    return NextResponse.json({ error: "assessment id must be a positive integer" }, { status: 400 });
  }

  try {
    const narrative = await getNarrative(id);
    if (!narrative) {
      return NextResponse.json({ error: "No narratives for that assessment" }, { status: 404 });
    }
    return NextResponse.json(narrative, { headers: CACHE_1H });
  } catch (error) {
    // Reported and answered without a cache header, so the next request asks again.
    return apiError("narrative-search/[assessmentId]", error, { message: "Could not load the narrative" });
  }
}
