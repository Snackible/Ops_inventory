# WORK IN PROGRESS — read before you start building

_Last updated: 30 Nov 2026_

This file says who is building what right now, so two people don't touch the
same thing. **Update it when you pick up or finish a module.** Full plan: `PLAN.md`
(section 9A has the modules and the two-developer split).

## In progress

| Module | What | Owner | Branch | Status |
|---|---|---|---|---|
| **M0 — Foundation** | App shell, Neon DB + migrations, event log, packed-stock contract, seed | Claude (for Aditi) | `main` | ✅ Done (on `main`) |
| **M2 — Master data** | `flavour_codes` (Appendix A) + suggest/confirm; live reads of Ratecard catalog, hamper presets, vendor sheet | Claude (for Aditi) | `m2-master-data` | 🔵 In review (PR #1) |
| **M3 — Inward** | Register bulk lots, `PR07-00042` batch-code generator, best-before, PO link, admin accept/hold/reject; raw-stock ledger for M4 | Claude (for Aditi) | `m3-inward` (on M2) | 🔵 In review (PR #2) |
| **M4 — Packing** | Packing runs, soft FIFO, two-batch runs (dips), leftover + >1% loss flag, run code `PR07-00042-03`, writes packed-bag stock | Claude (for Aditi) | `m4-packing` (on M3) | **Building now → PR** |

M0 is the base everyone branches off, so it lands on `main` directly. Everything
after M0 should go on its own branch (`m1-login`, `m2-master-data`, …) and come
back as a PR, per PLAN.md section 9A rule 5.

## Safe to start now (don't wait for me)

- **Track B, M1 (Login & roles):** mostly sheet + `pinVault.js` logic copied from
  OpsxB2B_Dashboard. Only needs M0 for the app shell wiring, which is nearly done.
- **Master data is being built (M2).** Once its PR merges, read flavours/vendors/
  presets through `lib/flavourCodes.ts`, `lib/vendors.ts`, `lib/ratecard.ts`.
- **Packed stock is being fed by M4.** Track B reads via `lib/packedStock.ts`; still fine to build on seed data until M4 merges.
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
