# Ops Inventory — Cross-platform app scope

_Draft, 30 Nov 2026. A sketch to discuss, not a final decision — open questions are flagged with ➜._

## Decisions (30 Nov)

| Decision | Choice |
|---|---|
| **Client** | ✅ **Expo / React Native** — one codebase for iOS + Android; web app stays for admin |
| **Offline** | ✅ **Offline-first** — queue writes locally, sync when back online (server idempotency keys make retries safe) |
| **Scanning** | ✅ **Our own QR labels** — print a QR per batch/run on the carton; scan to pick, run, trace. Adds a label-print step to inward |
| **Push** | ✅ **Expo Push** — one API over Apple + Google; fans out from M7's existing event rules |
| Team & parallel work | ➜ open (see below) |
| Store accounts & timeline | ➜ open (see below) |

## What we're after

The web app works and the data model is solid. Now: **a proper app** — iOS + Android (and keep web) — with a **better, floor-first UI**, all reading and writing the **same data** as today. Nothing forks: one database, one set of business rules, many front-ends.

## The core idea: one backend, many clients

The current Next.js app already is two things in one: a **backend** (`/api/*` + the `lib/` business logic + Neon) and a **web UI**. The move is to treat the backend as the shared core and add a native client against it.

```
                 ┌──────────────── shared core (today, hardened) ────────────────┐
   iOS app  ─┐   │  Next.js API  ·  lib/ business rules  ·  Neon Postgres         │
   Android ──┼──▶│  /api/inward, /api/packing, /api/hampers, /api/dispatch, …     │──▶ Google Sheets (vendors, logins)
   Web  ─────┘   │  event log → notifications · packed-stock FIFO · batch codes   │──▶ Shared Drive (photos)
                 └───────────────────────────────────────────────────────────────┘
```

Every rule that matters — FIFO, loss flagging, batch-code generation, QC gating, stock-can't-go-negative — **stays on the server**. The apps are thin: they render and call the API. That's what keeps the three front-ends in lockstep and the data honest no matter which device wrote it.

## What client technology

| Option | iOS + Android | Reuses | Effort | Notes |
|---|---|---|---|---|
| **Expo / React Native** *(recommended)* | one codebase, native | TypeScript, types, API, React know-how from the web app | Medium | Native camera, barcode scan, push, offline; ships to both stores; closest skillset to what's already here |
| PWA (installable web) | "app-like", not native | everything (it *is* the web app) | Low | No app-store presence, weaker camera/scan/offline/push on iOS; a cheap stopgap, not the destination |
| Native Swift + Kotlin | fully native | nothing (two more codebases) | High | Best polish, worst cost; hard to justify at this scale |

**Recommendation: Expo (React Native).** One mobile codebase for both platforms, shares the language and types with the existing web app, and gives real native camera / scanning / push / offline — which, for a warehouse floor, is the whole point. The web app stays as-is for admin work on a laptop.

➜ **Decision:** Expo/RN, or do you specifically want fully-native, or is an installable PWA enough for v1?

## What has to change in the backend

The backend is 90% there; a native client needs a few additions:

1. **Token auth for mobile.** Today sign-in sets a cookie (great for web). Phones need a **bearer token (JWT)** the app stores in the secure keychain. Add `/api/auth/token` returning a signed token; accept it on every `/api/*`. Same logins sheet + roles tab underneath — no new identity system.
2. **A stable, versioned API.** Freeze the request/response shapes (`/api/v1/...`), document them, add CORS for the app's origin. The endpoints already return clean `{ ok, data }` JSON, so this is mostly formalizing.
3. **Push notifications (native).** M7 does the in-app bell today; mobile wants real push. Expo Push (or APNs/FCM) — store device tokens per user (a `device_tokens` table), fan out from the same event rules M7 already has.
4. **Photo upload from the camera.** `/api/photos` already uploads to the Shared Drive; the app posts a camera capture to it. Add image resize server-side as a safety net.
5. **Idempotency keys** on the write endpoints (register, packing, hamper, dispatch) so a flaky-network retry can't double-register a lot or double-consume stock.

## The better UI — what "better" means for this app

Not just prettier. The current screens are generic forms. A floor app should be built around how the work actually happens:

- **Scan, don't type.** Batch codes (`PR07-00042`) and run codes become **QR/barcode labels**; the operator scans to pick a batch, open a packing run, or trace a complaint. This is the single biggest usability win and removes a whole class of typos.
- **Offline-first.** Warehouse wifi is patchy. The app should let an operator register a lot, log a packing run, or build a hamper **offline**, queue it locally, and sync when signed back on — with clear "pending sync" state. (Server idempotency keys make the retry safe.)
- **Big targets, few fields, one thing per screen.** Gloves-and-hurry ergonomics: large buttons, numeric keypads for weights, the oldest-FIFO batch pre-selected and obvious.
- **Camera-native.** Label photo on inward and QC photo are a tap, not a file picker.
- **Role-shaped home.** Operator sees Inward/Pack/Hampers; QC sees only the queue; Admin gets the dashboards. (The data's already role-aware.)
- **A real design system.** Shared tokens (colour, type, spacing, components) so web and mobile look like one product. The cream/charcoal theme carries over.

### Screens, redesigned (same data, better flow)

| Area | Today | App version |
|---|---|---|
| Inward | form | scan vendor label → camera photo → confirm; oldest-first everywhere |
| Packing | form | scan batch → weigh (leftover) → bag count → live loss meter → scan to finish |
| Hampers | form | pick preset → tap items from available stock → camera → submit |
| QC | list + inline | queue with swipe approve / reject-to-packer, sample + photo |
| Dispatch | form | scan approved hampers + cartons → courier → done |
| Admin | web dashboards | stay on web; a light mobile summary + trace-by-scan |

## Shared code

- **One types/validation package** (`@snackible/ops-core`) with the domain types and input validation, imported by both the Next.js backend and the Expo app — so a field rename can't drift between them.
- The **API contract** is the real boundary; keep it the single source of truth (consider generating a typed client from it).

## Rollout (suggested)

| Phase | What | Outcome |
|---|---|---|
| 0 | Harden backend: token auth, `/v1`, CORS, idempotency, design tokens | API ready for any client |
| 1 | Expo app shell: auth, navigation, role home, offline queue skeleton | installable app, signs in |
| 2 | Operator flow: Inward + Packing with **scanning + camera + offline** | the floor's daily work on the phone |
| 3 | Hampers + QC + Dispatch on mobile; native push | full floor flow on device |
| 4 | Polish, store submission (TestFlight / Play internal), parallel run vs today | launch |

Admin stays primarily on the web app throughout.

## Open questions ➜

Technical direction is decided (see Decisions above: Expo, offline-first, our QR labels, Expo Push). Still open — both logistical:

5. **Who's building it** — same two-developer split? And does the web app **keep evolving in parallel**, or **freeze** once mobile covers the floor?
6. **Stores & timeline** — do we have an **Apple Developer** account ($99/yr) and **Google Play Console** ($25 once)? Target **launch window** (festive season)? These gate the store phase and have lead time (Apple review, account setup).

---
_This is a scope sketch to react to. Once the decisions above are made, it becomes a build plan like `PLAN.md`._
