/**
 * The papers naming a species in their title or abstract, newest first: the
 * Literature tab's main list (lib/literature/papers.ts). At most the newest
 * hundred or so, in one answer; the tab pages through them itself.
 *
 *   sis | col      the species, as /api/literature-link takes it
 *   name           its scientific name, searched for papers newer than the sync
 *   assessmentId   the latest assessment, to mark the papers it cites
 */
import { NextRequest, NextResponse } from "next/server";
import { apiError } from "@/lib/api-response";
import { CACHE_1H } from "@/lib/cache-headers";
import { getSpeciesPapers, isComplete } from "@/lib/literature/papers";
import { parseSpeciesParams } from "@/lib/literature/species-params";

export async function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams;
  const name = p.get("name")?.trim() ?? "";
  if (!name || name.length > 200) return NextResponse.json({ error: "name is required" }, { status: 400 });
  const species = parseSpeciesParams(p);
  if (!species) return NextResponse.json({ error: "sis or col is required" }, { status: 400 });
  try {
    const papers = await getSpeciesPapers({ ...species, scientificName: name, assessmentId: p.get("assessmentId") });
    return NextResponse.json(papers, isComplete(papers) ? { headers: CACHE_1H } : undefined);
  } catch (error) {
    return apiError("literature-papers", error, { message: "Literature search failed" });
  }
}
