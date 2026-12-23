/**
 * Talking to GBIF's API like a good citizen.
 *
 * GBIF runs the occurrence API free and unauthenticated for everyone, and asks
 * two things of callers in return: say who you are, and back off when told to.
 * Neither is optional politeness here — this app's requests leave from Vercel's
 * shared egress addresses, so an unidentified caller that retries into a 429 is
 * spending someone else's reputation as well as its own.
 *
 * Identifying ourselves also gives GBIF somewhere to go if we ever do something
 * expensive by accident: a name and a repository in the User-Agent is the
 * difference between a mail asking us to stop and a silent block.
 *
 * The request itself is lib/external-fetch.ts, shared with every other
 * upstream; this file is GBIF's settings for it.
 */
import { externalJson } from "@/lib/external-fetch";

const MAX_RETRIES = 3;
const BACKOFF_MS = 400;
/** A wide facet over a large taxon takes GBIF several seconds; a hung one never answers. */
const TIMEOUT_MS = 25_000;

/**
 * One GBIF request, identified and backed off.
 *
 * 429, 5xx and dropped connections are retried with exponential backoff, and
 * `Retry-After` is obeyed. Everything else throws immediately ("GBIF returned
 * HTTP 400"); retrying a 400 is just asking the same bad question again. A
 * failure always throws: it is never an empty result a caller could cache as a
 * zero.
 */
export function gbifJson(url: string): Promise<unknown> {
  return externalJson("GBIF", url, { retries: MAX_RETRIES, backoffMs: BACKOFF_MS, timeoutMs: TIMEOUT_MS });
}

/**
 * One of many GBIF requests made for one answer (a large place's list, in
 * parts): tried twice, not four times, and ended with the answer's own time.
 */
export function gbifJsonOnce(url: string, signal: AbortSignal): Promise<unknown> {
  return externalJson("GBIF", url, { retries: 1, backoffMs: BACKOFF_MS, timeoutMs: 15_000, signal });
}
