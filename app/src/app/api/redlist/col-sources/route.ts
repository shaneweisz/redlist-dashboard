import { NextRequest, NextResponse } from "next/server";
import { getColSourceShares, getColSourceSpecies } from "@/lib/data/col-source-shares";
import { CACHE_1H } from "@/lib/cache-headers";
import { apiError } from "@/lib/api-response";

// The "# Described Species" popover's Source line (col-source-shares.ts),
// fetched when the popover opens:
//   ?nodeId=           a taxon's described species by Catalogue of Life source
//   ?nodeId=&source=   one page of those from one source (&q= &sort=name|year
//                      &dir=asc|desc &offset= &limit=), the list behind its count
export async function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams;
  const nodeId = p.get("nodeId");
  if (!nodeId) {
    return NextResponse.json({ error: "Missing nodeId parameter" }, { status: 400 });
  }
  const source = p.get("source");

  try {
    if (source) {
      const page = await getColSourceSpecies(nodeId, source, {
        q: p.get("q") ?? undefined,
        sort: p.get("sort") === "name" ? "name" : "year",
        dir: p.get("dir") === "asc" ? "asc" : "desc",
        offset: Number(p.get("offset")) || 0,
        limit: Number(p.get("limit")) || undefined,
      });
      if (!page) return NextResponse.json({ error: "Unknown node" }, { status: 404 });
      return NextResponse.json(page, { headers: CACHE_1H });
    }
    const sources = await getColSourceShares(nodeId);
    if (!sources) {
      return NextResponse.json({ error: "Unknown node" }, { status: 404 });
    }
    return NextResponse.json({ sources }, { headers: CACHE_1H });
  } catch (error) {
    // Reported and answered without a cache header, so the next request asks again.
    return apiError("col-sources", error, { message: "Source lookup failed" });
  }
}
