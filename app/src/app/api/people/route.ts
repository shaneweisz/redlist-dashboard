import { NextRequest, NextResponse } from "next/server";
import { getPeopleIndex } from "@/lib/data/people-index";
import { rankPeople } from "@/lib/people-search";
import { CACHE_1H } from "@/lib/cache-headers";
import { apiError } from "@/lib/api-response";

/** Longer than any credited name. */
const MAX_QUERY_LENGTH = 100;

/** The search box's People suggestions: who is credited on assessments, by name. */
export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get("q") || "";
  if (query.trim().length < 2 || query.length > MAX_QUERY_LENGTH) {
    return NextResponse.json({ people: [] }, { headers: CACHE_1H });
  }
  try {
    const people = rankPeople(await getPeopleIndex(), query, 3);
    return NextResponse.json({ people }, { headers: CACHE_1H });
  } catch (error) {
    return apiError("people", error, { message: "People search failed" });
  }
}
