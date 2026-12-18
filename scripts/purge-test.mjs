// Delete everything that was entered while Test mode was on (is_test = true):
// lots, packing runs, hamper batches, dispatches and RTO cases, plus the stock
// ledger rows, events, audit rows and notifications that hang off them.
//
//   node scripts/purge-test.mjs            dry run: shows what would go
//   node scripts/purge-test.mjs --apply    backs the rows up to a JSON file, then deletes
//
// It refuses to run (and says why) if real data is tangled up with test data,
// for example a real packing run that drew from a test lot, or a test run that
// drew from a real lot. Fix those by hand first.
import { neon } from "@neondatabase/serverless";
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { requireDatabaseUrl } from "./_env.mjs";

const sql = neon(requireDatabaseUrl());
const APPLY = process.argv.includes("--apply");

const codes = async (q) => (await sql.query(q)).map((r) => Object.values(r)[0]);
const B = await codes("select batch_code from batches where is_test");
const R = await codes("select run_code from packing_runs where is_test");
const H = await codes("select hamper_code from hampers where is_test");
const D = await codes("select dispatch_code from dispatches where is_test");
const C = await codes("select case_code from rto_cases where is_test");

console.log(`Test data: ${B.length} lots, ${R.length} packing runs, ${H.length} hamper batches, ${D.length} dispatches, ${C.length} RTO cases`);
if (!(B.length + R.length + H.length + D.length + C.length)) {
  console.log("Nothing is marked as test data.");
  process.exit(0);
}

// ── Safety: nothing real may depend on test data, or the reverse ───────────
const problems = [];
const found = async (label, q, ...params) => {
  const r = await sql.query(q, params);
  if (r.length) problems.push(`${label}: ${r.map((x) => Object.values(x).join(" ")).join(", ")}`);
};
await found("real packing runs drawing from test lots", "select run_code from packing_run_sources where batch_code = any($1) and run_code <> all($2)", B, R);
await found("test packing runs drawing from real lots", "select run_code from packing_run_sources where run_code = any($1) and batch_code <> all($2)", R, B);
await found("real dispatches containing test hampers/runs", "select dispatch_code from dispatch_lines where dispatch_code <> all($1) and ((kind = 'hamper' and ref = any($2)) or run_code = any($3))", D, H, R);
await found("test dispatches containing real hampers/runs", "select dispatch_code from dispatch_lines where dispatch_code = any($1) and ((kind = 'hamper' and ref <> all($2)) or (run_code is not null and run_code <> all($3)))", D, H, R);
if (problems.length) {
  console.log("\nStopped. Real data is mixed up with test data:");
  for (const p of problems) console.log(" - " + p);
  process.exit(1);
}

// ── What goes ──────────────────────────────────────────────────────────────
const entityIds = [...B, ...R, ...H, ...D, ...C];
const caseLike = C.map((c) => `${c}:%`);
const plan = [
  ["dispatch_lines", "dispatch_code = any($1)", [D]],
  ["dispatches", "dispatch_code = any($1)", [D]],
  ["qc_reviews", "hamper_code = any($1)", [H]],
  ["hamper_items", "hamper_code = any($1)", [H]],
  ["hampers", "hamper_code = any($1)", [H]],
  ["packed_stock", "run_code = any($1) or reason = any($2)", [R, [...H.map((h) => `hamper ${h}`), ...D.map((d) => `dispatch ${d}`)]]],
  ["packing_run_sources", "run_code = any($1)", [R]],
  ["packing_runs", "run_code = any($1)", [R]],
  ["batch_stock", "batch_code = any($1)", [B]],
  ["batches", "batch_code = any($1)", [B]],
  ["rto_batch_lines", "case_code = any($1)", [C]],
  ["rto_disposition_log", "case_code = any($1)", [C]],
  ["rto_packaging_log", "case_code = any($1)", [C]],
  ["rto_cases", "case_code = any($1)", [C]],
  ["notifications", "entity_id = any($1) or entity_id like any($2)", [entityIds, caseLike]],
  ["audit_log", "entity_id = any($1) or entity_id like any($2)", [entityIds, caseLike]],
  ["events", "entity_id = any($1)", [entityIds]],
];

const backup = {};
for (const [table, where, params] of plan) {
  backup[table] = await sql.query(`select * from ${table} where ${where}`, params);
  console.log(`  ${table.padEnd(22)} ${backup[table].length}`);
}
if (!APPLY) {
  console.log("\nDry run, nothing deleted. Run again with --apply to delete.");
  process.exit(0);
}

const file = join(tmpdir(), `ops-test-data-backup-${Date.now()}.json`);
writeFileSync(file, JSON.stringify(backup, null, 1));
console.log(`\nBackup written to ${file}`);
await sql.transaction((txn) => plan.map(([table, where, params]) => txn.query(`delete from ${table} where ${where}`, params)));
console.log("Deleted.");
