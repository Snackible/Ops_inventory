// Seed demo data so every module can be built and clicked through before the
// upstream modules exist. Idempotent: if the marker event is present, it exits.
//
//   npm run db:seed
//
// Demo SKUs use real flavour codes from PLAN.md Appendix A (PR = Peri Peri Ragi
// Chips, QP = Quinoa Puffs, etc.) with a pack size suffix.

import { neon } from "@neondatabase/serverless";
import { requireDatabaseUrl } from "./_env.mjs";

const sql = neon(requireDatabaseUrl());

const marker = await sql.query(
  "select 1 from events where type = 'seed.loaded' limit 1",
);
if (marker.length > 0) {
  console.log("Seed already loaded (seed.loaded event present). Nothing to do.");
  process.exit(0);
}

// Packed stock: two runs of one SKU (so FIFO has something to order) plus a
// second SKU, with one hamper already having taken a few bags.
const packed = [
  { sku: "PR07-57g", run: "PR07-00042-01", qty: 120, reason: "packed", days: 6 },
  { sku: "PR07-57g", run: "PR07-00042-02", qty: 120, reason: "packed", days: 3 },
  { sku: "QP03-20g", run: "QP03-00051-01", qty: 200, reason: "packed", days: 4 },
  { sku: "PR07-57g", run: "PR07-00042-01", qty: -18, reason: "hamper", days: 1 },
];
for (const p of packed) {
  await sql.query(
    `insert into packed_stock (sku, run_code, qty, reason, actor, ts)
     values ($1, $2, $3, $4, 'dev', now() - ($5 || ' days')::interval)`,
    [p.sku, p.run, p.qty, p.reason, String(p.days)],
  );
}

// A handful of events so the notifications and admin views have something to show.
const events = [
  { type: "inward.registered", module: "m3", et: "batch", eid: "PR07-00042", days: 7 },
  { type: "inward.accepted", module: "m3", et: "batch", eid: "PR07-00042", days: 7 },
  { type: "packing.completed", module: "m4", et: "run", eid: "PR07-00042-01", days: 6 },
  { type: "packing.completed", module: "m4", et: "run", eid: "PR07-00042-02", days: 3 },
  { type: "hamper.submitted", module: "m5", et: "hamper", eid: "HMP-0007", days: 1 },
];
for (const e of events) {
  await sql.query(
    `insert into events (type, module, actor, entity_type, entity_id, payload, ts)
     values ($1, $2, 'dev', $3, $4, $5::jsonb, now() - ($6 || ' days')::interval)`,
    [e.type, e.module, e.et, e.eid, JSON.stringify({ seed: true }), String(e.days)],
  );
}

// Audit trail for the admin history view.
await sql.query(
  `insert into audit_log (actor, action, entity_type, entity_id, before, after)
   values ('dev', 'batch.accepted', 'batch', 'PR07-00042', $1::jsonb, $2::jsonb)`,
  [JSON.stringify({ status: "pending" }), JSON.stringify({ status: "accepted" })],
);

// Marker last, so a crash mid-seed does not leave it looking complete.
await sql.query(
  `insert into events (type, module, actor, payload)
   values ('seed.loaded', 'm0', 'system', $1::jsonb)`,
  [JSON.stringify({ at: new Date().toISOString() })],
);

console.log("Seed loaded: packed_stock, events, audit_log.");
