import posthog from "posthog-js";
import { TRACKED_FILTER_PARAMS } from "@/lib/filter-params";

/**
 * Product analytics for #524: which searches people run, and which filters they
 * actually reach for.
 *
 * These events are ANONYMOUS for everyone and need no consent. PostHog runs in
 * `persistence: "memory"` (see components/PostHogProvider.tsx) — no identifier
 * is stored on the device, so nothing here is tied to a person. That is
 * deliberate rather than incidental, and it is why these events survived the
 * removal of session recording in #537: they were never the part that needed
 * asking permission for, and they answer "which filters are popular?" across
 * all traffic rather than a signed-in slice of it.
 *
 * Values are captured only where a value is low-cardinality and about a
 * *species*, never about a person — see FILTER_VALUE_SAFE.
 */

/** No-op rather than a crash when PostHog isn't configured (local dev, CI). */
const enabled = () =>
  typeof window !== "undefined" && !!process.env.NEXT_PUBLIC_POSTHOG_KEY;

/**
 * URL params that are filters worth counting, mapped to the event-facing name.
 *
 * Read off the filter schema (lib/filter-params.ts), where each counted
 * parameter names its event and its value policy beside the filter itself.
 * Deliberately a subset of OWN_PARAM_NAMES: the schema also carries pure view
 * state (`layout`, `tab`, `sort`, `mapview`, the open `species`), which says
 * nothing about which *filters* are popular and would bury the signal in
 * navigation noise, so those entries declare nothing to track.
 */
export const FILTER_PARAMS: Record<string, string> = Object.fromEntries(
  TRACKED_FILTER_PARAMS.map((t) => [t.param, t.event])
);

/**
 * Filters whose VALUE may be captured alongside the name: the ones the schema
 * marks "recorded". Every counted filter states its policy there (there is no
 * default), and the reasons for withholding (names of real people; opaque
 * generated ids) are on the schema's ValuePolicy. The test beside this module
 * lists the withheld parameters by name, so a change of policy is a change to
 * that test.
 */
const FILTER_VALUE_SAFE = new Set(
  TRACKED_FILTER_PARAMS.filter((t) => t.values === "recorded").map((t) => t.param)
);

/** A value long enough to be a pasted list is truncated rather than stored whole. */
const MAX_VALUE_LENGTH = 100;

/**
 * Which filter params are set in a query string, and (where safe) to what.
 *
 * Reads the URL rather than the hook's state object so it stays decoupled from
 * that ~50-field shape: a new filter param becomes countable by naming its
 * event in the filter schema, with no risk of reading a field that no longer
 * exists.
 */
export function activeFilters(search: string): Record<string, string | null> {
  const params = new URLSearchParams(search);
  const active: Record<string, string | null> = {};

  for (const [param, name] of Object.entries(FILTER_PARAMS)) {
    const raw = params.get(param);
    if (raw === null || raw === "") continue;
    // `endemics` is a flag: present-but-"0" is off, not a filter in use.
    if (param === "endemics" && raw !== "1") continue;
    active[name] = FILTER_VALUE_SAFE.has(param)
      ? raw.slice(0, MAX_VALUE_LENGTH)
      : null;
  }

  return active;
}

/**
 * Filters present in `next` but not in `previous` — i.e. just switched on.
 *
 * Only transitions are reported. Counting every URL write instead would rank
 * filters by how much the user fiddled with the rest of the page while one
 * happened to be set, which is not popularity.
 */
export function newlyApplied(
  previous: Record<string, string | null>,
  next: Record<string, string | null>
): Array<{ filter: string; value: string | null }> {
  return Object.entries(next)
    .filter(([name, value]) => !(name in previous) || previous[name] !== value)
    .map(([filter, value]) => ({ filter, value }));
}

/** The filters seen at the last URL write. */
let lastSeen: Record<string, string | null> = {};

/**
 * Establishes the baseline without emitting anything.
 *
 * Called on mount: filters that arrived in a shared link were chosen by whoever
 * built the link, not by the person opening it, so counting them would let one
 * widely-shared URL look like a popular filter.
 */
export function primeFilterBaseline(search: string): void {
  lastSeen = activeFilters(search);
}

/** Diffs against the baseline and captures one event per newly-applied filter. */
export function reportFilterUsage(search: string): void {
  const next = activeFilters(search);
  const previous = lastSeen;
  lastSeen = next;

  if (!enabled()) return;

  for (const { filter, value } of newlyApplied(previous, next)) {
    posthog.capture("filter_applied", {
      filter,
      ...(value === null ? {} : { value }),
    });
  }
}

/**
 * Tags the rest of this page's events as the dashboard's own traffic, so
 * analysis can leave it out. Called once /api/auth/me says the signed-in
 * account is internal; events sent before that answer (the first pageview) go
 * untagged.
 */
export function markInternalTraffic(): void {
  if (!enabled()) return;
  posthog.register({ internal: true });
}

/** Test seam: drop the remembered baselines. */
export function resetFilterBaselines(): void {
  lastSeen = {};
}

// --- Search --------------------------------------------------------------

/**
 * The URL PostHog SHOULD record for a search event, with the query in it.
 *
 * PostHog auto-captures `$current_url` by reading the DOM at capture time, but
 * these events fire before the SPA has written the new URL — so the value it
 * grabs is the URL from *before* the search, with no search term in it (#546).
 * Passing `$current_url` explicitly overrides the SDK's guess, so we rebuild it
 * from the current location with the `search` param set to the settled query,
 * matching what the address bar reads once navigation lands.
 *
 * Returns undefined when there is no usable location (SSR, or a malformed href),
 * so the caller can omit the key and let the SDK fall back to its own detection.
 */
function searchCurrentUrl(query: string): string | undefined {
  if (typeof window === "undefined" || !window.location) return undefined;
  try {
    const url = new URL(window.location.href);
    url.searchParams.set("search", query);
    return url.toString();
  } catch {
    return undefined;
  }
}

/**
 * A search the user actually acted on — the highest-signal thing the search box
 * produces, because the chosen result says what the query MEANT.
 *
 * Note what is not captured: the box refetches on a 250ms debounce, so logging
 * every request would record "P", "Pa", "Pan", "Pant"… and rank prefixes rather
 * than searches. Only settled queries are recorded, here and in
 * captureSearchNoResults.
 */
export function captureSearchResultSelected(params: {
  query: string;
  resultName: string;
  /**
   * "species" picks one species; "taxon" browses a whole group, and
   * "specialist_group" an SSC Specialist Group's species; "country" lists
   * a country's species; "person" a credited person's (resultCategory: which
   * credit line); "text" searches assessment text. The last two are recorded
   * without the query or the name.
   */
  resultType: "species" | "taxon" | "specialist_group" | "country" | "person" | "text";
  resultCategory: string | null;
  rank: number;
}): void {
  if (!enabled()) return;
  // A person's name, or assessment text that could name anyone, is never
  // recorded: only that the suggestion was used (as the credit and text filters
  // themselves are counted). Kept out of $current_url too, where the SDK's own
  // guess is the page before the search, with no name in it.
  const withheld = params.resultType === "person" || params.resultType === "text";
  const currentUrl = withheld ? undefined : searchCurrentUrl(params.query);
  posthog.capture("search_result_selected", {
    ...(currentUrl ? { $current_url: currentUrl } : {}),
    query: withheld ? "withheld" : params.query.slice(0, MAX_VALUE_LENGTH),
    result_name: withheld ? "withheld" : params.resultName,
    result_type: params.resultType,
    result_category: params.resultCategory,
    // 0-based position in the dropdown: a high rank means the right answer was
    // buried, which is a ranking bug rather than a user error.
    rank: params.rank,
  });
}

/**
 * A settled query that found nothing — the most directly actionable search
 * signal there is, since each one is a name the dashboard could not resolve.
 */
export function captureSearchNoResults(query: string): void {
  if (!enabled()) return;
  // The box also finds people, so a query written the way credits are
  // ("Smith, J.", "Smith J.") is a person's name: counted, never recorded, as a
  // picked person is (captureSearchResultSelected). A species or taxon name has
  // neither a comma nor a lone initial.
  if (looksLikePersonName(query)) {
    posthog.capture("search_no_results", { query: "withheld" });
    return;
  }
  const currentUrl = searchCurrentUrl(query);
  posthog.capture("search_no_results", {
    ...(currentUrl ? { $current_url: currentUrl } : {}),
    query: query.slice(0, MAX_VALUE_LENGTH),
  });
}

/**
 * A comma, or a lone initial after a word ("Smith J.", "smith j"): how a
 * credited name is written, typed in either case. An abbreviated genus
 * ("P. leo") starts with its initial, so it still counts as a species. A bare
 * surname can't be told from a species or common name, and is recorded.
 */
export function looksLikePersonName(query: string): boolean {
  return /,/.test(query) || /\S\s+\p{L}\.?(\s|$)/u.test(query.trim());
}
