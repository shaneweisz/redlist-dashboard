import { NextRequest, NextResponse } from "next/server";
import { getColRecord } from "@/lib/data/species-duckdb";
import { CACHE_1H } from "@/lib/cache-headers";
import { apiError } from "@/lib/api-response";

// The Taxonomy tab's one lookup, for a Not Evaluated species: its CoL record's
// name and authorship (an assessed row carries its own). ?col=<col_id>
export async function GET(request: NextRequest) {
  const col = request.nextUrl.searchParams.get("col");
  if (!col || !/^[A-Za-z0-9]{1,20}$/.test(col)) {
    return NextResponse.json({ error: "Provide ?col" }, { status: 400 });
  }
  try {
    return NextResponse.json(await getColRecord(col), { headers: CACHE_1H });
  } catch (error) {
    // Reported and answered without a cache header, so the next request asks again.
    return apiError("synonyms", error, { message: "Taxonomy lookup failed" });
  }
}
