import { NextResponse } from "next/server";
import { warmConnection } from "@/lib/data/species-duckdb";

/**
 * GET /api/search/warm
 * Primes the DuckDB connection (httpfs load + S3 config), builds the in-memory search
 * index, and walks the no-match fallback tiers once, so the first search isn't paying
 * any of it. Called on page load; the client fires it and ignores the response, so the
 * few seconds this takes on a cold container are invisible.
 */
// The build reads both parquets off R2 and the priming walks two more — comfortably
// under this, but well over the 10s a route gets by default.
export const maxDuration = 60;

export async function GET() {
  try {
    await warmConnection();
  } catch {
    // Best-effort warm-up; the search request will surface any real error.
  }
  // no-store: the point is to reach a function and warm its container. Cached
  // at the edge, most page loads were answered there and warmed nothing.
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
