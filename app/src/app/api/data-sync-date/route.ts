import { NextResponse } from "next/server";
import { getDataSyncDate } from "@/lib/data-sync-date";
import { CACHE_1H } from "@/lib/cache-headers";
import { apiError } from "@/lib/api-response";

export async function GET() {
  try {
    return NextResponse.json({ dataAsOf: getDataSyncDate().toISOString() }, { headers: CACHE_1H });
  } catch (error) {
    // Reported and answered without a cache header, so the next request asks again.
    return apiError("data-sync-date", error, { message: "data-sync-date failed" });
  }
}
