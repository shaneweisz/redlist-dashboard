import { NextRequest, NextResponse } from "next/server";
import { getColSourceShares } from "@/lib/data/col-source-shares";
import { CACHE_1H } from "@/lib/cache-headers";
import { apiError } from "@/lib/api-response";

// The "# Described Species" popover's Source line: a taxon's described species
// by the Catalogue of Life source they come from (col-source-shares.ts),
// fetched when the popover opens.
export async function GET(request: NextRequest) {
  const nodeId = request.nextUrl.searchParams.get("nodeId");
  if (!nodeId) {
    return NextResponse.json({ error: "Missing nodeId parameter" }, { status: 400 });
  }

  try {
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
