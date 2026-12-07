/**
 * What every API route shares about answering: how a failure is reported, how
 * a response only some users may see is cached, and how a numeric query
 * parameter is read.
 */
import * as Sentry from "@sentry/nextjs";
import { NextResponse } from "next/server";

/**
 * A route's failure: reported to Sentry, logged, and answered with a short
 * message of our own.
 *
 * Routes catch their errors to answer in JSON, so instrumentation.ts's
 * onRequestError (uncaught errors only) never sees them: without the capture
 * here a failing route is invisible. The error's own message stays out of the
 * response because a DuckDB or S3 error names the bucket and the object path.
 *
 * Never cached: no Cache-Control, so the next request tries again.
 */
export function apiError(
  route: string,
  error: unknown,
  { status = 500, message }: { status?: number; message?: string } = {},
): NextResponse {
  console.error(`${route} failed:`, error);
  Sentry.captureException(error, { tags: { route } });
  return NextResponse.json({ error: message ?? `${route} failed` }, { status });
}

/**
 * Report a failure a route recovers from (it answers with less, or with a
 * fallback), so the fallback is not the only trace of it.
 */
export function reportDegraded(route: string, error: unknown): void {
  console.error(`${route} degraded:`, error);
  Sentry.captureException(error, { tags: { route, degraded: "true" } });
}

/**
 * Cache headers for a response that depends on who is asking (the admin-only
 * map layers). The CDN keys its cache on the URL, not the cookie, so a
 * `public, s-maxage` answer to an admin would be served to everyone after:
 * these keep it in that one browser.
 */
export const GATED_CACHE_1H = {
  "Cache-Control": "private, max-age=3600",
  Vary: "Cookie",
} as const;

/** JSON for a signed-in audience: cached by their browser only. */
export function gatedJson(data: unknown): NextResponse {
  return NextResponse.json(data, { headers: GATED_CACHE_1H });
}

/**
 * An integer query parameter. Absent gives `def`; anything that is not a whole
 * number in [min, max] gives null, for the route to answer 400 (or pass
 * `clamp` to pull an out-of-range number to the nearest bound instead).
 *
 * `parseInt` alone let "12abc" through as 12 and turned "abc" into a NaN that
 * reached SQL and upstream URLs.
 */
export function parseIntParam(
  value: string | null | undefined,
  { def, min = 0, max = Number.MAX_SAFE_INTEGER, clamp = false }: { def: number; min?: number; max?: number; clamp?: boolean },
): number | null {
  if (value == null || value === "") return def;
  if (!/^-?\d+$/.test(value.trim())) return null;
  const n = Number(value);
  if (!Number.isSafeInteger(n)) return null;
  if (n < min) return clamp ? min : null;
  if (n > max) return clamp ? max : null;
  return n;
}

/** A positive whole number (an assessment id, a SIS id), or null. */
export function parseId(value: string | null | undefined): number | null {
  if (value == null || !/^\d+$/.test(value)) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}
