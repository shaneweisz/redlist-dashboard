import { NextRequest, NextResponse } from "next/server";
import { getColRecord, getRedListNames } from "@/lib/data/species-duckdb";
import { getTaxonomicNotes } from "@/lib/data/narratives-duckdb";
import { CACHE_1H } from "@/lib/cache-headers";
import { apiError, parseId, reportDegraded } from "@/lib/api-response";

// The detail panel's Taxonomy tab, beyond what the list row carries: the CoL
// record the species is in, and for an assessed species the Red List's side, its
// names from the sync and its taxonomic notes from the release's narratives.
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
    const [data, names] = await Promise.all([getColRecord({ col, sis }), sis != null ? getRedListNames(sis) : null]);
    // The notes are a nicety: a narratives file that can't be read costs them,
    // not the tab, and that answer isn't cached, so the next open asks again.
    let degraded = false;
    const notes = names?.assessmentId != null
      ? await getTaxonomicNotes(names.assessmentId).catch((e) => { reportDegraded("synonyms", e); degraded = true; return null; })
      : null;
    const redlist = names ? { authority: names.authority, synonyms: names.synonyms, notes } : null;
    return NextResponse.json({ ...data, redlist }, degraded ? undefined : { headers: CACHE_1H });
  } catch (error) {
    // Reported and answered without a cache header, so the next request asks again.
    return apiError("synonyms", error, { message: "Taxonomy lookup failed" });
  }
}
