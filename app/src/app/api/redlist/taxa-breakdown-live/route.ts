import { NextRequest, NextResponse } from "next/server";
import { getLiveBreakdown } from "@/lib/data/live-breakdown";
import { CACHE_1H } from "@/lib/cache-headers";
import { apiError } from "@/lib/api-response";

// Live, on-demand no-match diagnostic breakdown — see live-breakdown.ts's doc
// comment. Fetched lazily by TaxaSummary.tsx's BreakdownList only when a user
// expands a specific bucket, never eagerly for a whole level.
export async function GET(request: NextRequest) {
  const nodeId = request.nextUrl.searchParams.get("nodeId");
  if (!nodeId) {
    return NextResponse.json({ error: "Missing nodeId parameter" }, { status: 400 });
  }

  try {
    const result = await getLiveBreakdown(nodeId);
    if (!result) {
      return NextResponse.json({ error: "Unknown node" }, { status: 404 });
    }
    // A breakdown computed without its detail tables is still worth showing,
    // but not worth an hour in the edge cache.
    return NextResponse.json({ breakdown: result.breakdown }, result.degraded ? undefined : { headers: CACHE_1H });
  } catch (error) {
    // Reported and answered without a cache header, so the next request asks again.
    return apiError("taxa-breakdown-live", error, { message: "Breakdown failed" });
  }
}
