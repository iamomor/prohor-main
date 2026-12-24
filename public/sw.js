/* Public offline shell only. Never cache health, auth, API or Next.js bundles. */
const CACHE_PREFIX = "prohor-public-shell-";

// Retire cached safety topic drafts when this worker activates.
const CACHE = `${CACHE_PREFIX}v9`;
const SAFETY_TEXT = "/offline-safety.txt";
const PUBLIC_ASSETS = [SAFETY_TEXT, "/offline", "/icon-192.png", "/icon-512.png"];

const PUBLIC_NAVIGATIONS = new Set(["/", "/accessibility", "/offline"]);
const SAFETY_NAVIGATION = /^\/safety(?:\/first-24-hours|\/calm|\/information(?:\/(?:pregnancy|labour-and-childbirth|postpartum|perinatal-mental-health))?)?\/?$/;
function mayCachePublicAsset(response) {
  return response.ok && !/\b(private|no-store|no-cache)\b/i.test(response.headers.get("Cache-Control") || "");
}
function mayCacheSafetyPage(response) {
  return response.status === 200
    && /^text\/html\b/i.test(response.headers.get("Content-Type") || "")
    && !response.redirected && !response.headers.has("Set-Cookie")
    && !/\b(private|no-store|no-cache)\b/i.test(response.headers.get("Cache-Control") || "")
    && !/\bcookie\b/i.test(response.headers.get("Vary") || "");
}

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    // Keep optional pages and icons off the upgrade path.
    const response = await fetch(SAFETY_TEXT, { credentials: "omit", cache: "no-store", redirect: "error" });
    if (!mayCachePublicAsset(response)) throw new Error("Public offline shell unavailable");
    const cache = await caches.open(CACHE);
    await cache.put(SAFETY_TEXT, response);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE)
          .map(key => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Development bundle URLs are reused. Caching them mixes different versions
  // of HTML, CSS and JS and breaks both styling and hydration. Let the browser
  // and Next.js handle all bundle requests in development and production.
  if (url.pathname.startsWith("/_next/")) return;

  if (request.mode === "navigate") {
    if ((SAFETY_NAVIGATION.test(url.pathname) || url.pathname === "/offline") && !url.search) {
      event.respondWith((async () => {
        const cache = await caches.open(CACHE);
        try {
          const response = await fetch(request);
          if (mayCacheSafetyPage(response)) {
            try { await cache.put(url.pathname, response.clone()); } catch { /* Keep serving the live page. */ }
          }
          return response;
        } catch {
          return (await cache.match(url.pathname)) || (await cache.match("/offline")) || (await cache.match(SAFETY_TEXT)) || Response.error();
        }
      })());
      return;
    }
    if (!PUBLIC_NAVIGATIONS.has(url.pathname)) return;
    event.respondWith(
      fetch(request).catch(async () => (await caches.match("/offline")) || (await caches.match(SAFETY_TEXT)) || Response.error()),
    );
    return;
  }

  // An allowlist prevents accidental caching of records, messages or APIs.
  if (!PUBLIC_ASSETS.includes(url.pathname)) return;
  event.respondWith(
    caches.open(CACHE).then(async cache => {
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (mayCachePublicAsset(response)) {
        await cache.put(request, response.clone());
      }
      return response;
    }),
  );
});

// Push payloads are fixed markers only ({v:1, kind}) — never names, health
// details, message text or URLs. The worker renders fixed text and opens a
// fixed route per kind, so a compromised push service learns nothing.
const PUSH_KINDS = {
  reminder: {
    body: "You have a new personal reminder. Open PROHOR to view it.",
    tag: "prohor-personal-reminder",
    path: "/app/account",
  },
  bondhon: {
    body: "You have a new message in Bondhon. Open PROHOR to read it.",
    tag: "prohor-bondhon-message",
    path: "/app/bondhon",
  },
};

self.addEventListener("push", event => {
  let payload;
  try {
    payload = event.data?.json();
  } catch {
    return;
  }
  if (!payload || Object.keys(payload).length !== 2 || payload.v !== 1) return;
  if (!Object.prototype.hasOwnProperty.call(PUSH_KINDS, payload.kind)) return;
  const kind = PUSH_KINDS[payload.kind];

  event.waitUntil(self.registration.showNotification("PROHOR", {
    body: kind.body,
    tag: kind.tag,
  }));
});

self.addEventListener("notificationclick", event => {
  const kind = Object.values(PUSH_KINDS).find(entry => entry.tag === event.notification.tag);
  if (!kind) return;
  event.notification.close();
  event.waitUntil(self.clients.openWindow(new URL(kind.path, self.location.origin).href));
});
