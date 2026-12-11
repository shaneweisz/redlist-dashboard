import { NextRequest, NextResponse } from "next/server";
import { getSynonyms } from "@/lib/data/species-duckdb";
import { CACHE_1H } from "@/lib/cache-headers";
import { apiError, parseId } from "@/lib/api-response";

// Synonyms + accepted name (and an assessed species' match_note) for the detail panel's Taxonomy tab.
// ?col=<col_id> (NE rows carry it) or ?sis=<sis_taxon_id> (assessed).
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const col = sp.get("col");
  const sisRaw = sp.get("sis");
  const sis = parseId(sisRaw);
  if ((!col && sis == null) || (col && !/^[A-Za-z0-9]{1,20}$/.test(col))) {
    return NextResponse.json({ error: "Provide ?col or ?sis" }, { status: 400 });
  }
  try {
    const data = await getSynonyms({ col, sis });
    return NextResponse.json(data, { headers: CACHE_1H });
  } catch (error) {
    // Reported and answered without a cache header, so the next request asks again.
    return apiError("synonyms", error, { message: "Synonyms lookup failed" });
  }
}
