/**
 * One way to call somebody else's API from the server.
 *
 * Every service this app reads (GBIF, iNaturalist, ChecklistBank, Species+,
 * the IUCN API, EOL) is free or keyed to us, and reached from Vercel's shared
 * egress addresses. So each request says who it is, gives up after a bounded
 * wait (a hung upstream otherwise holds the function until the platform kills
 * it), and backs off when told to. What differs per caller is passed in: how
 * long to wait, whether to retry, and which statuses are worth retrying.
 *
 * A failed call is never turned into data here: a non-OK status comes back as
 * the Response (externalFetch) or is thrown (externalJson), and each caller
 * decides what "not found" means for its own upstream.
 */

/** Who we are, for anyone reading an upstream's logs. */
export const USER_AGENT =
  "RedListDashboard/1.0 (+https://github.com/shaneweisz/redlist-dashboard; mailto:sw984@cam.ac.uk)";

export const DEFAULT_TIMEOUT_MS = 10_000;

export interface ExternalFetchOptions {
  headers?: Record<string, string>;
  /** Per attempt. */
  timeoutMs?: number;
  /** Extra attempts after the first; 0 asks once. */
  retries?: number;
  /** First wait between attempts; doubles each time. */
  backoffMs?: number;
  /** Which statuses are transient. Default: 429 and 5xx. */
  retryOn?: (status: number) => boolean;
  /** The caller's own deadline, on top of the per-attempt timeout. */
  signal?: AbortSignal;
}

/** An upstream answered, but not with a 2xx. */
export class UpstreamError extends Error {
  constructor(
    readonly service: string,
    readonly status: number,
  ) {
    // The status goes in the message because `statusText` is empty over
    // HTTP/2, which is what Node's fetch negotiates.
    super(`${service} returned HTTP ${status}`);
    this.name = "UpstreamError";
  }
}

const transient = (status: number) => status === 429 || status >= 500;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * One request, identified and bounded. Resolves with the last Response,
 * whatever its status; rejects only when no response arrived at all (a dropped
 * connection or the timeout) on the final attempt.
 *
 * `Retry-After` is obeyed when the upstream sends one, up to five seconds: it
 * knows better than our arithmetic how long it wants to be left alone.
 */
export async function externalFetch(url: string, options: ExternalFetchOptions = {}): Promise<Response> {
  const { timeoutMs = DEFAULT_TIMEOUT_MS, retries = 0, backoffMs = 400, retryOn = transient } = options;
  for (let attempt = 0; ; attempt++) {
    const last = attempt >= retries;
    let response: Response;
    try {
      const timeout = AbortSignal.timeout(timeoutMs);
      response = await fetch(url, {
        headers: { Accept: "application/json", "User-Agent": USER_AGENT, ...options.headers },
        cache: "no-store",
        signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout,
      });
    } catch (err) {
      // A connection that drops before any status is as transient as a 503.
      // The caller's own abort is not: it asked us to stop.
      if (last || options.signal?.aborted) throw err;
      await sleep(2 ** attempt * backoffMs);
      continue;
    }
    if (response.ok || last || !retryOn(response.status)) return response;

    const retryAfter = Number(response.headers?.get?.("Retry-After"));
    await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1000, 5_000) : 2 ** attempt * backoffMs);
  }
}

/** As externalFetch, for a JSON body: anything but a 2xx throws UpstreamError. */
export async function externalJson<T = unknown>(
  service: string,
  url: string,
  options: ExternalFetchOptions = {},
): Promise<T> {
  const response = await externalFetch(url, options);
  if (!response.ok) throw new UpstreamError(service, response.status);
  return (await response.json()) as T;
}
