import { NextRequest, NextResponse } from "next/server";
import { getColRecord, getListAuthorship, getSourceSpecies, type SpeciesSynonyms } from "@/lib/data/species-duckdb";
import { CACHE_1H } from "@/lib/cache-headers";
import { apiError } from "@/lib/api-response";

// A CoL id, or an id in a list (a POWO id has a hyphen: 961622-1).
const ID = /^[A-Za-z0-9-]{1,24}$/;
/** No species is made of more records than this. */
const MAX_IDS = 12;

// The Taxonomy tab's lookups.
//   ?col=<col_id>&row=<row_key>   a Not Evaluated species (an assessed row carries its own):
//                                 its CoL record's name and authorship, and its authorship as its group's list gives it (MDD's).
//   ?syn_col=<id>…&syn_list=<id>… each source's species (CoL's, the group's list's) (a CoL record resolved to the species CoL files
//                                 it under): its family and its synonyms (getSourceSpecies).
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const synCol = q.getAll("syn_col");
  const synList = q.getAll("syn_list");
  if (synCol.length || synList.length) {
    if (synCol.length + synList.length > MAX_IDS || ![...synCol, ...synList].every((id) => ID.test(id))) {
      return NextResponse.json({ error: "Bad ?syn_col or ?syn_list" }, { status: 400 });
    }
    try {
      return NextResponse.json(await getSourceSpecies(synCol, synList), { headers: CACHE_1H });
    } catch (error) {
      return apiError("synonyms", error, { message: "Taxonomy lookup failed" });
    }
  }
  const col = q.get("col");
  const row = q.get("row");
  const colOk = !!col && ID.test(col);
  const rowOk = !!row && /^[a-z]{1,10}-[A-Za-z0-9-]{1,24}$/.test(row);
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
