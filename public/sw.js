// Ops Inventory service worker.
//   - hashed build assets + icons: cache-first (they never change).
//   - pages and other same-origin GETs: network-first, fall back to the cache,
//     then to /offline. The live server is always tried first, so the web app is
//     exactly as fresh as it was without this file.
//   - writes (POST/PATCH/DELETE) are never cached; the app's own offline queue
//     (pwa/offline/*) owns them. The one exception is logout, which we watch so
//     the saved pages are wiped from a shared device.
// AUTHORING COPY: the file actually served is public/sw.js. After editing this
// file run:  npm run pwa:sw   (copies it to public/sw.js)
const STATIC_CACHE = "ops-static-v2";
const PAGE_CACHE = "ops-pages-v2";
const MAX_PAGES = 80;
const PRECACHE = ["/offline", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"];

// Never cache these: they need live answers (auth, notifications, streams, sync).
const NEVER_CACHE = ["/api/auth/", "/api/events", "/api/notifications", "/api/sync", "/api/cron/", "/api/health"];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((c) => c.addAll(PRECACHE))
      .catch(() => {}),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== STATIC_CACHE && k !== PAGE_CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

async function cacheFirst(request) {
  const hit = await caches.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) {
    const cache = await caches.open(STATIC_CACHE);
    cache.put(request, res.clone());
  }
  return res;
}

async function trimPages(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_PAGES; i++) await cache.delete(keys[i]);
}

async function networkFirst(request) {
  try {
    const res = await fetch(request);
    // Redirected responses (e.g. bounced to /login) can't be replayed for a
    // navigation, and a login bounce must never be saved as the page's content.
    if (res.ok && !res.redirected && res.type === "basic") {
      const cache = await caches.open(PAGE_CACHE);
      await cache.put(request, res.clone());
      void trimPages(cache);
    }
    return res;
  } catch (err) {
    const hit = await caches.match(request);
    if (hit) return hit;
    if (request.mode === "navigate") {
      const offline = await caches.match("/offline");
      if (offline) return offline;
    }
    throw err;
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // only our own origin

  // Logout: let it through untouched, then forget every saved page.
  if (request.method === "POST" && url.pathname === "/api/auth/logout") {
    event.respondWith(fetch(request).finally(() => caches.delete(PAGE_CACHE)));
    return;
  }

  if (request.method !== "GET") return; // never touch writes
  if (NEVER_CACHE.some((p) => url.pathname.startsWith(p))) return;

  // Immutable, hashed build assets + icons → cache-first.
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(cacheFirst(request));
    return;
  }
  // Everything else (pages, API GETs) → network-first with cache fallback.
  event.respondWith(networkFirst(request));
});

// Web push: show the notification the server sent, open/focus the app on
// tap, and resubscribe if the browser ever rotates the subscription under us.
self.addEventListener("push", (event) => {
  let data = { title: "Ops Inventory" };
  try {
    if (event.data) data = { ...data, ...event.data.json() };
  } catch {
    // non-JSON payload — just show the default title
  }
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "/icons/icon-192.png",
      // Android renders the badge from its alpha channel only (flat colour,
      // usually white) — the full-colour app icon used here was opaque
      // everywhere, so the mask produced a blank square. This one is a
      // transparent silhouette instead.
      badge: "/icons/badge-192.png",
      tag: data.tag,
      data: { url: data.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const existing = list.find((c) => new URL(c.url).pathname === url);
      if (existing) return existing.focus();
      return self.clients.openWindow(url);
    }),
  );
});

self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    self.registration.pushManager
      .subscribe(event.oldSubscription ? { applicationServerKey: event.oldSubscription.options.applicationServerKey, userVisibleOnly: true } : undefined)
      .then((sub) => fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sub.toJSON()),
      }))
      .catch(() => {}),
  );
});
