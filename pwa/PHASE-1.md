# Phase 1 — Installable app shell

Goal: the app installs to a phone home screen and launches fullscreen, with **no
change to any existing feature**. End result is still the same web app in a
browser.

Work through the steps in order. After each file, run `npx tsc --noEmit` and
`npx eslint <file>`. At the end, `npm run build`, then test.

---

## Step 1 — Install the one build-time dependency (icon generator)

We generate PNG icons from the existing `app/icon.svg`. `sharp` is only used by a
local script, so install it as a dev dependency.

```powershell
npm install -D sharp
```

## Step 2 — Create the icon generator script

Create **`pwa/scripts/make-icons.mjs`**:

```js
// Generate PWA PNG icons from app/icon.svg into public/icons/.
// Run once (and again if the logo changes):  node pwa/scripts/make-icons.mjs
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const root = process.cwd();
const svg = await readFile(path.join(root, "app", "icon.svg"));
const outDir = path.join(root, "public", "icons");
await mkdir(outDir, { recursive: true });

// Plain icons at the two sizes installability requires, plus Apple touch icon.
const sizes = [
  { file: "icon-192.png", size: 192 },
  { file: "icon-512.png", size: 512 },
  { file: "apple-touch-icon.png", size: 180 },
];
for (const { file, size } of sizes) {
  await sharp(svg).resize(size, size, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png().toFile(path.join(outDir, file));
  console.log("wrote", file);
}

// Maskable icon: same art on a solid square so Android's mask never clips it.
await sharp(svg)
  .resize(410, 410, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .extend({ top: 51, bottom: 51, left: 51, right: 51, background: "#f4a300" })
  .resize(512, 512)
  .png()
  .toFile(path.join(outDir, "icon-maskable-512.png"));
console.log("wrote icon-maskable-512.png");
```

Note: `#f4a300` is a stand-in brand background for the maskable icon. If the app
has an official brand color, use it here. (Check `app/globals.css` for an
`--accent` value and reuse that hex.)

Run it:

```powershell
node pwa/scripts/make-icons.mjs
```

Confirm these now exist: `public/icons/icon-192.png`, `icon-512.png`,
`icon-maskable-512.png`, `apple-touch-icon.png`.

## Step 3 — Create the manifest config

Create **`pwa/manifest.config.ts`**:

```ts
import type { MetadataRoute } from "next";

// The web app manifest — what makes the app installable. Colors mirror the
// themeColor already set in app/layout.tsx so the splash/chrome matches.
export const manifestConfig: MetadataRoute.Manifest = {
  name: "Ops Inventory · Snackible",
  short_name: "Ops Inventory",
  description: "Snackible operations: inward, packing, hampers, QC and dispatch.",
  start_url: "/",
  scope: "/",
  display: "standalone",
  orientation: "portrait",
  background_color: "#faf5ea",
  theme_color: "#faf5ea",
  icons: [
    { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
};
```

## Step 4 — Wire the manifest into Next (required location)

Create **`app/manifest.ts`**:

```ts
import type { MetadataRoute } from "next";
import { manifestConfig } from "@/pwa/manifest.config";

export default function manifest(): MetadataRoute.Manifest {
  return manifestConfig;
}
```

Next serves this at `/manifest.webmanifest` automatically. No `<link>` tag needed
— Next injects it.

## Step 5 — Add the Apple touch icon tag

iOS ignores the manifest icons for the home-screen icon and uses
`apple-touch-icon` instead. Add it to the metadata in **`app/layout.tsx`**.

Find the existing `export const metadata: Metadata = { ... };` block and add an
`icons` field to it (keep everything else as-is):

```ts
export const metadata: Metadata = {
  title: { default: "Ops Inventory · Snackible", template: "%s · Ops Inventory" },
  description: "Snackible operations: inward, packing, hampers, QC and dispatch.",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, statusBarStyle: "default", title: "Ops Inventory" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};
```

(Only `appleWebApp` and `icons` are new. Do not change the other fields.)

## Step 6 — Create the service worker (minimal for Phase 1)

Create **`pwa/sw.js`** (authoring copy):

```js
/* eslint-disable */
// Ops Inventory service worker. Phase 1: install, take control, precache the
// icons/manifest so the install is instant. Phase 2 adds offline page caching.
const CACHE = "ops-inventory-v1";
const PRECACHE = [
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

// Phase 1: pass through. Phase 2 replaces this fetch handler.
```

Copy it to the served location (`/sw.js` must be at the site root):

```powershell
Copy-Item pwa/sw.js public/sw.js -Force
```

Remember to re-run that copy whenever you edit `pwa/sw.js` (Phase 2 edits it).

## Step 7 — Register the service worker

Create **`pwa/register-sw.tsx`**:

```tsx
"use client";

import { useEffect } from "react";

// Registers /sw.js once the page has loaded. Renders nothing.
export default function RegisterSW() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onLoad = () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // A failed registration must never break the app — ignore.
      });
    };
    if (document.readyState === "complete") onLoad();
    else window.addEventListener("load", onLoad);
    return () => window.removeEventListener("load", onLoad);
  }, []);
  return null;
}
```

Mount it in **`app/layout.tsx`**. Add the import near the other imports:

```ts
import RegisterSW from "@/pwa/register-sw";
```

Then render it inside `<body>`, right after the opening tag (next to the existing
`<Script id="theme-init" ...>`), e.g.:

```tsx
<body className="min-h-full font-sans">
  <RegisterSW />
  <Script id="theme-init" strategy="beforeInteractive">
    {themeInitScript}
  </Script>
  ...
```

## Step 8 — Install prompt (Android button + iOS hint)

Create **`pwa/components/InstallPrompt.tsx`**:

```tsx
"use client";

import { useEffect, useState } from "react";

// Android/Chrome fire `beforeinstallprompt`; we capture it and show a button.
// iOS Safari gives no event, so we show a one-time "Add to Home Screen" hint.
type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<unknown> };

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    // iOS Safari:
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}
function isIOS() {
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent);
}

export default function InstallPrompt() {
  const [deferred, setDeferred] = useState<BIPEvent | null>(null);
  const [showIOSHint, setShowIOSHint] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (isStandalone()) return; // already installed
    if (localStorage.getItem("pwa-install-dismissed") === "1") {
      setDismissed(true);
      return;
    }
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BIPEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    if (isIOS()) setShowIOSHint(true);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  function dismiss() {
    localStorage.setItem("pwa-install-dismissed", "1");
    setDismissed(true);
  }

  if (dismissed) return null;
  if (!deferred && !showIOSHint) return null;

  return (
    <div className="fixed inset-x-3 bottom-20 z-50 rounded-xl border border-[var(--panel-border-strong)] bg-[var(--panel-bg)] p-3 text-sm shadow-[var(--shadow-md)]">
      {deferred ? (
        <div className="flex items-center justify-between gap-3">
          <span>Install Ops Inventory for a faster, fullscreen app.</span>
          <div className="flex gap-2">
            <button className="btn btn-ghost px-2.5 py-1 text-xs" onClick={dismiss}>
              Not now
            </button>
            <button
              className="btn btn-primary px-2.5 py-1 text-xs"
              onClick={async () => {
                await deferred.prompt();
                setDeferred(null);
              }}
            >
              Install
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <span>
            Install: tap the Share icon, then <b>Add to Home Screen</b>.
          </span>
          <button className="btn btn-ghost px-2.5 py-1 text-xs" onClick={dismiss}>
            Got it
          </button>
        </div>
      )}
    </div>
  );
}
```

Mount it in **`app/layout.tsx`** too. Add the import:

```ts
import InstallPrompt from "@/pwa/components/InstallPrompt";
```

And render it inside `<body>`, just before `{children}` (or right after the skip
link):

```tsx
<InstallPrompt />
{children}
```

## Step 9 — Verify

```powershell
npx tsc --noEmit
npx eslint app/layout.tsx app/manifest.ts pwa/register-sw.tsx pwa/components/InstallPrompt.tsx pwa/manifest.config.ts
npm run build
```

All three must be clean / succeed.

Then run the app and check in the browser:

```powershell
npm run dev
```

In Chrome DevTools (desktop is fine for this):
- **Application → Manifest**: name, icons, theme color all show, no errors.
- **Application → Service Workers**: `/sw.js` is "activated and running".
- **Lighthouse → PWA category**: "Installable" passes (green).
- The install button/hint appears (Android/desktop Chrome shows the button; to
  simulate, DevTools → Application → Manifest → "Add to homescreen").
- Open the app in a normal tab and click around 2–3 existing screens — behavior
  is unchanged.

## Acceptance checklist

- [ ] `public/icons/` has the 4 PNGs.
- [ ] `/manifest.webmanifest` loads (open the URL directly).
- [ ] `/sw.js` loads and registers; DevTools shows it activated.
- [ ] Lighthouse "Installable" passes.
- [ ] Installs to home screen on a real Android phone and a real iPhone; launches
      fullscreen (no browser address bar).
- [ ] Existing screens work identically in a normal browser tab.
- [ ] `tsc`, `eslint`, `build` all clean.

## Commit (do not push unless asked)

```powershell
git add -A
git commit
```
Use a message like: `Add installable PWA shell (manifest, icons, service worker)`
plus the `Co-Authored-By` trailer from a recent commit (`git log -1`).
