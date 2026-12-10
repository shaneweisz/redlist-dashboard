/*
 * The checklist's service worker: what lets /checklist open with no signal.
 *
 * Registered by the checklist page only, with scope /checklist, so the rest of
 * the site is untouched by it. It keeps three things:
 *
 *  - the page itself (network first, the last copy when there's no network),
 *    and the scripts, styles and fonts it loads (hashed, so kept as they are);
 *  - the photo lookups (/api/inat/thumbnail) and the photos, from
 *    iNaturalist's open-data store — kept once fetched, so a photo is asked
 *    for once per phone, not once per visit, and is there offline.
 *
 * The checklists themselves are in localStorage, not here.
 */
const SHELL = "checklist-shell-v1";
const PHOTOS = "checklist-photos-v1";
/** Old scripts pile up across deploys, and photos across lists: past these, the oldest go. */
const MAX_SHELL = 400;
const MAX_PHOTOS = 3000;
const PHOTO_HOSTS = ["inaturalist-open-data.s3.amazonaws.com", "static.inaturalist.org"];

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith("checklist-") && name !== SHELL && name !== PHOTOS) await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  );
});

/** The page asks for what it loaded before this worker was running (the first visit) to be kept. */
self.addEventListener("message", (event) => {
  // A photo that failed to show: an opaque answer can't say it was an error,
  // so the page says so, and the next look asks the host again.
  if (event.data?.type === "drop" && typeof event.data.url === "string") {
    event.waitUntil(caches.open(PHOTOS).then((c) => c.delete(event.data.url, { ignoreVary: true })));
    return;
  }
  if (event.data?.type !== "keep") return;
  const urls = (event.data.urls || []).filter((u) => typeof u === "string" && sameOrigin(u));
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL);
      for (const url of urls) {
        // Already kept: moved to the back, so the trim (oldest first) takes
        // what no page loads any more, not the framework every deploy shares.
        const held = await cache.match(url);
        if (held) {
          await cache.delete(url);
          await cache.put(url, held);
          continue;
        }
        try {
          const res = await fetch(url, { credentials: "same-origin" });
          if (res.ok) await cache.put(url, res);
        } catch {
          // Offline already: nothing to keep.
        }
      }
      await trim(SHELL, MAX_SHELL);
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (req.mode === "navigate" && sameOrigin(req.url) && url.pathname === "/checklist") {
    event.respondWith(page(req));
  } else if (sameOrigin(req.url) && url.pathname.startsWith("/_next/static/")) {
    // Trimmed only from the page's "keep" message, once what it uses is marked fresh.
    event.respondWith(kept(SHELL, req, () => fetch(req)));
  } else if (sameOrigin(req.url) && url.pathname === "/api/inat/thumbnail") {
    // Only answers worth keeping: a failed lookup, or "no photo yet", is asked again next time.
    event.respondWith(kept(PHOTOS, req, () => fetch(req), MAX_PHOTOS, hasPhoto));
  } else if (PHOTO_HOSTS.includes(url.hostname)) {
    // Asked for with CORS where the host allows it (the open-data store
    // does), so what's kept is a real response rather than an opaque one,
    // which browsers count as megabytes against the quota; an opaque one
    // where it doesn't, rather than no photo offline.
    event.respondWith(
      kept(PHOTOS, req, () => fetch(req.url, { mode: "cors", credentials: "omit" }).catch(() => fetch(req)), MAX_PHOTOS),
    );
  }
});

function sameOrigin(u) {
  return new URL(u, self.location.href).origin === self.location.origin;
}

/** How long the network gets to answer for the page before the kept copy is shown instead. */
const PAGE_WAIT_MS = 4000;

/**
 * The page from the network when it answers (and kept), else the last copy
 * kept. With a copy in hand the network isn't waited on for long: a phone with
 * one bar says it's online and then takes a minute to fail.
 */
async function page(req) {
  const cache = await caches.open(SHELL);
  const held = await cache.match("/checklist");
  const fresh = fetch(req).then(async (res) => {
    // Every /checklist address is the same page — what it shows comes from the
    // address and localStorage, in the browser — so one copy serves them all.
    if (res.ok) await put(cache, "/checklist", res.clone());
    return res;
  });
  if (!held) return fresh;
  // Still kept for next time if it arrives after the wait.
  fresh.catch(() => {});
  let timer;
  const late = new Promise((resolve) => {
    timer = setTimeout(() => resolve(held), PAGE_WAIT_MS);
  });
  return Promise.race([fresh.catch(() => held), late]).finally(() => clearTimeout(timer));
}

/** What's kept if it is, else fetched and kept. */
async function kept(name, req, get, max, worthKeeping) {
  const cache = await caches.open(name);
  // The photo store varies on Origin, which an <img> doesn't send and the
  // request that kept it did.
  const held = await cache.match(req.url, { ignoreVary: true });
  if (held) return held;
  const res = await get();
  if ((res.ok || res.type === "opaque") && (!worthKeeping || (await worthKeeping(res.clone())))) {
    // Kept only if there's room: what came from the network is shown either way.
    if ((await put(cache, req.url, res.clone())) && max) trim(name, max).catch(() => {});
  }
  return res;
}

/** Kept if the browser has room; whether it was. */
async function put(cache, url, res) {
  try {
    await cache.put(url, res);
    return true;
  } catch {
    return false;
  }
}

async function hasPhoto(res) {
  try {
    return !!(await res.json())?.inatDefaultImage;
  } catch {
    return false;
  }
}

async function trim(name, max) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  // Kept in insertion order, so the front is the oldest.
  for (const key of keys.slice(0, Math.max(0, keys.length - max))) await cache.delete(key);
}
