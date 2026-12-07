/**
 * The IUCN Red List API (v4), server-side: the one place that knows its
 * address, its key and how long to wait for it.
 *
 * Two things read an assessment from it: /api/redlist/assessment/[id] (the Red
 * List tab, through lib/redlist/assessment.ts in the browser) and the
 * literature timeline's reference list (lib/literature/sources/redlist.ts).
 * They used to fetch it separately, with different Authorization forms and no
 * timeout on one of them.
 */
import { externalFetch } from "@/lib/external-fetch";

const API = "https://api.iucnredlist.org/api/v4";
const TIMEOUT_MS = 10_000;

/** The key, or null where none is configured (a preview, a test). */
export function iucnApiKey(): string | null {
  return process.env.RED_LIST_API_KEY || null;
}

/**
 * One assessment, as the API returns it. Resolves with the Response whatever
 * its status, so each caller keeps its own reading of a 404 or a 429; throws
 * if there is no key, or no answer in time.
 */
export function fetchIucnAssessment(assessmentId: number | string, signal?: AbortSignal): Promise<Response> {
  const apiKey = iucnApiKey();
  if (!apiKey) throw new Error("RED_LIST_API_KEY environment variable not set");
  return externalFetch(`${API}/assessment/${encodeURIComponent(String(assessmentId))}`, {
    headers: { Authorization: `Bearer ${apiKey}` },
    timeoutMs: TIMEOUT_MS,
    signal,
  });
}
