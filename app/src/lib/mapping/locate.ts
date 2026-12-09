/**
 * Asking the browser where the reader is, and saying *why* when it won't say.
 *
 * Every failure used to come back as "your browser wouldn't share a location",
 * which on a phone was usually wrong. The common case there was not a refusal
 * at all: `enableHighAccuracy` waits for a GPS fix, which indoors routinely
 * takes longer than the ten seconds allowed, and the timeout was reported as a
 * block. A refusal, when it *is* one, is something the reader can undo, but
 * only if told where — and on an iPhone that is two levels of Settings away,
 * not anything the page can re-prompt for.
 *
 * So: a coarse fix first (Wi-Fi and cell towers answer in a second or two, and
 * are well inside the smallest search radius), GPS only if that fails, and a
 * reason the reader can act on when neither works.
 */

export type LocateFailure =
  /** The page isn't served over HTTPS (e.g. a dev server opened by LAN IP). */
  | "insecure"
  /** No geolocation API at all — some in-app browsers. */
  | "unsupported"
  /** Refused: by the reader, the site setting, or the OS. */
  | "denied"
  /** Asked, allowed, but no fix came back. */
  | "unavailable";

export type LocateResult =
  | { ok: true; lat: number; lng: number; accuracyM: number }
  | { ok: false; reason: LocateFailure };

/** Wi-Fi/cell position: fast, and a few-minutes-old one is fine for a 10 km question. */
const COARSE: PositionOptions = { enableHighAccuracy: false, timeout: 8000, maximumAge: 5 * 60_000 };
/** GPS, when the coarse fix couldn't be had. A cold fix can take a while. */
const FINE: PositionOptions = { enableHighAccuracy: true, timeout: 20000, maximumAge: 60_000 };

const PERMISSION_DENIED = 1;

function once(geo: Geolocation, options: PositionOptions): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => geo.getCurrentPosition(resolve, reject, options));
}

export async function locate(env: {
  geolocation?: Geolocation;
  isSecureContext?: boolean;
} = typeof window === "undefined" ? {} : { geolocation: navigator.geolocation, isSecureContext: window.isSecureContext }): Promise<LocateResult> {
  if (env.isSecureContext === false) return { ok: false, reason: "insecure" };
  const geo = env.geolocation;
  if (!geo) return { ok: false, reason: "unsupported" };
  for (const options of [COARSE, FINE]) {
    try {
      const pos = await once(geo, options);
      return { ok: true, lat: pos.coords.latitude, lng: pos.coords.longitude, accuracyM: pos.coords.accuracy };
    } catch (err) {
      // A refusal won't change on a second ask (and Safari would answer it
      // instantly anyway); only a timeout or a missing fix is worth retrying.
      if ((err as GeolocationPositionError)?.code === PERMISSION_DENIED) return { ok: false, reason: "denied" };
    }
  }
  return { ok: false, reason: "unavailable" };
}

/**
 * Whether the browser has already been told yes for this site, so the map can
 * go there on load without putting a prompt in front of someone who hasn't
 * asked for one. `prompt`, `denied` and "can't tell" (older Safari, in-app
 * browsers) are all "don't".
 */
export async function locationAlreadyGranted(): Promise<boolean> {
  try {
    if (typeof navigator === "undefined" || !navigator.permissions?.query) return false;
    const status = await navigator.permissions.query({ name: "geolocation" as PermissionName });
    return status.state === "granted";
  } catch {
    return false;
  }
}

type Platform = "ios" | "android" | "desktop";

export function platformOf(userAgent: string, maxTouchPoints = 0): Platform {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return "ios";
  // iPadOS reports itself as a Mac; only the touch points give it away.
  if (/Macintosh/i.test(userAgent) && maxTouchPoints > 1) return "ios";
  if (/Android/i.test(userAgent)) return "android";
  return "desktop";
}

/** What to tell the reader, by why it failed and what they're holding. */
export function locateFailureMessage(reason: LocateFailure, platform: Platform): string {
  switch (reason) {
    case "insecure":
      return "Location only works over HTTPS. Open the site at its https:// address (a dev server opened by IP address can't ask).";
    case "unsupported":
      return "This browser can't share a location — in-app browsers often can't. Open the page in Safari or Chrome, or search for a place.";
    case "unavailable":
      return "Couldn't get a fix on your location. Check Location is switched on for your device, or search for a place.";
    case "denied":
      if (platform === "ios")
        return "Location is blocked. In Settings → Privacy & Security → Location Services, turn it on and set your browser (Safari Websites, or Chrome) to While Using; then reload this page and allow it.";
      if (platform === "android")
        return "Location is blocked for this site. Tap the icon left of the address bar → Permissions → Location → Allow, check Location is on in your phone's quick settings, then try again.";
      return "Location is blocked for this site. Click the icon left of the address bar to allow it, then try again.";
  }
}
