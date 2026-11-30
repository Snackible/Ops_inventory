# Ops Inventory

Snackible operations: inward (bulk lots + batch codes), packing runs with soft
FIFO, hamper logging, QC approval, and dispatch — phone-first, for the floor.

Full plan and all decisions: **[PLAN.md](PLAN.md)**.
Who is building what right now: **[WORKING.md](WORKING.md)** — read it before you start.

## Stack

- **Next.js 16** (App Router) + **React 19**, **Tailwind 4** — same as PO Card Generator and B2B Ratecard
- **Neon** (Postgres) for the stock ledger and traceability
- **Vercel** hosting
- Google service account for the vendor sheet, shared logins sheet, and photo Drive

## Getting started

```bash
npm install
cp .env.example .env.local   # then fill in DATABASE_URL (from Neon)
npm run db:migrate           # create tables
npm run db:seed              # demo data so every module is build-able
npm run dev                  # http://localhost:3000
```

The home screen works without a database (it shows a setup hint); everything data-
driven needs the two db steps above.

## How the build is split

Nine modules (**M0–M8**), two developer tracks, communicating only through the
event log and each module's small `lib/` functions — never by importing each
other's internals. See [PLAN.md](PLAN.md) section 9A and [WORKING.md](WORKING.md).

```
M0 Foundation ──┬─ M1 Login & roles ─┬─ M3 Inward ─ M4 Packing ─┐
   (this)       ├─ M2 Master data ───┘                           ├─ M8 Admin views
                └─ M7 Notifications ─── M5 Hampers & QC ─ M6 Dispatch
```

## What M0 (this module) provides

| File | Purpose |
|---|---|
| `lib/db.ts` | Lazy Neon client — `getDb()`, used as a tagged template |
| `lib/events.ts` | **Event log** (`logEvent`, `listEvents`) — the backbone every module writes to |
| `lib/audit.ts` | **Audit log** (`audit`) — who changed what, for admin history & complaints |
| `lib/packedStock.ts` | **A↔B contract**: `addPackedStock`, `takePackedStock`, `getOldestPackedRun`, `getPackedStockBySku` |
| `lib/session.ts` | `getCurrentUser()` **stub** — M1 replaces this with real sign-in |
| `lib/api.ts` | Response conventions: `ok()`, `fail()`, `route()` |
| `components/AppShell.tsx` | Phone-first, role-aware shell with bottom nav |
| `db/migrations/` | Numbered SQL migrations; M0 ships `0000_m0_foundation.sql` |
| `scripts/migrate.mjs`, `scripts/seed.mjs` | Migration runner + demo seed |
| `app/api/health`, `app/api/events` | Health check and event feed endpoints |

## Rules for adding a module

1. Your module owns its own tables and its own `db/migrations/NNNN_mX_*.sql` file.
   Never edit another module's migration — add a new numbered one.
2. Only the owner writes to a module's tables; everyone else reads through the
   function the owner exposes in `lib/`.
3. Emit domain events with `logEvent()`; don't call other modules directly.
4. Build against the seed data so you're not blocked on upstream modules.
5. One module = one branch = one PR.

## Deploying to Vercel

Standard Next.js app — Vercel auto-detects it. Set the environment variables in
the Vercel project (the repo holds no secrets). Full checklist and gotchas:
**[DEPLOY.md](DEPLOY.md)**.

## Security (repo is public)

No keys, `.env` files, vendor details or real data in git (`.gitignore` enforces
`.env*`). Secrets live in `.env.local` and in Vercel's environment settings only.
