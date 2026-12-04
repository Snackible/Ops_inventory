# Changelog

Version tracking started 2026-12-04 (app version lives in `package.json`, shown
in the footer of every page). Bump it (semver) in the same commit as a
notable change, and add an entry here.

## 1.1.0 — 2026-12-04

- Version tracking: app version + commit shown in the footer, this changelog.
- Inward: wire up the vendor label photo upload (`label_photo_url` was a live
  column since M3 but had no form field — replaced the stale "comes with M7"
  placeholder).
- Fix two wide tables (Daily output, Activity log) that clipped instead of
  scrolling on narrow screens.
- Inward: printable QR batch labels; Pack: scan a label to fill in the batch.
- Admin: live inventory (raw + in-process bulk, packed stock); Pack: pack-size
  presets from the QC tool sheet.

## 1.0.0 — baseline

Everything shipped before version tracking started, condensed:

- **M0 Foundation** — Next.js + Neon DB shell, event log, packed-stock
  contract.
- **M1 Login & roles** — shared-sheet sign-in, operator/QC/admin roles,
  sessions.
- **M2 Master data** — flavour codes, live vendor reads from the Ratecard.
- **M3 Inward** — bulk lot registration, batch codes, admin arrival check,
  invoice upload, searchable PO/vendor/flavour pickers with autofill.
- **M4 Packing** — checkout/return runs, soft FIFO, loss flag, writes packed
  stock.
- **M5 Hampers & QC** — hamper batches from box presets, carton FIFO, QC
  queue.
- **M6 Dispatch** — log approved hampers and loose cartons out.
- **M7 Notifications & photos** — in-app bell from events, Google Drive photo
  uploads.
- **M8 Admin views** — stock & age, alerts, daily output, trace search,
  analytics by item/vendor.
- UI polish: depth, iconography, floating nav, refined home + login.
