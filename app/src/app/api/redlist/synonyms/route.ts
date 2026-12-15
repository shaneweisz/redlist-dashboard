import { NextRequest, NextResponse } from "next/server";
import { getColRecord, getListAuthorship, type SpeciesSynonyms } from "@/lib/data/species-duckdb";
import { CACHE_1H } from "@/lib/cache-headers";
import { apiError } from "@/lib/api-response";

// The Taxonomy tab's one lookup, for a Not Evaluated species (an assessed row
// carries its own): its CoL record's name and authorship (?col=<col_id>), and
// a mammal's authorship as MDD gives it (?row=<row_key>). Either or both.
export async function GET(request: NextRequest) {
  const col = request.nextUrl.searchParams.get("col");
  const row = request.nextUrl.searchParams.get("row");
  const colOk = !!col && /^[A-Za-z0-9]{1,20}$/.test(col);
  const rowOk = !!row && /^(col|mdd)-[A-Za-z0-9]{1,20}$/.test(row);
  if ((col && !colOk) || (row && !rowOk) || (!colOk && !rowOk)) {
    return NextResponse.json({ error: "Provide ?col or ?row" }, { status: 400 });
  }
  try {
    const [rec, listAuthorship] = await Promise.all([
      colOk ? getColRecord(col!) : Promise.resolve<SpeciesSynonyms>({ col_id: null, accepted_name: null, accepted_authorship: null }),
      rowOk ? getListAuthorship(row!) : Promise.resolve(null),
    ]);
    return NextResponse.json({ ...rec, list_authorship: listAuthorship }, { headers: CACHE_1H });
  } catch (error) {
    // Reported and answered without a cache header, so the next request asks again.
    return apiError("synonyms", error, { message: "Taxonomy lookup failed" });
  }
}
