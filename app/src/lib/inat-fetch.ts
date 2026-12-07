/**
 * iNaturalist's API, server-side: lib/external-fetch.ts with iNaturalist's
 * settings.
 *
 * iNaturalist throttles by address (about a request a second is its stated
 * comfort), so a 429 is ordinary here. One retry rides out a blip; anything
 * still failing after it throws, for the route to answer as an error. It must
 * not become an empty answer: "no photo" and "no observations" are cached at
 * the edge for everyone, and a throttled request is neither.
 */
import { externalJson } from "@/lib/external-fetch";

export const INAT_API = "https://api.inaturalist.org/v1";

export function inatJson<T = unknown>(path: string): Promise<T> {
  return externalJson<T>("iNaturalist", `${INAT_API}${path}`, { timeoutMs: 10_000, retries: 1, backoffMs: 500 });
}
