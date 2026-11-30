# WORK IN PROGRESS — read before you start building

_Last updated: 30 Nov 2026 — **Track A (M0, M2, M3, M4, M8) is complete and merged to `main`.**_

This file says who is building what right now, so two people don't touch the
same thing. **Update it when you pick up or finish a module.** Full plan: `PLAN.md`
(section 9A has the modules and the two-developer split).

## In progress

| Module | What | Owner | Branch | Status |
|---|---|---|---|---|
| **M0 — Foundation** | App shell, Neon DB + migrations, event log, packed-stock contract, seed | Claude (for Aditi) | `main` | ✅ Done (on `main`) |
| **M2 — Master data** | Flavour codes + Ratecard/vendor reads | Claude (for Aditi) | `main` | ✅ Merged (#1) |
| **M3 — Inward** | Bulk lots, batch codes, admin arrival check, raw-stock ledger | Claude (for Aditi) | `main` | ✅ Merged (#4) |
| **M4 — Packing** | Packing runs, soft FIFO, loss flag, writes packed stock | Claude (for Aditi) | `main` | ✅ Merged (#3) |
| **M8 — Admin views** | Stock & batch age, trace search, alerts & flags, daily output (read-only) | Claude (for Aditi) | `main` | ✅ Merged (#5) |
| **M1 — Login & roles** | Sign-in vs shared logins sheet (pinVault), Ops roles tab, sessions, replaces the session stub | Claude (for Aditi) | `m1-login` | **Building now → PR** |

M0 is the base everyone branches off, so it lands on `main` directly. Everything
after M0 should go on its own branch (`m1-login`, `m2-master-data`, …) and come
back as a PR, per PLAN.md section 9A rule 5.

## Safe to start now (don't wait for me)

All of **Track B** is open and unblocked — Track A is merged and provides what it needs:
- **M7 (Notifications & photos)** — reads the event log (`listEvents`), uploads photos to the Shared Drive.
- **M5 (Hampers & QC)** — takes packed bags via `lib/packedStock.ts` (`takePackedStock`, `getOldestPackedRun`), box presets via `lib/ratecard.ts`.
- **M6 (Dispatch)** — QC-approved hampers + loose cartons off packed stock.

Reference while building: flavours/vendors/presets via `lib/flavourCodes.ts`, `lib/vendors.ts`, `lib/ratecard.ts`; inward batches via `lib/batches.ts`; packing via `lib/packing.ts`.
- **Inward is being built (M3).** M4 (Packing) will read accepted batches + raw
  stock through `lib/batches.ts` (`getOldestOpenBatch`, `takeBatchStock`).

## Ground rules (from PLAN.md 9A)

1. Each module **owns its own tables and its own `db/migrations/NNNN_mX_*.sql` file.**
   Never edit another module's migration. Add a new numbered one.
2. Only the owner writes to a module's tables. Everyone else reads through the small
   function the owner exposes in `lib/`.
3. Modules talk through the **event log** (`logEvent()` in `lib/events.ts`), not by
   importing each other's internals. M7 turns events into notifications.
4. Build against the **seed data** M0 ships so you're not blocked on upstream modules.
5. **One module = one branch = one PR**, reviewed by a neighbouring module's owner.

## The A↔B meeting point

Track A's packing (M4) writes packed stock; Track B's hampers/dispatch (M5/M6) take
from it. That interface is fixed in M0 so B isn't blocked:
`addPackedStock()`, `takePackedStock()`, `getOldestPackedRun()` in `lib/packedStock.ts`.

## Still needs a human (not code)

- Decide **who takes Track A vs Track B**.
- Create the **Ops Inventory roles tab** in the shared logins spreadsheet
  (`username` | `ops_inventory_role` = operator/qc/admin). Login is blocked for
  anyone not in it (M1 enforces this).
- **Rotate the Google service-account key** before this goes live.
