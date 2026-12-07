# Phone App — Plan & Estimate

_Drafted 2026-12-07. Estimates are for one experienced full-stack developer already familiar with this codebase. Ranges, not promises — the big swing factors are called out._

## Where we're starting from

Ops Inventory is **already a mobile-first web app**, which changes everything about this estimate:

- Floating bottom nav built for phones + desktop, responsive layouts, mobile loading skeletons, dark mode.
- Camera QR scanning already works on the phone (`html5-qrcode` in Pack); QR labels generated client-side.
- Next 16 App Router, ~20 routes, ~21 components, Neon Postgres, deployed on Vercel.
- Cookie-session auth; in-app notification bell via polling.
- Bad-internet hardening already started: 8s timeouts on external reads, vendor DB mirror, client fetch retry/backoff.

So the team can **already** open this on a phone browser and use it. The real gap is: it's not installable, it doesn't survive a dead connection mid-submission, and there's no push. The plan closes those gaps.

## The one decision that sets the scale

| Approach | What it is | Store-distributable | Effort | Calendar (1 dev) |
|---|---|---|---|---|
| **A — PWA** _(recommended)_ | Make the current web app installable + offline-tolerant | No (home-screen install only) | 8–13 dev-days | **1.5–2.5 weeks** |
| **B — PWA + Capacitor** | Wrap A in a native shell for App Store / Play Store | Yes | +10–15 dev-days on top of A | **4–6 weeks total** |
| **C — React Native / Expo rewrite** | True native, rebuild every screen | Yes | 50–80 dev-days | **2.5–4 months** |

**Recommendation: Approach A now, keep B as a fast follow only if store distribution becomes a hard requirement.** The app is already mobile-first and the floor staff already run it on phones — a PWA delivers ~90% of the value for ~15% of the cost of a rewrite. C is a multi-month rebuild for marginal gain here and would also force carving a clean mobile API out of today's server-component/server-action backend.

---

## Approach A — PWA (recommended)

Reuses 100% of the current codebase. No store accounts, no app review, ships on the normal Vercel deploy.

### Scope & estimate

| Work | What's involved | Effort |
|---|---|---|
| **Web app manifest + icons** | `app/manifest.ts`, maskable + Apple touch icons from the existing logo, standalone display, theme colors (mostly done in `layout.tsx`) | 0.5 day |
| **Service worker + app-shell caching** | Serwist (Next 16-friendly) — precache shell, stale-while-revalidate for static, network-first for data | 1–2 days |
| **Offline write queue** ⭐ | IndexedDB queue for inward / pack / hamper / dispatch submissions, replay on reconnect, dedupe + "pending sync" UI. **This is the high-value piece** given bad floor internet — losing a submission is costly | 3–5 days |
| **Install UX** | "Add to Home Screen" prompt (Android/desktop), iOS install hint, offline fallback page | 1 day |
| **Web Push** (optional) | VAPID keys, subscription storage, send on existing events; works on Android/desktop + installed iOS PWAs (16.4+) | 2–3 days |
| **Cross-device testing + polish** | Real iPhone + Android: camera, safe-area insets, standalone quirks, offline paths | 2 days |

**Total: 8–13 dev-days (~1.5–2.5 weeks).** Drop the write queue and push and you have an installable, app-shell-offline PWA in **2–3 days** — but the write queue is the part worth doing for a warehouse floor.

### What you get
Home-screen icon, launches full-screen (no browser chrome), works through dead zones for reads and (with the queue) for writes, optional push alerts. What you **don't** get: App Store / Play Store listing, native-only APIs.

---

## Approach B — PWA + Capacitor (if you need the stores)

Everything in A, then wrap it in Capacitor to produce real iOS/Android binaries.

| Extra work (on top of A) | Effort |
|---|---|
| Capacitor setup, native splash/status bar/icons | 2–3 days |
| Native plugins: camera (sharper than html5-qrcode), push (FCM/APNs), haptics | 3–4 days |
| iOS: Apple Developer account ($99/yr), signing, TestFlight, first review | 2–3 days |
| Android: Play Console ($25 one-time), signing, internal track, first review | 1–2 days |
| Native device testing | 2–3 days |

**Total on top of A: ~2–3 weeks. Combined A+B: ~4–6 weeks.**

**Risk:** Apple guideline 4.2 can reject thin "website wrappers." The offline queue + native camera/push from A give it enough native substance to pass, but budget for one rejection round.

---

## Approach C — React Native / Expo rewrite (not recommended here)

Only worth it if the web UI fundamentally can't meet a need (it can). Requires:

- Carving a clean token-auth mobile API out of today's server-component / server-action backend (**1–2 weeks** of backend work before any screen exists).
- Rebuilding all ~20 screens, every form, scanning, offline, and push natively (**6–10 weeks**).
- Store setup + testing (**~2 weeks**).

**Total: ~2.5–4 months.** For this product, that's a lot of cost to re-create UI we already have.

---

## Suggested sequence (for Approach A)

1. Manifest + icons + offline fallback → installable this week.
2. Service worker (app-shell + data caching).
3. **Offline write queue** — the real win for the floor.
4. Push (if wanted).
5. Device testing pass, ship.

Then decide on B (stores) based on whether an install link is enough or the team genuinely needs store presence.

## Risks & notes
- **iOS is the constraint** throughout — PWA install is manual (no auto-prompt), web push needs 16.4+ and an installed PWA, and Capacitor needs a paid Apple account + review.
- Estimates assume the current developer; add ~30–50% for someone new to the codebase, or for Capacitor/RN if it's a first-time setup for them.
- The offline write queue touches the ledger-correction paths — worth a careful test plan so a replayed submission can't double-post stock.
