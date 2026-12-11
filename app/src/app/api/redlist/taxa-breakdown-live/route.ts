import { NextRequest, NextResponse } from "next/server";
import { getLiveBreakdown } from "@/lib/data/live-breakdown";
import { CACHE_1H } from "@/lib/cache-headers";
import { apiError } from "@/lib/api-response";

// The "# Described Species" popover's counts for a dynamic node (live-breakdown.ts),
// fetched when the popover opens.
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
    return NextResponse.json({ breakdown: result.breakdown }, { headers: CACHE_1H });
  } catch (error) {
    // Reported and answered without a cache header, so the next request asks again.
    return apiError("taxa-breakdown-live", error, { message: "Breakdown failed" });
  }
}
