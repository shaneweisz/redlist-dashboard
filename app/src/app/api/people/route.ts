import { NextRequest, NextResponse } from "next/server";
import { getPeopleIndex } from "@/lib/data/people-index";
import { rankPeople } from "@/lib/people-search";
import { PEOPLE_LIMIT } from "@/lib/people-search-client";
import { CACHE_1H } from "@/lib/cache-headers";
import { apiError } from "@/lib/api-response";

/** Longer than any credited name. */
const MAX_QUERY_LENGTH = 100;

/** The search box's People suggestions: who is credited on assessments, by name. */
export async function GET(request: NextRequest) {
  // The search box asks this as soon as it is focused, so the index is built
  // before the first name is typed. Never cached: it is the request that builds.
  if (request.nextUrl.searchParams.get("warm")) {
    try {
      await getPeopleIndex();
    } catch {
      // the first real query will report it
    }
    return NextResponse.json({ people: [] }, { headers: { "Cache-Control": "no-store" } });
  }
  const query = request.nextUrl.searchParams.get("q") || "";
  if (query.trim().length < 2 || query.length > MAX_QUERY_LENGTH) {
    return NextResponse.json({ people: [] }, { headers: CACHE_1H });
  }
  try {
    const people = rankPeople(await getPeopleIndex(), query, PEOPLE_LIMIT);
    return NextResponse.json({ people }, { headers: CACHE_1H });
  } catch (error) {
    return apiError("people", error, { message: "People search failed" });
  }
}
