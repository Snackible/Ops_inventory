# Phase 2 — Offline reads

Goal: with no network, core screens still open showing the **last-seen** content,
with a visible "offline" banner. Online behavior stays identical.

Prerequisite: Phase 1 is merged (manifest + `/sw.js` registered).

---

## Step 1 — Create the offline fallback page

Create **`app/offline/page.tsx`**:

```tsx
export const dynamic = "force-static";

export default function OfflinePage() {
  return (
    <main className="mx-auto max-w-md p-6 text-center">
      <h1 className="text-lg font-semibold">You're offline</h1>
      <p className="mt-2 text-sm text-[var(--text-muted)]">
        This screen hasn't been opened yet, so there's no saved copy. Reconnect to
        load it. Screens you've already visited still work offline.
      </p>
    </main>
  );
}
```

## Step 2 — Replace the service worker fetch handler

Open **`pwa/sw.js`**. Bump the cache name to `v2`, add `/offline` to the precache
list, and replace the Phase 1 comment (`// Phase 1: pass through ...`) with the
fetch handler below. The final file is:

```js
/* eslint-disable */
// Ops Inventory service worker.
// - static/hashed assets: cache-first (they never change).
// - navigations & other GETs: network-first, fall back to cache, then /offline.
// This keeps the live web app fresh when online and lets visited screens open
// when offline. It never caches non-GET (writes go through the app's queue).
const CACHE = "ops-inventory-v2";
const PRECACHE = [
  "/offline",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).catch(() => {}));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

async function cacheFirst(request) {
  const hit = await caches.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) {
    const cache = await caches.open(CACHE);
    cache.put(request, res.clone());
  }
  return res;
}

async function networkFirst(request) {
  try {
    const res = await fetch(request);
    if (res.ok && request.method === "GET") {
      const cache = await caches.open(CACHE);
      cache.put(request, res.clone());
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
  if (request.method !== "GET") return; // never touch writes
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // only our own origin

  // Immutable, hashed build assets + icons → cache-first.
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(cacheFirst(request));
    return;
  }
  // Everything else (pages, API GETs) → network-first with cache fallback.
  event.respondWith(networkFirst(request));
});
```

Copy to the served location:

```powershell
Copy-Item pwa/sw.js public/sw.js -Force
```

Because the cache name changed to `v2`, the old `v1` cache is cleared on
activate — intended.

## Step 3 — Offline banner

Create **`pwa/components/OfflineBanner.tsx`**:

```tsx
"use client";

import { useEffect, useState } from "react";

// Shows a thin banner when the device is offline, with the last time we were
// known-online. Renders nothing while online.
export default function OfflineBanner() {
  const [online, setOnline] = useState(true);
  const [lastSync, setLastSync] = useState<string | null>(null);

  useEffect(() => {
    const markOnline = () => {
      setOnline(true);
      const now = new Date().toISOString();
      localStorage.setItem("last-online", now);
      setLastSync(now);
    };
    const markOffline = () => {
      setOnline(false);
      setLastSync(localStorage.getItem("last-online"));
    };
    setOnline(navigator.onLine);
    if (navigator.onLine) markOnline();
    else markOffline();
    window.addEventListener("online", markOnline);
    window.addEventListener("offline", markOffline);
    return () => {
      window.removeEventListener("online", markOnline);
      window.removeEventListener("offline", markOffline);
    };
  }, []);

  if (online) return null;
  const time = lastSync ? new Date(lastSync).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : null;
  return (
    <div className="sticky top-0 z-40 bg-[var(--warn-soft-bg)] px-3 py-1.5 text-center text-xs font-medium text-[var(--warn)]">
      Offline — showing last synced data{time ? ` (${time})` : ""}.
    </div>
  );
}
```

Mount it in **`app/layout.tsx`**, inside `<body>`, right before `{children}`
(above `<InstallPrompt />` is fine too — order doesn't matter):

```ts
import OfflineBanner from "@/pwa/components/OfflineBanner";
```
```tsx
<OfflineBanner />
<InstallPrompt />
{children}
```

## Step 4 — Verify

```powershell
npx tsc --noEmit
npx eslint pwa/components/OfflineBanner.tsx app/offline/page.tsx app/layout.tsx
npm run build
npm run dev
```

In Chrome DevTools:
1. Load the app online; visit `/pack`, `/inventory`, `/rto` so they're cached.
2. DevTools → Network → check **Offline**.
3. Reload each visited screen → it still opens (last-seen content) and the
   **offline banner** shows at the top.
4. Navigate to a screen you did **not** visit → the `/offline` fallback page
   shows (not a browser error).
5. Uncheck Offline → banner disappears, data refreshes on next navigation.

## Acceptance checklist

- [ ] Visited screens open offline with the offline banner.
- [ ] An unvisited route shows the `/offline` page, not a crash.
- [ ] Online: no banner, data as fresh as before (network-first).
- [ ] Service worker shows cache `ops-inventory-v2`; `v1` is gone.
- [ ] `tsc`, `eslint`, `build` clean.

## Commit (do not push unless asked)

Message like: `Add offline reads: SW runtime caching + offline banner/page`, with
the `Co-Authored-By` trailer from `git log -1`.
