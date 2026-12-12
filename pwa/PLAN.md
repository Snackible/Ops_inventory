# Ops Inventory — Mobile App (PWA) — Implementation Plan (INDEX)

Status: **Phases 1–3 implemented (2026-12-12).** This folder (`pwa/`) is the
home for all mobile/offline work. Deviations from the phase files: the service
worker only registers in production builds; it never caches `/api/auth`,
notifications, events or sync, and wipes saved pages on logout; idempotency
*claims* a key before running (concurrent replays can't double-apply); queued
writes the server permanently rejects are kept in a "couldn't sync" list rather
than dropped. After editing `pwa/sw.js` run `npm run pwa:sw`.

This file is the **index + rules**. The actual step-by-step work is split into
three phase files, each a copy-paste checklist:

- [`PHASE-1.md`](./PHASE-1.md) — Installable app shell (manifest, icons, service
  worker, install prompt). Low risk, ~0.5 day.
- [`PHASE-2.md`](./PHASE-2.md) — Offline reads (runtime caching, offline banner).
  ~0.5 day.
- [`PHASE-3.md`](./PHASE-3.md) — Durable offline write queue + server
  idempotency. The real work, ~2–3 days.

**Do the phases in order.** Phase 2 depends on Phase 1's service worker. Phase 3
is independent of the service worker but assumes Phases 1–2 are merged.

---

## 0. Read this first (rules for whoever implements)

These rules are not optional. They protect the existing web app.

1. **Never change existing behavior.** The web app must work exactly as before.
   Everything new is additive. If a step would alter an existing screen's logic,
   stop and re-read — you've gone off-plan.
2. **One codebase.** The phone app is the *same* Next.js app with a manifest +
   service worker. There is no second project, no React Native, no rewrite.
3. **Keep new code in `pwa/`** except the handful of files Next.js forces to live
   elsewhere (listed in §3). Those are tiny and just re-export from `pwa/`.
4. **After every file you create or edit, run both:**
   ```powershell
   npx tsc --noEmit
   npx eslint <the files you touched>
   ```
   Both must print nothing (no errors). Do not move on until they're clean.
5. **After finishing a phase, build:**
   ```powershell
   npm run build
   ```
   It must succeed. Then test per that phase's "Acceptance" section in a browser.
6. **Do not invent file contents.** Where a phase file gives full code, paste it
   verbatim. Where it says "edit", change only the lines shown.
7. **Commit at the end of each phase**, not mid-phase. Commit message format and
   the `Co-Authored-By` trailer: copy an existing commit with `git log -1`.
   **Never `git push` unless the user explicitly says "push".**
8. **Database changes** (Phase 3 only): add a new numbered migration file; never
   edit an already-applied one. Apply with `npm run db:migrate`.

## 1. What already exists (don't rebuild these)

Confirmed by reading the codebase on 2026-12-11:

- Next.js **16.5.1**, App Router, Turbopack, React 19, TypeScript, Tailwind v4.
- `app/layout.tsx` already sets `viewport` (`width=device-width`) and light/dark
  `themeColor`. **Do not duplicate these.**
- `app/icon.svg` exists — the source for generating PNG icons.
- Mobile-first UI already (`components/BottomNav.tsx`, phone-width layouts).
- Camera QR scanning already works (`html5-qrcode` dependency).
- `lib/clientFetch.ts` exports `fetchJSON<T>(url, opts)` — in-memory
  timeout+backoff retry. **Phase 3 builds the durable queue around this idea.**
- `lib/api.ts` exports `ok(data, status)`, `fail(error, status)`,
  `route(handler)`. Every API route returns `{ ok: true, data } | { ok: false,
  error }`. **Phase 3's idempotency plugs into `route()`-style handlers.**
- API routes read the user with `getSessionUser()` and check roles with
  `can(user, "admin")` (from `lib/session.ts`).
- Migrations: `db/migrations/NNNN_name.sql`, applied by `npm run db:migrate`
  (tracked in `schema_migrations`, split by statement). Latest is `0017`, so the
  **next migration number is `0018`**.
- `next.config.ts` is effectively empty (just `const nextConfig = {}`).

## 2. Architecture (how both web + phone stay functional)

- **Install is optional ("side option").** Browser users get the unchanged web
  app (the manifest's `display: standalone` only matters once installed).
- **Service worker is network-first for page loads.** The live server is always
  tried first; cache is a fallback only. So web freshness == today.
- **The write queue only activates on a real network failure.** When online,
  requests go straight through, same as now. Queuing is invisible on good wifi.
- **The write queue is client-side (IndexedDB), not the Background Sync API.**
  Reason: iOS Safari does not support Background Sync. An IndexedDB queue drained
  on the `online` event works on every platform.

## 3. Folder layout (the "mini folder")

Everything substantive is in `pwa/`. Files Next.js **requires** elsewhere are
marked `[Next-required]` and are thin.

```
pwa/
  PLAN.md                 # this index
  PHASE-1.md PHASE-2.md PHASE-3.md
  manifest.config.ts      # Phase 1 — manifest object
  sw.js                   # Phase 1/2 — the service worker (plain JS, hand-rolled)
  register-sw.tsx         # Phase 1 — client component that registers sw.js
  scripts/make-icons.mjs  # Phase 1 — generates PNG icons from app/icon.svg
  components/
    InstallPrompt.tsx     # Phase 1
    OfflineBanner.tsx     # Phase 2
    PendingSyncBadge.tsx  # Phase 3
  offline/
    idb.ts                # Phase 3 — IndexedDB helper (uses `idb` package)
    queue.ts              # Phase 3 — durable queue: enqueue/list/remove/flush
    mutate.ts             # Phase 3 — client write wrapper (fetch → queue on fail)
    status.ts             # Phase 3 — online + pending-count store (React)

# [Next-required] — created/edited by the phases, kept tiny:
app/manifest.ts           # Phase 1 — re-exports pwa/manifest.config.ts
app/offline/page.tsx      # Phase 2 — offline fallback page
public/sw.js              # Phase 1 — COPY of pwa/sw.js (served at /sw.js)
public/icons/*.png        # Phase 1 — generated output (served at /icons/...)
next.config.ts            # unchanged unless a phase says otherwise

# [Next-required, Phase 3 backend]:
db/migrations/0018_idempotency_keys.sql
lib/idempotency.ts        # server helper used by route handlers
```

Note on `sw.js`: the service worker must be served from the site root (`/sw.js`)
to control all pages, so the real file lives at `public/sw.js`. We keep the
authored copy in `pwa/sw.js` and copy it to `public/sw.js` (Phase 1 explains the
one-line copy step). If you prefer, author directly in `public/sw.js` and skip
the copy — but then update the `pwa/sw.js` note so the folder stays the source of
truth.

## 4. Glossary (so terms are unambiguous)

- **PWA** — Progressive Web App: a website that can be installed to the home
  screen and run fullscreen, using a *manifest* + *service worker*.
- **Manifest** — a JSON-like file (`app/manifest.ts` in Next) describing the
  app's name, icons, colors, and `display` mode. Makes "install" possible.
- **Service worker (SW)** — a background script the browser runs for your origin.
  It can intercept network requests (for caching / offline). Lives at `/sw.js`.
- **Precache** — files cached at SW install time (our offline fallback + icons).
- **Runtime cache** — files cached as they're first requested (Next's hashed JS).
- **Network-first** — try the network, fall back to cache. (Our nav strategy.)
- **Cache-first** — serve from cache, skip network. (For immutable hashed assets.)
- **Idempotency key** — a unique id sent with a write so the server can detect a
  replay and not apply it twice.
- **Queue flush** — draining saved offline writes to the server when back online.

## 5. Risks & decisions already made

- **Serwist/next-pwa not used.** We hand-roll the SW (plain `public/sw.js` +
  manual registration). Reason: this project runs a modified Next 16; a build
  plugin that lags Next's version could break `npm run build`. Hand-rolled is
  version-proof and only two files. (Serwist remains a possible future upgrade.)
- **Idempotency is mandatory in Phase 3.** Without it, a replayed POST after a
  blip could double-apply (double dispatch, double manual entry, double packing
  checkout). This is the bulk of Phase 3's effort, not the queue plumbing.
- **Offline shows last-cached data, not live.** Server components fetch on the
  server; offline you see the last view, with an "offline" banner. Acceptable for
  on-floor use.

## 6. Open decisions to confirm with the user before Phase 3

1. Which screens must always show **live** data (never stale)?
2. How long may a write sit queued before it's flagged for manual review?
3. Ship Phases 1+2 as one deploy and Phase 3 as a second? (recommended)
4. How long to keep `idempotency_keys` rows before pruning?

## 7. Definition of done (whole project)

- App installs on Android + iOS; launches fullscreen.
- Every existing feature works identically, installed or in a browser.
- With wifi off, core screens open (last-cached) with an offline banner.
- A write made offline is saved, shown "pending", and syncs with **no
  duplicates** when wifi returns.
- `npx tsc --noEmit`, `npx eslint .`, and `npm run build` are all clean.
