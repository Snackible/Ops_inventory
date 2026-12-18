import { getDb } from "./db";
import { getRtoSummary, type RtoSummary } from "./rto";

// M8 Admin views: read-only reporting over every module's tables. As the
// reporting module it is allowed to read other modules' tables directly (PLAN.md
// 9A). It writes nothing. Where a leg of a report needs a module that is not built
// yet (hampers/QC in M5, dispatch in M6), it degrades gracefully.

// ── 1. Stock & batch age ────────────────────────────────────────────────────

export interface RawStockRow {
  batch_code: string;
  flavour_code: string;
  product_name: string;
  vendor_code: string;
  arrival_date: string;
  best_before: string | null;
  remaining_kg: number;
  age_days: number;
}

export interface PackedStockRow {
  sku: string;
  remaining: number;
}

export async function getStockOverview(): Promise<{
  raw: RawStockRow[];
  packed: PackedStockRow[];
}> {
  const sql = getDb();
  const raw = (await sql`
    select b.batch_code, b.flavour_code, b.product_name, b.vendor_code,
           b.arrival_date::text as arrival_date, b.best_before::text as best_before,
           coalesce(sum(s.qty_kg), 0)::float8 as remaining_kg,
           (current_date - b.arrival_date) as age_days
    from batches b
    join batch_stock s on s.batch_code = b.batch_code
    where b.status = 'accepted' and not b.is_test
    group by b.batch_code, b.flavour_code, b.product_name, b.vendor_code,
             b.arrival_date, b.best_before
    having coalesce(sum(s.qty_kg), 0) > 0
    order by age_days desc, b.batch_code
  `) as RawStockRow[];

  const packed = (await sql`
    select sku, sum(qty)::int as remaining
    from packed_stock
    where run_code is null or run_code not in (select run_code from packing_runs where is_test)
    group by sku
    having sum(qty) <> 0
    order by sku
  `) as PackedStockRow[];

  return { raw, packed };
}

// ── 1b. Live inventory by item ──────────────────────────────────────────────
// What getStockOverview's "raw" bucket misses: bulk that's been checked out
// for packing but not yet returned is no longer in batch_stock (it was taken
// out onto the floor), and isn't in packed_stock yet either — it's genuinely
// in process. Without it, raw + packed understates what's actually on hand.

export interface LiveInventoryItemRow {
  flavourCode: string;
  productName: string;
  rawKg: number;
  wipKg: number;
}

export async function getLiveInventory(): Promise<{
  byItem: LiveInventoryItemRow[];
  bySku: PackedStockRow[];
}> {
  const sql = getDb();

  const [raw, wip, names, bySku] = await Promise.all([
    sql`
      select b.flavour_code, coalesce(sum(s.qty_kg), 0)::float8 as raw_kg
      from batches b
      join batch_stock s on s.batch_code = b.batch_code
      where b.status = 'accepted' and not b.is_test
      group by b.flavour_code
    `,
    sql`
      select b.flavour_code, coalesce(sum(prs.input_kg), 0)::float8 as wip_kg
      from packing_run_sources prs
      join packing_runs pr on pr.run_code = prs.run_code
      join batches b on b.batch_code = prs.batch_code
      where pr.status = 'checked_out' and not pr.is_test and not b.is_test
      group by b.flavour_code
    `,
    sql`select distinct flavour_code, product_name from batches`,
    sql`
      select sku, sum(qty)::int as remaining
      from packed_stock
      where run_code is null or run_code not in (select run_code from packing_runs where is_test)
      group by sku
      having sum(qty) <> 0
      order by sku
    `,
  ]) as [
    { flavour_code: string; raw_kg: number }[],
    { flavour_code: string; wip_kg: number }[],
    { flavour_code: string; product_name: string }[],
    PackedStockRow[],
  ];

  const nameMap = new Map(names.map((n) => [n.flavour_code, n.product_name]));
  const rawMap = new Map(raw.map((r) => [r.flavour_code, r.raw_kg]));
  const wipMap = new Map(wip.map((w) => [w.flavour_code, w.wip_kg]));
  const codes = new Set<string>([...rawMap.keys(), ...wipMap.keys()]);

  const byItem = [...codes]
    .map((code) => ({
      flavourCode: code,
      productName: nameMap.get(code) ?? code,
      rawKg: rawMap.get(code) ?? 0,
      wipKg: wipMap.get(code) ?? 0,
    }))
    .filter((r) => r.rawKg > 0 || r.wipKg > 0)
    .sort((a, b) => b.rawKg + b.wipKg - (a.rawKg + a.wipKg));

  return { byItem, bySku };
}

// ── 2. Alerts & flags ───────────────────────────────────────────────────────

const ALERT_TYPES = [
  "packing.loss_flagged",
  "packing.fifo_skipped",
  "inward.rejected",
  "inward.held",
  "qc.rejected",
] as const;

export interface AlertRow {
  id: number;
  ts: string;
  type: string;
  actor: string | null;
  entity_type: string | null;
  entity_id: string | null;
  payload: unknown;
}

export async function getAlerts(limit = 50): Promise<{
  flags: AlertRow[];
  pendingArrivals: number;
}> {
  const sql = getDb();
  const lim = Math.min(Math.max(limit, 1), 200);
  const flags = (await sql`
    select id, ts, type, actor, entity_type, entity_id, payload
    from events
    where type = any(${ALERT_TYPES as unknown as string[]})
      and (entity_id is null or entity_id not in (
        select batch_code from batches where is_test
        union select run_code from packing_runs where is_test
        union select hamper_code from hampers where is_test))
    order by id desc
    limit ${lim}
  `) as AlertRow[];
  const pending = (await sql`
    select count(*)::int as n from batches where status = 'pending' and not is_test
  `) as { n: number }[];
  return { flags, pendingArrivals: pending[0]?.n ?? 0 };
}

// ── 3. Daily output ─────────────────────────────────────────────────────────

export interface DailyRow {
  day: string;
  registered: number;
  accepted: number;
  runs: number;
  bags: number;
}

export async function getDailyOutput(days = 14): Promise<DailyRow[]> {
  const sql = getDb();
  const since = `${Math.min(Math.max(days, 1), 90)} days`;
  const registered = (await sql`
    select to_char(created_at::date, 'YYYY-MM-DD') as day, count(*)::int as n
    from batches where not is_test and created_at >= current_date - ${since}::interval
    group by day
  `) as { day: string; n: number }[];
  const accepted = (await sql`
    select to_char(decided_at::date, 'YYYY-MM-DD') as day, count(*)::int as n
    from batches where not is_test and status = 'accepted' and decided_at >= current_date - ${since}::interval
    group by day
  `) as { day: string; n: number }[];
  const packing = (await sql`
    select to_char(returned_at::date, 'YYYY-MM-DD') as day,
           count(*)::int as runs, coalesce(sum(bags_filled), 0)::int as bags
    from packing_runs
    where not is_test and status = 'completed' and returned_at >= current_date - ${since}::interval
    group by day
  `) as { day: string; runs: number; bags: number }[];

  const map = new Map<string, DailyRow>();
  const ensure = (day: string) => {
    if (!map.has(day)) map.set(day, { day, registered: 0, accepted: 0, runs: 0, bags: 0 });
    return map.get(day)!;
  };
  for (const r of registered) ensure(r.day).registered = r.n;
  for (const r of accepted) ensure(r.day).accepted = r.n;
  for (const r of packing) {
    const row = ensure(r.day);
    row.runs = r.runs;
    row.bags = r.bags;
  }
  return [...map.values()].sort((a, b) => (a.day < b.day ? 1 : -1));
}

// ── 3b. Analytics summary over a custom date range ─────────────────────────
// Powers the home page's date-filterable dashboard. Degrades per-section is not
// attempted here — a missing table (fresh DB, module not migrated yet) fails the
// whole call, and the caller falls back to zeros, same as loadDashboard already does.

export interface AnalyticsSummary {
  // kgReceived / pcsReceived leave out rejected lots: stock that was turned away
  // at the door was never "received". `lots` is the status split of the lots
  // registered in the range (a cohort), while accepted/held/rejected above count
  // decisions made in the range.
  inward: {
    registered: number;
    kgReceived: number;
    pcsReceived: number;
    accepted: number;
    held: number;
    rejected: number;
    lots: { accepted: number; pending: number; held: number; rejected: number };
  };
  packing: { runs: number; bagsFilled: number; lossFlagged: number; avgLossPct: number };
  hampers: { submitted: number; approved: number; rejected: number; qcPassRate: number | null };
  dispatch: { count: number };
  rto: RtoSummary;
}

export async function getAnalytics(from: string, to: string): Promise<AnalyticsSummary> {
  const sql = getDb();
  const toTs = `${to}T23:59:59.999`;

  const [registeredRows, decidedRows, packingRows, hamperRows, qcRows, dispatchRows, rto] = await Promise.all([
    sql`
      select (count(*) filter (where status <> 'rejected'))::int as n,
             coalesce(sum(quantity_kg) filter (where uom = 'kg' and status <> 'rejected'), 0)::float8 as kg,
             coalesce(sum(quantity_kg) filter (where uom = 'pcs' and status <> 'rejected'), 0)::float8 as pcs,
             (count(*) filter (where status = 'accepted'))::int as s_accepted,
             (count(*) filter (where status = 'pending'))::int as s_pending,
             (count(*) filter (where status = 'held'))::int as s_held,
             (count(*) filter (where status = 'rejected'))::int as s_rejected
      from batches
      where created_at >= ${from}::timestamptz and created_at <= ${toTs}::timestamptz and not is_test
    `,
    sql`
      select status, count(*)::int as n
      from batches
      where decided_at >= ${from}::timestamptz and decided_at <= ${toTs}::timestamptz and not is_test
      group by status
    `,
    sql`
      select count(*)::int as runs, coalesce(sum(bags_filled), 0)::int as bags,
             coalesce(sum(case when loss_flagged then 1 else 0 end), 0)::int as flagged,
             coalesce(avg(loss_pct), 0)::float8 as avg_loss
      from packing_runs
      where status = 'completed' and returned_at >= ${from}::timestamptz and returned_at <= ${toTs}::timestamptz and not is_test
    `,
    sql`
      select count(*)::int as n
      from hampers
      where created_at >= ${from}::timestamptz and created_at <= ${toTs}::timestamptz and not is_test
    `,
    sql`
      select decision, count(*)::int as n
      from qc_reviews
      where created_at >= ${from}::timestamptz and created_at <= ${toTs}::timestamptz
        and hamper_code not in (select hamper_code from hampers where is_test)
      group by decision
    `,
    sql`
      select count(*)::int as n
      from dispatches
      where created_at >= ${from}::timestamptz and created_at <= ${toTs}::timestamptz and not is_test
    `,
    getRtoSummary(from, to),
  ]) as [
    { n: number; kg: number; pcs: number; s_accepted: number; s_pending: number; s_held: number; s_rejected: number }[],
    { status: string; n: number }[],
    { runs: number; bags: number; flagged: number; avg_loss: number }[],
    { n: number }[],
    { decision: string; n: number }[],
    { n: number }[],
    RtoSummary,
  ];

  const decided = Object.fromEntries(decidedRows.map((r) => [r.status, r.n]));
  const qc = Object.fromEntries(qcRows.map((r) => [r.decision, r.n]));
  const approved = qc.approved ?? 0;
  const rejected = qc.rejected ?? 0;

  return {
    inward: {
      registered: registeredRows[0]?.n ?? 0,
      kgReceived: registeredRows[0]?.kg ?? 0,
      pcsReceived: registeredRows[0]?.pcs ?? 0,
      accepted: decided.accepted ?? 0,
      held: decided.held ?? 0,
      rejected: decided.rejected ?? 0,
      lots: {
        accepted: registeredRows[0]?.s_accepted ?? 0,
        pending: registeredRows[0]?.s_pending ?? 0,
        held: registeredRows[0]?.s_held ?? 0,
        rejected: registeredRows[0]?.s_rejected ?? 0,
      },
    },
    packing: {
      runs: packingRows[0]?.runs ?? 0,
      bagsFilled: packingRows[0]?.bags ?? 0,
      lossFlagged: packingRows[0]?.flagged ?? 0,
      avgLossPct: packingRows[0]?.avg_loss ?? 0,
    },
    hampers: {
      submitted: hamperRows[0]?.n ?? 0,
      approved,
      rejected,
      qcPassRate: approved + rejected > 0 ? (approved / (approved + rejected)) * 100 : null,
    },
    dispatch: { count: dispatchRows[0]?.n ?? 0 },
    rto,
  };
}

// ── 3b2. Daily inward series ────────────────────────────────────────────────
// Powers the Overview trend chart: kg received per day across the selected
// range, so the dashboard shows the shape of the flow, not just its total.

export interface DailySeriesPoint {
  day: string;
  kgReceived: number;
  bagsFilled: number;
}

export async function getDailySeries(from: string, to: string): Promise<DailySeriesPoint[]> {
  const sql = getDb();
  const toTs = `${to}T23:59:59.999`;

  const [inward, packing] = await Promise.all([
    sql`
      select to_char(created_at::date, 'YYYY-MM-DD') as day,
             coalesce(sum(quantity_kg) filter (where uom = 'kg' and status <> 'rejected'), 0)::float8 as kg
      from batches
      where created_at >= ${from}::timestamptz and created_at <= ${toTs}::timestamptz and not is_test
      group by day
    `,
    sql`
      select to_char(returned_at::date, 'YYYY-MM-DD') as day,
             coalesce(sum(bags_filled), 0)::int as bags
      from packing_runs
      where status = 'completed' and returned_at >= ${from}::timestamptz and returned_at <= ${toTs}::timestamptz and not is_test
      group by day
    `,
  ]) as [{ day: string; kg: number }[], { day: string; bags: number }[]];

  const kgMap = new Map(inward.map((r) => [r.day, r.kg]));
  const bagsMap = new Map(packing.map((r) => [r.day, r.bags]));

  const days: string[] = [];
  const start = new Date(`${from}T00:00:00`);
  const end = new Date(`${to}T00:00:00`);
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    days.push(d.toISOString().slice(0, 10));
  }
  // A huge custom range still renders a legible chart — keep only the tail.
  const trimmed = days.length > 60 ? days.slice(days.length - 60) : days;

  return trimmed.map((day) => ({
    day,
    kgReceived: kgMap.get(day) ?? 0,
    bagsFilled: bagsMap.get(day) ?? 0,
  }));
}

// ── 3c. Analytics by item / by vendor ───────────────────────────────────────
// The admin home's main view: the same date range, broken down instead of
// summed — which flavours and which vendors made up the totals.

export interface ItemBreakdownRow {
  flavourCode: string;
  productName: string;
  lotsRegistered: number;
  kgReceived: number;
  pcsReceived: number;
  lotsAccepted: number;
  lotsRejected: number;
  packingRuns: number;
  bagsFilled: number;
}

export interface VendorBreakdownRow {
  vendorCode: string;
  vendorName: string | null;
  lotsRegistered: number;
  kgReceived: number;
  pcsReceived: number;
  lotsAccepted: number;
  lotsHeld: number;
  lotsRejected: number;
}

export async function getAnalyticsByItem(from: string, to: string): Promise<ItemBreakdownRow[]> {
  const sql = getDb();
  const toTs = `${to}T23:59:59.999`;

  const [inward, packing] = await Promise.all([
    sql`
      select flavour_code, max(product_name) as product_name,
             (count(*) filter (where status <> 'rejected'))::int as lots,
             coalesce(sum(quantity_kg) filter (where uom = 'kg' and status <> 'rejected'), 0)::float8 as kg,
             coalesce(sum(quantity_kg) filter (where uom = 'pcs' and status <> 'rejected'), 0)::float8 as pcs,
             coalesce(sum(case when status = 'accepted' then 1 else 0 end), 0)::int as accepted,
             coalesce(sum(case when status = 'rejected' then 1 else 0 end), 0)::int as rejected
      from batches
      where created_at >= ${from}::timestamptz and created_at <= ${toTs}::timestamptz and not is_test
      group by flavour_code
      having count(*) filter (where status <> 'rejected') > 0
    `,
    sql`
      select flavour_code, count(*)::int as runs, coalesce(sum(bags_filled), 0)::int as bags
      from packing_runs
      where status = 'completed'
        and returned_at >= ${from}::timestamptz and returned_at <= ${toTs}::timestamptz and not is_test
      group by flavour_code
    `,
  ]) as [
    { flavour_code: string; product_name: string; lots: number; kg: number; pcs: number; accepted: number; rejected: number }[],
    { flavour_code: string; runs: number; bags: number }[],
  ];

  const packingMap = new Map(packing.map((p) => [p.flavour_code, p]));
  return inward
    .map((r) => ({
      flavourCode: r.flavour_code,
      productName: r.product_name,
      lotsRegistered: r.lots,
      kgReceived: r.kg,
      pcsReceived: r.pcs,
      lotsAccepted: r.accepted,
      lotsRejected: r.rejected,
      packingRuns: packingMap.get(r.flavour_code)?.runs ?? 0,
      bagsFilled: packingMap.get(r.flavour_code)?.bags ?? 0,
    }))
    .sort((a, b) => b.kgReceived + b.pcsReceived - (a.kgReceived + a.pcsReceived));
}

export async function getAnalyticsByVendor(from: string, to: string): Promise<VendorBreakdownRow[]> {
  const sql = getDb();
  const toTs = `${to}T23:59:59.999`;
  const rows = (await sql`
    select b.vendor_code, max(v.name) as vendor_name,
           (count(*) filter (where b.status <> 'rejected'))::int as lots,
           coalesce(sum(b.quantity_kg) filter (where b.uom = 'kg' and b.status <> 'rejected'), 0)::float8 as kg,
           coalesce(sum(b.quantity_kg) filter (where b.uom = 'pcs' and b.status <> 'rejected'), 0)::float8 as pcs,
           coalesce(sum(case when b.status = 'accepted' then 1 else 0 end), 0)::int as accepted,
           coalesce(sum(case when b.status = 'held' then 1 else 0 end), 0)::int as held,
           coalesce(sum(case when b.status = 'rejected' then 1 else 0 end), 0)::int as rejected
    from batches b
    left join vendors v on v.code = b.vendor_code
    where b.created_at >= ${from}::timestamptz and b.created_at <= ${toTs}::timestamptz and not b.is_test
    group by b.vendor_code
    having count(*) filter (where b.status <> 'rejected') > 0
    order by kg desc, pcs desc
  `) as { vendor_code: string; vendor_name: string | null; lots: number; kg: number; pcs: number; accepted: number; held: number; rejected: number }[];
  return rows.map((r) => ({
    vendorCode: r.vendor_code,
    vendorName: r.vendor_name,
    lotsRegistered: r.lots,
    kgReceived: r.kg,
    pcsReceived: r.pcs,
    lotsAccepted: r.accepted,
    lotsHeld: r.held,
    lotsRejected: r.rejected,
  }));
}

// ── 3d. Wastage analysis ─────────────────────────────────────────────────────
// Packing loss is the money that goes out with the bin. Each completed run records
// loss_kg and loss_pct (weight in minus weight packed + leftover); runs over the 1%
// threshold are flagged. This rolls that up for the range and breaks it down by
// item so the worst offenders are obvious.

export interface WastageItemRow {
  flavourCode: string;
  productName: string;
  runs: number;
  consumedKg: number;
  lossKg: number;
  lossPct: number;
  flagged: number;
}

export interface WastageSummary {
  runs: number;
  totalConsumedKg: number;
  totalLossKg: number;
  avgLossPct: number; // weight-weighted, not a mean of percentages
  flaggedRuns: number;
  byItem: WastageItemRow[];
  // Packaging scrapped while handling RTO cases (count, not kg — a different
  // kind of waste than packing loss, so it's kept as its own number rather
  // than folded into totalLossKg).
  rtoPackagingScrapped: number;
}

export async function getWastageAnalysis(from: string, to: string): Promise<WastageSummary> {
  const sql = getDb();
  const toTs = `${to}T23:59:59.999`;

  const [rows, names, rtoScrapped] = await Promise.all([
    sql`
      select flavour_code,
             count(*)::int as runs,
             coalesce(sum(consumed_kg), 0)::float8 as consumed_kg,
             coalesce(sum(loss_kg), 0)::float8 as loss_kg,
             coalesce(sum(case when loss_flagged then 1 else 0 end), 0)::int as flagged
      from packing_runs
      where status = 'completed'
        and returned_at >= ${from}::timestamptz and returned_at <= ${toTs}::timestamptz and not is_test
      group by flavour_code
    `,
    sql`select distinct flavour_code, product_name from batches`,
    sql`
      select coalesce(sum(qty_scrapped), 0)::int as scrapped
      from rto_packaging_log
      where created_at >= ${from}::timestamptz and created_at <= ${toTs}::timestamptz
        and case_code not in (select case_code from rto_cases where is_test)
    `,
  ]) as [
    { flavour_code: string; runs: number; consumed_kg: number; loss_kg: number; flagged: number }[],
    { flavour_code: string; product_name: string }[],
    { scrapped: number }[],
  ];

  const nameMap = new Map(names.map((n) => [n.flavour_code, n.product_name]));
  const byItem = rows
    .map((r) => ({
      flavourCode: r.flavour_code,
      productName: nameMap.get(r.flavour_code) ?? r.flavour_code,
      runs: r.runs,
      consumedKg: r.consumed_kg,
      lossKg: r.loss_kg,
      lossPct: r.consumed_kg > 0 ? (r.loss_kg / r.consumed_kg) * 100 : 0,
      flagged: r.flagged,
    }))
    .sort((a, b) => b.lossKg - a.lossKg);

  const runs = byItem.reduce((s, r) => s + r.runs, 0);
  const totalConsumedKg = byItem.reduce((s, r) => s + r.consumedKg, 0);
  const totalLossKg = byItem.reduce((s, r) => s + r.lossKg, 0);
  const flaggedRuns = byItem.reduce((s, r) => s + r.flagged, 0);

  return {
    runs,
    totalConsumedKg,
    totalLossKg,
    avgLossPct: totalConsumedKg > 0 ? (totalLossKg / totalConsumedKg) * 100 : 0,
    flaggedRuns,
    byItem,
    rtoPackagingScrapped: rtoScrapped[0]?.scrapped ?? 0,
  };
}

// ── 3e. Needs attention ─────────────────────────────────────────────────────
// Things that are waiting on a person right now, regardless of the date range:
// lots nobody has checked yet, bulk that left the store and never came back,
// stock close to (or past) its best-before date.

export interface ExpiringLot {
  batchCode: string;
  productName: string;
  vendorCode: string;
  remainingKg: number;
  bestBefore: string; // YYYY-MM-DD
  daysLeft: number; // negative = already past
}

export interface AttentionSummary {
  pending: { count: number; oldestHours: number | null };
  held: number;
  openRuns: { count: number; oldestHours: number | null; oldestRun: string | null };
  expiring: ExpiringLot[]; // past best-before or within 30 days, with stock left
  rtoOpen: number;
}

export async function getAttention(): Promise<AttentionSummary> {
  const sql = getDb();
  const [pending, held, runs, expiring, rto] = (await Promise.all([
    sql`
      select count(*)::int as n,
             extract(epoch from (now() - min(created_at))) / 3600 as oldest_h
      from batches where status = 'pending' and not is_test
    `,
    sql`select count(*)::int as n from batches where status = 'held' and not is_test`,
    sql`
      select count(*)::int as n,
             extract(epoch from (now() - min(created_at))) / 3600 as oldest_h,
             (array_agg(run_code order by created_at))[1] as oldest_run
      from packing_runs where status = 'checked_out' and not is_test
    `,
    sql`
      select b.batch_code, b.product_name, b.vendor_code,
             coalesce(sum(s.qty_kg), 0)::float8 as remaining_kg,
             b.best_before::text as best_before,
             (b.best_before - current_date)::int as days_left
      from batches b
      join batch_stock s on s.batch_code = b.batch_code
      where b.status = 'accepted' and not b.is_test and b.best_before is not null
        and b.best_before <= current_date + 30
      group by b.batch_code, b.product_name, b.vendor_code, b.best_before
      having coalesce(sum(s.qty_kg), 0) > 0
      order by b.best_before
    `,
    sql`select count(*)::int as n from rto_cases where status <> 'closed' and not is_test`,
  ])) as [
    { n: number; oldest_h: number | null }[],
    { n: number }[],
    { n: number; oldest_h: number | null; oldest_run: string | null }[],
    { batch_code: string; product_name: string; vendor_code: string; remaining_kg: number; best_before: string; days_left: number }[],
    { n: number }[],
  ];
  return {
    pending: { count: pending[0]?.n ?? 0, oldestHours: pending[0]?.oldest_h != null ? Number(pending[0].oldest_h) : null },
    held: held[0]?.n ?? 0,
    openRuns: {
      count: runs[0]?.n ?? 0,
      oldestHours: runs[0]?.oldest_h != null ? Number(runs[0].oldest_h) : null,
      oldestRun: runs[0]?.oldest_run ?? null,
    },
    expiring: expiring.map((r) => ({
      batchCode: r.batch_code,
      productName: r.product_name,
      vendorCode: r.vendor_code,
      remainingKg: r.remaining_kg,
      bestBefore: r.best_before,
      daysLeft: r.days_left,
    })),
    rtoOpen: rto[0]?.n ?? 0,
  };
}

// ── 3f. Stock health ────────────────────────────────────────────────────────
// Per item: what is in the store, what is out on the floor, how old the oldest
// lot is and when the earliest best-before lands. Pieces-counted lots (pcs) have
// no weight ledger, so they are listed as received-and-accepted, not "on hand".

export interface StockHealthRow {
  flavourCode: string;
  productName: string;
  rawKg: number;
  wipKg: number;
  lots: number;
  oldestDays: number;
  nextBestBefore: string | null;
  daysToBestBefore: number | null;
}

export interface PcsLotRow {
  batchCode: string;
  productName: string;
  vendorCode: string;
  pcs: number;
  arrivalDate: string;
}

export async function getStockHealth(): Promise<{
  items: StockHealthRow[];
  totalRawKg: number;
  totalWipKg: number;
  packedUnits: number;
  pcsLots: PcsLotRow[];
}> {
  const sql = getDb();
  const [raw, wip, packed, pcs] = (await Promise.all([
    sql`
      select b.flavour_code, max(b.product_name) as product_name,
             sum(st.qty_kg)::float8 as raw_kg, count(*)::int as lots,
             max(current_date - b.arrival_date)::int as oldest_days,
             min(b.best_before)::text as next_bb,
             (min(b.best_before) - current_date)::int as days_to_bb
      from batches b
      join (
        select batch_code, sum(qty_kg) as qty_kg from batch_stock group by batch_code having sum(qty_kg) > 0
      ) st on st.batch_code = b.batch_code
      where b.status = 'accepted' and not b.is_test
      group by b.flavour_code
    `,
    sql`
      select b.flavour_code, max(b.product_name) as product_name,
             coalesce(sum(prs.input_kg), 0)::float8 as wip_kg
      from packing_run_sources prs
      join packing_runs pr on pr.run_code = prs.run_code
      join batches b on b.batch_code = prs.batch_code
      where pr.status = 'checked_out' and not pr.is_test and not b.is_test
      group by b.flavour_code
    `,
    sql`
      select coalesce(sum(qty), 0)::int as n from packed_stock
      where run_code is null or run_code not in (select run_code from packing_runs where is_test)
    `,
    sql`
      select batch_code, product_name, vendor_code, quantity_kg::float8 as pcs, arrival_date::text as arrival_date
      from batches where uom = 'pcs' and status = 'accepted' and not is_test
      order by arrival_date desc, batch_code
    `,
  ])) as [
    { flavour_code: string; product_name: string; raw_kg: number; lots: number; oldest_days: number; next_bb: string | null; days_to_bb: number | null }[],
    { flavour_code: string; product_name: string; wip_kg: number }[],
    { n: number }[],
    { batch_code: string; product_name: string; vendor_code: string; pcs: number; arrival_date: string }[],
  ];

  const map = new Map<string, StockHealthRow>();
  for (const r of raw) {
    map.set(r.flavour_code, {
      flavourCode: r.flavour_code,
      productName: r.product_name,
      rawKg: r.raw_kg,
      wipKg: 0,
      lots: r.lots,
      oldestDays: r.oldest_days,
      nextBestBefore: r.next_bb,
      daysToBestBefore: r.days_to_bb,
    });
  }
  for (const w of wip) {
    const row = map.get(w.flavour_code);
    if (row) row.wipKg = w.wip_kg;
    else
      map.set(w.flavour_code, {
        flavourCode: w.flavour_code,
        productName: w.product_name,
        rawKg: 0,
        wipKg: w.wip_kg,
        lots: 0,
        oldestDays: 0,
        nextBestBefore: null,
        daysToBestBefore: null,
      });
  }
  const items = [...map.values()].sort((a, b) => b.rawKg + b.wipKg - (a.rawKg + a.wipKg));
  return {
    items,
    totalRawKg: items.reduce((s, r) => s + r.rawKg, 0),
    totalWipKg: items.reduce((s, r) => s + r.wipKg, 0),
    packedUnits: packed[0]?.n ?? 0,
    pcsLots: pcs.map((r) => ({
      batchCode: r.batch_code,
      productName: r.product_name,
      vendorCode: r.vendor_code,
      pcs: r.pcs,
      arrivalDate: r.arrival_date,
    })),
  };
}

// ── 4. Trace search ─────────────────────────────────────────────────────────
// Complaint -> packed SKU / run / batch -> vendor -> who packed. The hamper, QC
// and dispatch legs arrive with M5/M6; until then this traces the stock-flow legs
// that exist. Accepts a run code, a batch code, or a SKU.

export interface TraceResult {
  query: string;
  found: boolean;
  kind: "run" | "batch" | "sku" | null;
  batches: {
    batch_code: string;
    flavour_code: string;
    product_name: string;
    vendor_code: string;
    arrival_date: string;
    best_before: string | null;
    mfg_date: string | null;
    status: string;
    registered_by: string | null;
  }[];
  runs: {
    run_code: string;
    sku: string;
    bags_filled: number;
    loss_pct: string;
    packed_by: string | null;
    created_at: string;
  }[];
  note: string;
}

const PENDING_LEGS =
  "Hamper, QC and dispatch legs will appear here once M5 (Hampers & QC) and M6 (Dispatch) are built.";

export async function traceSearch(query: string): Promise<TraceResult> {
  const q = query.trim();
  const empty: TraceResult = { query: q, found: false, kind: null, batches: [], runs: [], note: PENDING_LEGS };
  if (!q) return empty;
  const sql = getDb();

  // Collect batch codes relevant to the query, then fetch batches + runs for them.
  let batchCodes: string[] = [];
  let kind: TraceResult["kind"] = null;

  const asRun = (await sql`
    select primary_batch_code from packing_runs where run_code = ${q}
  `) as { primary_batch_code: string }[];
  if (asRun.length > 0) {
    kind = "run";
    const srcs = (await sql`
      select distinct batch_code from packing_run_sources where run_code = ${q}
    `) as { batch_code: string }[];
    batchCodes = srcs.map((r) => r.batch_code);
    if (batchCodes.length === 0) batchCodes = [asRun[0].primary_batch_code];
  } else {
    const asBatch = (await sql`select batch_code from batches where batch_code = ${q}`) as {
      batch_code: string;
    }[];
    if (asBatch.length > 0) {
      kind = "batch";
      batchCodes = [q];
    } else {
      const asSku = (await sql`
        select distinct pr.primary_batch_code as bc
        from packing_runs pr where pr.sku = ${q}
      `) as { bc: string }[];
      if (asSku.length > 0) {
        kind = "sku";
        batchCodes = asSku.map((r) => r.bc);
      }
    }
  }

  if (batchCodes.length === 0) return empty;

  const batches = (await sql`
    select batch_code, flavour_code, product_name, vendor_code,
           arrival_date::text as arrival_date, best_before::text as best_before,
           mfg_date::text as mfg_date, status, registered_by
    from batches where batch_code = any(${batchCodes})
    order by batch_code
  `) as TraceResult["batches"];

  const runs = (await sql`
    select distinct pr.run_code, pr.sku, pr.bags_filled, pr.loss_pct, pr.packed_by, pr.created_at
    from packing_runs pr
    left join packing_run_sources prs on prs.run_code = pr.run_code
    where pr.status = 'completed'
      and (pr.primary_batch_code = any(${batchCodes}) or prs.batch_code = any(${batchCodes}))
    order by pr.created_at desc
  `) as TraceResult["runs"];

  return { query: q, found: true, kind, batches, runs, note: PENDING_LEGS };
}
