/**
 * Takes the Place filter out of a URL before it is sent anywhere
 * (docs/specs/place.md, R14): a place can be where the reader is standing, so
 * analytics records that the filter was used (lib/analytics/events.ts) and
 * never where. Applied to every URL property of every PostHog event, since the
 * page's own address carries `place=`.
 */
const LOCATION_PARAMS = ["place", "placeName"];

/** The URL without `place` and `placeName`; anything that isn't a URL with a query comes back as it was. */
export function scrubLocation(url: string): string {
  const q = url.indexOf("?");
  if (q === -1) return url;
  const hash = url.indexOf("#", q);
  const query = url.slice(q + 1, hash === -1 ? undefined : hash);
  const kept = query.split("&").filter((part) => !LOCATION_PARAMS.includes(decodeURIComponent(part.split("=")[0])));
  if (kept.length === query.split("&").length) return url;
  return url.slice(0, q) + (kept.length ? `?${kept.join("&")}` : "") + (hash === -1 ? "" : url.slice(hash));
}

/** The event properties that hold a URL of this site. */
const URL_PROPERTIES = ["$current_url", "$referrer", "$initial_current_url", "$initial_referrer", "$prev_pageview_url", "$session_entry_url", "$session_entry_referrer"];

/** An event's properties (or its `$set`/`$set_once`) with the place taken out of every URL. */
export function scrubLocationProperties<T extends Record<string, unknown> | undefined>(properties: T): T {
  if (!properties) return properties;
  for (const key of URL_PROPERTIES) {
    const value = properties[key];
    if (typeof value === "string") (properties as Record<string, unknown>)[key] = scrubLocation(value);
  }
  return properties;
}
