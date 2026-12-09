/**
 * Using a checklist without a signal — the browser half of
 * public/checklist-sw.js.
 *
 * The service worker keeps the page and its photos; the checklists are in
 * localStorage already. Registered on every checklist visit, so a list that's
 * been opened once opens again offline; "Save for offline" adds the rest: the
 * list kept even before anything's ticked, and the photos of the species
 * likeliest to be seen, fetched ahead.
 */
import { useSyncExternalStore } from "react";
import { mapWorkerUrl } from "@/lib/mapping/load-map";
import { loadThumbnail } from "@/lib/redlist/inat-thumbnail";
import type { ChecklistSpecies } from "./checklist";

const SW_URL = "/checklist-sw.js";

/**
 * Starts the service worker, then hands it what this page loaded before it
 * was running, so the very first visit is enough to open the page offline.
 * In production only: the dev server's scripts change under it.
 */
export function startOfflineSupport(): void {
  if (process.env.NODE_ENV !== "production" && !window.localStorage.getItem("checklist-sw-dev")) return;
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker
    .register(SW_URL, { scope: "/checklist" })
    .then(keepWhatsLoaded)
    .catch(() => {});
}

/**
 * Hands the service worker everything this page has loaded so far. Again on
 * "Save for offline": the map's scripts arrive after the page, and may have
 * come before the worker was running.
 */
export function keepWhatsLoaded(): Promise<void> {
  if (!("serviceWorker" in navigator)) return Promise.resolve();
  return navigator.serviceWorker.ready.then((reg) => {
    const urls = performance
      .getEntriesByType("resource")
      .map((e) => e.name)
      .filter((u) => u.startsWith(`${location.origin}/_next/static/`));
    // MapLibre's worker: fetched by MapLibre, so not among the page's own loads.
    reg.active?.postMessage({ type: "keep", urls: ["/checklist", mapWorkerUrl(), ...urls] });
  });
}

/** Whether this browser can keep the page itself (a service worker), not just the list. */
export const canWorkOffline = () => typeof navigator !== "undefined" && "serviceWorker" in navigator;

/** How many photos "Save for offline" fetches ahead: the commonest species, and every one seen. */
export const OFFLINE_PHOTOS = 100;

/** The species whose photos are fetched ahead, likeliest first. */
export function photosToSave(
  expected: readonly ChecklistSpecies[],
  extra: readonly ChecklistSpecies[],
  max = OFFLINE_PHOTOS,
): ChecklistSpecies[] {
  const out = new Map<string, ChecklistSpecies>();
  for (const s of extra) out.set(s.name, s);
  for (const s of [...expected].sort((a, b) => b.records - a.records)) {
    if (out.size >= max + extra.length) break;
    out.set(s.name, s);
  }
  return [...out.values()];
}

/**
 * Fetches each species' photo lookup and its small photo, two at a time — the
 * service worker keeps both. Slow on purpose: this is a few hundred requests
 * to iNaturalist (most answered by our edge cache), not worth hurrying.
 */
export async function savePhotos(
  species: readonly ChecklistSpecies[],
  onProgress: (done: number) => void,
  signal: AbortSignal,
): Promise<void> {
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < species.length && !signal.aborted) {
      const s = species[next++];
      const image = await loadThumbnail(s.name);
      if (image?.squareUrl && !signal.aborted) await preload(image.squareUrl);
      onProgress(++done);
    }
  };
  await Promise.all([worker(), worker()]);
}

/**
 * Loads a photo the way the list will show it, so the service worker keeps it.
 * An image rather than a fetch: some of iNaturalist's photos are on a host
 * that doesn't allow fetching across sites, and an image needn't ask.
 */
function preload(src: string): Promise<void> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = img.onerror = () => resolve();
    img.src = src;
  });
}

/** Asks the browser not to clear this site's storage when space runs low. */
export function askToKeepStorage(): void {
  navigator.storage?.persist?.().catch(() => {});
}

/** Running from the home screen, not in a browser tab. */
export const isStandalone = () =>
  window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

/** An iPhone or iPad, where only a home-screen app's storage outlasts a week away. */
export const isIOS = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

/**
 * Whether the browser says it has a connection. A phone with no signal can
 * still say it has, so this is for telling someone, never for deciding.
 */
export function useOnline(): boolean {
  return useSyncExternalStore(onConnectionChange, () => navigator.onLine, () => true);
}

function onConnectionChange(changed: () => void) {
  window.addEventListener("online", changed);
  window.addEventListener("offline", changed);
  return () => {
    window.removeEventListener("online", changed);
    window.removeEventListener("offline", changed);
  };
}
