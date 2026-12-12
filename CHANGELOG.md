# Changelog

Version tracking started 2026-12-04 (app version lives in `package.json`, shown
in the footer of every page). Bump it (semver) in the same commit as a
notable change, and add an entry here.

## 1.9.0 — 2026-12-12

- Phone app: Ops Inventory is now installable (Android: Install prompt;
  iPhone: Share → Add to Home Screen) and opens fullscreen. Same app, same
  login — browsers are unchanged.
- Works through patchy wifi: screens you've opened stay readable offline
  (with an "offline" banner), and the main forms — inward, pack, hampers,
  QC, dispatch, manual stock entries, arrival checks, pack returns and RTO
  actions — save to the device when there's no connection and send
  themselves when it returns. A "N changes waiting to sync" pill shows
  what's queued; anything the server rejects is listed for review instead
  of vanishing. Photo uploads and things that need an instant server answer
  (new RTO case, new flavour code, admin record edits) still need a
  connection.
- Replay-safe: every saved change carries a unique key and the server
  remembers it (`idempotency_keys`, migration 0018), so a retry after a
  dropped connection can never be applied twice.
- Admin: new Photos page (Admin → Photos) listing every label photo,
  invoice, batch-decision photo and hamper QC photo uploaded to Drive,
  with a direct link to each file and to the Drive folder. Works the same
  on web and in the app.
- Logging out clears the saved offline pages from the device.

## 1.8.1 — 2026-12-11

- Packing now has an admin-only "Active packing — on the floor now"
  section: every run checked out but not yet returned, with how much
  bulk is out, who has it, how long it's been out, and a FIFO flag.
  Read-only oversight — operators still act on these under "Awaiting
  return."
- Fixes from re-examining 1.8.0: manual raw-stock entry no longer
  crashes (it was hitting the batch-code and flavour-FK rules and firing
  a false "arrival pending" alert); voiding a packed manual entry now
  refuses if those bags were already used instead of pushing the ledger
  negative; RTO reuse of a zero-qty line is blocked before any write;
  and QC's accept-to-print label tab no longer gets popup-blocked.

## 1.8.0 — 2026-12-11

- QC/admin: accepting a batch now opens its label (QR) in a new tab,
  ready to print, instead of needing a separate trip to find it.
- Arrival checks now has a "Previously decided" tab alongside the
  to-check queue, so accepted/held/rejected lots stay visible, not just
  the pending ones.
- A batch can now carry a photo — a prominent upload button next to
  reject (for damage proof), and "add a photo" on any already-decided
  lot, accepted included, any time.
- RTO's page is now two tabs: Active (active cases + full case tracking)
  and Add new (the registration form), instead of everything stacked.
- New Inventory tab for admin (replaces Home's old redirect to the
  dashboard — the Admin tab still reaches the dashboard separately):
  what's on hand right now (raw, in-progress, packed by SKU), plus a
  manual stock entry form. Manual entries are batch-style like RTO's
  batch lines — one date and one mandatory reason per submission, any
  number of packed/not-packed lines — and ride the same packed_stock/
  batch ledgers as everything else, so they're real stock, not a side
  note. Entries can be voided (reversed) later, never silently edited.
- New daily EOD email (same Resend setup as RTO reminders) summarizing
  the day's inward, packing, dispatch, wastage and manual entries — never
  logins or other account activity — sent once a day, only when there
  was something to report.

## 1.7.0 — 2026-12-09

- Redesigned the RTO workflow: a case is now **registered** with an expected
  delivery date and shows under a new "Active RTOs" tab until someone
  (admin) marks it **delivered**. Manufacturing date, expiry date and
  condition are no longer required when a batch line is created — only
  once it's decided.
- Replaced the old 7-action disposition form as the main admin flow with a
  single **Reuse or Trash** call per batch line, made once the case is
  delivered (admin only). Reuse requires mfg. and expiry dates and credits
  `packed_stock`; Trash just closes it out. The old disposition log still
  exists in the code and keeps showing past entries as read-only history,
  but is no longer how new entries get made.
- Added vendor/owner/reason autofill (suggested from past cases) to the
  Accept RTO case form.
- Added daily email reminders (via Resend) for RTO cases that are overdue
  for delivery and for Reuse-decided batch lines nearing expiry, sent to
  every admin's email address (sourced from the shared Ops Inventory roles
  sheet) — a new `/api/cron/rto-reminders` route, scheduled daily via
  Vercel Cron.

## 1.6.0 — 2026-12-09

- Added a batch number field to the RTO packaging log, alongside the SKU
  field — optional, same as SKU, and suggested from the case's own batch
  lines.
- SKU, batch number and qty returned are now on the Accept RTO case form
  itself (they were previously only reachable from the case's own detail
  page after creating it) — filling them in creates the case's first batch
  line in the same step.
- Every SKU field in RTO (accept form, batch lines, packaging log) now
  suggests from the real product catalog and shows the matched product's
  name, instead of a bare, unexplained SKU code.
- RTO-returned stock that's logged as intact can now actually flow back
  into sellable inventory: a disposition log entry gets a "add this qty
  back to sellable stock" option (gated to batch lines QC marked intact),
  which credits the SKU's `packed_stock` so Pack/Dispatch can use it again.
  Before this, accepting or dispositioning an RTO case never touched real
  stock — it was pure tracking/P&L.

## 1.5.1 — 2026-12-09

- Fixed the bottom nav on phone: at 9 role-tabs (RTO added a 9th) it no
  longer fits a phone-width screen, so it now scrolls horizontally and
  scrolls the active tab into view on load, instead of clipping tabs
  off-screen with nothing to show it.
- RTO's packaging log scrapped units (`qty_scrapped`) now count toward the
  admin "Wastage analysis" card, as their own count alongside the existing
  kg-based packing-loss total (kept separate since they're different units
  of waste, not merged into one number).
- Added a SKU field to the RTO packaging log — operators had no way to say
  which SKU a packaging item was received against, only a free-text item
  description. The field suggests SKUs already logged on the case's own
  batch lines.

## 1.5.0 — 2026-12-09

- Added RTO (Return to Origin): a new module (M9) for a vendor/distributor
  truck return or a bounced-back dispatch. Operators accept a case
  (`/rto`), then add its batch lines, disposition log (resold / repacked /
  clearance / staff sale / donated / sampled / disposed) and packaging log
  from the case's own page (`/rto/:code`) — ported from the standalone
  "ops-reject-returns-tracker" spreadsheet (Return_Cases / Batch_Lines /
  Disposition_Log / Packaging_Log / Case_PnL), with the case P&L (net loss,
  recovery %, pending stock) computed in `lib/rto.ts` instead of spreadsheet
  formulas. Left out of the port: the spreadsheet's "suggested action"
  auto-scoring and its per-channel handling-cost defaults — both need a
  priced product master (selling price, shelf life %, handling rate per
  channel) this app doesn't mirror; QC picks the channel/decision directly
  instead of trusting an invented number. Admin sees RTO cases, net loss and
  pending units on the dashboard (both Overview and Classic layouts).
- Reverted the previous version's `OverviewPanel` rollout off every
  non-admin page. 1.4.7 said operators would get the same bold
  hero-stat-plus-trend-chart device on their own pages — on review, that's
  now Admin-only (with the Admin dashboard's own Overview/Classic toggle
  unaffected): Inward, Pack, Hampers, QC and Dispatch are back to their
  plain form-and-recent-list layout, and the per-module `get*Daily` queries
  that only fed those panels were removed.

## 1.4.7 — 2026-12-09

- Real dark mode: the `.dark` palette already existed in `globals.css` but had
  no switch — added `ThemeToggle` (sun/moon button in the header), and the
  pre-paint init script now falls back to system preference when the user
  hasn't chosen. Every page themes automatically since the whole design
  system runs on CSS custom properties.
- Replaced the flat "grid of same-size stat cards" pattern with a bold
  `OverviewPanel` device: one unified card — icon-chip header, a hero number,
  inline (card-less) stats, and a real SVG trend line — on every page that has
  daily activity: Admin, Inward, Pack, Hampers, QC and Dispatch. Each new
  trend is backed by a real day-grouped SQL query (`getInwardDaily`,
  `getPackingDaily`, `getHamperDaily`, `getQcDaily`, `getDispatchDaily`), so
  operators (not just admins viewing `/admin`) get the same data presence on
  their own pages.
  The Admin dashboard keeps both layouts — a per-browser "Overview / Classic"
  switch remembers which one was picked, so the old KPI grid stays available
  rather than being deleted outright.
- Extracted the shared pieces so this isn't duplicated five times:
  `lib/useCountUp.ts` (count-up + reduced-motion hooks), `lib/tone.ts`'s new
  `toneVarName` map (tone → raw CSS custom property, for SVG stroke/fill), and
  `components/OverviewPanel.tsx` itself.

## 1.4.6 — 2026-12-09

- Every work page (Inward, Checks, Pack, Hampers, QC, Dispatch, Master) now
  gets a colour-coded icon chip in its header and its recent-item list rows,
  matching the hue its tab already uses in the bottom nav — the admin
  dashboard's visual language, brought to the rest of the app. Shared the tone
  map (`lib/tone.ts`) and a `PageHeader` component instead of duplicating it
  per page.

## 1.4.5 — 2026-12-09

- Dispatch now carries a channel (B2B, Ecom, GT/MT, Other), since not every
  dispatch is a B2B order. The B2B order picker (the Delivery Tracker mirror)
  only shows, and only an order ref is ever saved, for the "b2b" channel — the
  other channels are logged here and never touch that sheet. Recent dispatches
  and the admin dispatch-edit panel show the channel.

## 1.4.4 — 2026-12-09

- Dispatch opens to operators, not just admin (new "Dispatch" nav tab), so
  logging what leaves the building no longer needs an admin on hand.
- Dispatch can now tie a log to a real B2B order: a searchable picker (ref,
  client or item) mirrors the Delivery Tracker's order sheet into the DB, the
  same local-first pattern as vendors/Ratecard/PO cards. Read-only — logging a
  dispatch here never writes back to that sheet. Needs the Delivery Tracker's
  new `/api/service-orders` endpoint (that app's v1.4.1+) and matching
  `DELIVERY_TRACKER_BASE_URL` / `DELIVERY_TRACKER_SERVICE_KEY` env vars; hidden
  until both are set. Master data gets a fourth Resync source ("B2B orders").

## 1.4.3 — 2026-12-09

- Fix: hamper box presets and add-ons showed up empty on Hampers/Master. The
  mirror was reading two endpoints the B2B Ratecard app doesn't have
  (`/api/hamper/boxes`, `/api/hamper/addons`) instead of its real one
  (`/api/hamper/box-types`) — since the sync fetched the catalog, boxes and
  add-ons together, the missing endpoints silently emptied the catalog too.
  Pre-existing, not caused by the DB-mirror change; just surfaced by it.
- Pack: the batch field now searches by item name (and flavour code), not
  just the exact batch code — matches the Inward form's vendor/flavour/PO
  search instead of a plain dropdown.
- Inward: vendor invoice/label photo pickers are real buttons now instead of
  the bare OS file-input text.

## 1.4.2 — 2026-12-07

- Tab switches no longer block on the data: every page now renders its shell
  (header, nav, title) instantly and streams each data region in behind a shaped
  skeleton, instead of waiting for the slowest query before showing anything.
- The B2B Ratecard (catalog + box/add-on presets) and PO Card Generator (saved
  purchase orders) are now mirrored into our own database — the same local-first
  pattern vendors already use — so Inward/Hampers/Master never block on another
  Vercel deployment on the hot path. Refreshed in the background when stale and on
  an admin's **Resync** (Master data); the upstreams stay the source of truth
  (migration `0009`, `source_cache` table). Both caches self-seed on first load.
- Master data: one **Resync** control per mirrored source (vendors, Ratecard,
  purchase orders), replacing the vendors-only button.

## 1.4.1 — 2026-12-07

- Pack scan: scanning a batch now autofills "Bulk taken" with that batch's full
  remaining stock (the common case — pack the whole shipment; adjust down by hand
  if not), and warns in amber when the scanned batch isn't the oldest, so a scan
  can't quietly skip FIFO (the server already requires a reason either way).
- Ratecard and PO-card reads now use Next's shared Data Cache (a few-minute
  refresh for everyone, not one external fetch per page load per instance), so
  the Inward/Hampers/Master pages stop re-hitting those apps on every visit.
- Vendors fall back to a direct sheet read if the mirror table isn't there yet,
  so the app keeps working before migration `0007` is applied (just not as fast).
- Activity log drops the internal "Module" column.
- Loading skeletons: admin report pages get a table-shaped skeleton, distinct from
  the form/list/dashboard shapes.

## 1.4.0 — 2026-12-07

- Vendors are now mirrored into our own database instead of being read live from
  the Google Sheet on every page. Reads are one fast local query; the mirror is
  refreshed in the background when it goes stale, on an admin's manual **Resync**
  (Master data), and automatically right after a new vendor is added. The sheet
  stays the source of truth — the DB copy is a cache (migration `0007`,
  `vendors` + `sync_state` tables).
- Slow upstreams can no longer stall a page: every external read (vendor sheet,
  Ratecard, PO cards) now has an 8s timeout, and vendor reads never block on the
  network at all.
- Switching tabs lands on a shaped skeleton of the page (header, content, nav)
  instead of a lone spinner, so navigation feels instant even before data arrives.
- More colour: each area of the app has its own hue — the nav tabs, the dashboard
  KPIs, and the report/deeper-view cards now read in blue, violet, rose, teal,
  green and amber alongside the burnt-orange brand (both light and dark).
- Footer version/commit line is pinned to the bottom of the page instead of
  floating under short content.

## 1.3.0 — 2026-12-07

- Admins now land on the dashboard (`/admin`) instead of the operator home.
- Admin dashboard redesigned: animated KPI cards (count-up), a **wastage
  analysis** panel (total packing loss, weighted avg loss % against the 1%
  target, worst offenders by item), live inventory with inline bars, and
  item/vendor breakdowns with kg bars. Deeper reports moved under a tidy
  "Deeper views" card row.
- Motion: dependency-free entrance + bar-grow animations, honoured by the
  existing reduced-motion rule.

## 1.2.0 — 2026-12-04

- Admin: edit past entries — correct an inward lot, hamper batch, dispatch
  record or completed pack run already on file. Metadata fields (names, refs,
  dates, notes) are a plain update; quantity-type fields (kg, bag counts,
  bulk returned) are applied as ledger corrections and refused if they'd push
  stock below zero.
- Inward: QR lot label can be saved as a PNG image, not just printed; the
  print no longer stretches to fill a whole page.
- `/api/notifications` was paying three sequential DB round trips per poll;
  folded two into one query.
- Consistency pass across the app: shared `.field`/`.btn` classes restored
  where components had drifted to hand-rolled styling (several inputs had
  silently lost their focus ring), Phosphor icons in place of unicode
  glyphs/emoji, tabular numerals in tables.
- Login: redesigned with a branded split-screen layout instead of a plain
  centered card.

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
