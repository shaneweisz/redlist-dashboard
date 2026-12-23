/**
 * Takes places out of a URL before it is sent anywhere (docs/specs/place.md,
 * R14): a place can be where the reader is standing, so analytics records that
 * the Place filter was used (lib/analytics/events.ts) and never where. The
 * dashboard's address carries `place=`, and the checklist it links to carries
 * the same point as `lat`, `lng` and `area`, under the place's `name`. Applied to every URL of every
 * PostHog event: the page's, the referrer's, and a clicked link's.
 */
const LOCATION_PARAMS = ["place", "placeName", "lat", "lng", "area", "name"];

/** A query parameter's name; as written when it isn't valid percent-encoding. */
function paramName(part: string): string {
  const raw = part.split("=")[0];
  try {
    return decodeURIComponent(raw.replace(/\+/g, " "));
  } catch {
    return raw;
  }
}

/** The URL without its location parameters; anything that isn't a URL with a query comes back as it was. */
export function scrubLocation(url: string): string {
  const q = url.indexOf("?");
  if (q === -1) return url;
  const hash = url.indexOf("#", q);
  const parts = url.slice(q + 1, hash === -1 ? undefined : hash).split("&");
  const kept = parts.filter((part) => !LOCATION_PARAMS.includes(paramName(part)));
  if (kept.length === parts.length) return url;
  return url.slice(0, q) + (kept.length ? `?${kept.join("&")}` : "") + (hash === -1 ? "" : url.slice(hash));
}

/** The event properties that hold a URL of this site. */
const URL_PROPERTIES = ["$current_url", "$referrer", "$initial_current_url", "$initial_referrer", "$prev_pageview_url", "$session_entry_url", "$session_entry_referrer"];

/** A clicked link's address, as autocapture writes it into `$elements_chain`: `attr__href="…"`. */
const CHAIN_HREF = /(attr__href=")((?:[^"\\]|\\.)*)(")/g;

/**
 * An event's properties (or its `$set`/`$set_once`) with places taken out of
 * every URL: the named URL properties, and the links autocapture records of
 * a click (`$elements[].attr__href`, `$elements_chain`).
 */
export function scrubLocationProperties<T extends Record<string, unknown> | undefined>(properties: T): T {
  if (!properties) return properties;
  const props = properties as Record<string, unknown>;
  for (const key of URL_PROPERTIES) {
    const value = props[key];
    if (typeof value === "string") props[key] = scrubLocation(value);
  }
  const elements = props.$elements;
  if (Array.isArray(elements)) {
    for (const el of elements) {
      if (el && typeof el === "object" && typeof (el as Record<string, unknown>).attr__href === "string") {
        (el as Record<string, unknown>).attr__href = scrubLocation((el as Record<string, string>).attr__href);
      }
    }
  }
  if (typeof props.$elements_chain === "string") {
    props.$elements_chain = props.$elements_chain.replace(CHAIN_HREF, (_, a: string, href: string, b: string) => a + scrubLocation(href) + b);
  }
  return properties;
}
