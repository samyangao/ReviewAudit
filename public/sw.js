/* ReviewAudit service worker — offline shell, last-viewed report fallback, static asset cache. */
const VERSION = "reviewaudit-v4";
const STATIC_CACHE = `${VERSION}-static`;
const PAGE_CACHE = `${VERSION}-pages`;
const OFFLINE_URL = "/offline.html";
const PRECACHE = [
  OFFLINE_URL,
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => !key.startsWith(VERSION)).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

// The app asks us to snapshot the current home/report page (plus its scripts and styles)
// after client-side navigation, so the last-viewed report works offline even on a first visit.
self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.type !== "CACHE_PAGE" || typeof data.url !== "string") return;
  let url;
  try {
    url = new URL(data.url, self.location.origin);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (url.pathname !== "/" && !url.pathname.startsWith("/report/")) return;
  const assets = Array.isArray(data.assets) ? data.assets.filter((a) => typeof a === "string") : [];

  event.waitUntil(
    (async () => {
      try {
        const response = await fetch(url.href, { cache: "no-store", headers: { Accept: "text/html" } });
        const type = response.headers.get("content-type") || "";
        if (response.ok && type.includes("text/html")) {
          const pageCache = await caches.open(PAGE_CACHE);
          await pageCache.put(url.href, response);
        }
      } catch {
        // Ignore: the page simply won't be snapshotted this time.
      }

      if (assets.length > 0) {
        try {
          const staticCache = await caches.open(STATIC_CACHE);
          await Promise.all(
            assets.slice(0, 80).map(async (asset) => {
              let assetUrl;
              try {
                assetUrl = new URL(asset, self.location.origin);
              } catch {
                return;
              }
              if (assetUrl.origin !== self.location.origin) return;
              const path = assetUrl.pathname;
              if (!path.startsWith("/_next/static/") && !path.startsWith("/icons/") && path !== "/icon.svg") return;
              try {
                if (await staticCache.match(assetUrl.href)) return;
                const res = await fetch(assetUrl.href);
                if (res.ok) await staticCache.put(assetUrl.href, res);
              } catch {
                // Ignore individual asset failures.
              }
            }),
          );
        } catch {
          // Ignore asset caching failures.
        }
      }
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // API calls (analysis, PDF generation, report JSON) are always live.
  if (url.pathname.startsWith("/api/")) return;

  // Page navigations: network first, then the last cached copy, then the offline page.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && (url.pathname === "/" || url.pathname.startsWith("/report/"))) {
            const copy = response.clone();
            caches
              .open(PAGE_CACHE)
              .then((cache) => cache.put(request, copy))
              .catch(() => {});
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          const offline = await caches.match(OFFLINE_URL);
          return offline || new Response("You are offline.", { status: 503, headers: { "Content-Type": "text/plain" } });
        }),
    );
    return;
  }

  // Immutable Next.js assets, icons, manifest: cache first.
  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname === "/manifest.webmanifest" ||
    url.pathname === "/icon.svg"
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches
              .open(STATIC_CACHE)
              .then((cache) => cache.put(request, copy))
              .catch(() => {});
          }
          return response;
        });
      }),
    );
    return;
  }

  // Everything else (RSC payloads, etc.): network, falling back to cache if present.
  event.respondWith(fetch(request).catch(async () => (await caches.match(request)) || Response.error()));
});
