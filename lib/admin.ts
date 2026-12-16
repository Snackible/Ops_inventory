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
    where b.status = 'accepted'
    group by b.batch_code, b.flavour_code, b.product_name, b.vendor_code,
             b.arrival_date, b.best_before
    having coalesce(sum(s.qty_kg), 0) > 0
    order by age_days desc, b.batch_code
  `) as RawStockRow[];

  const packed = (await sql`
    select sku, sum(qty)::int as remaining
    from packed_stock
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
      where b.status = 'accepted'
      group by b.flavour_code
    `,
    sql`
      select b.flavour_code, coalesce(sum(prs.input_kg), 0)::float8 as wip_kg
      from packing_run_sources prs
      join packing_runs pr on pr.run_code = prs.run_code
      join batches b on b.batch_code = prs.batch_code
      where pr.status = 'checked_out'
      group by b.flavour_code
    `,
    sql`select distinct flavour_code, product_name from batches`,
    sql`
      select sku, sum(qty)::int as remaining
      from packed_stock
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
    order by id desc
    limit ${lim}
  `) as AlertRow[];
  const pending = (await sql`
    select count(*)::int as n from batches where status = 'pending'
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
    from batches where created_at >= current_date - ${since}::interval
    group by day
  `) as { day: string; n: number }[];
  const accepted = (await sql`
    select to_char(decided_at::date, 'YYYY-MM-DD') as day, count(*)::int as n
    from batches where status = 'accepted' and decided_at >= current_date - ${since}::interval
    group by day
  `) as { day: string; n: number }[];
  const packing = (await sql`
    select to_char(returned_at::date, 'YYYY-MM-DD') as day,
           count(*)::int as runs, coalesce(sum(bags_filled), 0)::int as bags
    from packing_runs
    where status = 'completed' and returned_at >= current_date - ${since}::interval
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
  inward: { registered: number; kgReceived: number; accepted: number; held: number; rejected: number };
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
      select count(*)::int as n, coalesce(sum(quantity_kg) filter (where uom = 'kg'), 0)::float8 as kg
      from batches
      where created_at >= ${from}::timestamptz and created_at <= ${toTs}::timestamptz
    `,
    sql`
      select status, count(*)::int as n
      from batches
      where decided_at >= ${from}::timestamptz and decided_at <= ${toTs}::timestamptz
      group by status
    `,
    sql`
      select count(*)::int as runs, coalesce(sum(bags_filled), 0)::int as bags,
             coalesce(sum(case when loss_flagged then 1 else 0 end), 0)::int as flagged,
             coalesce(avg(loss_pct), 0)::float8 as avg_loss
      from packing_runs
      where status = 'completed' and returned_at >= ${from}::timestamptz and returned_at <= ${toTs}::timestamptz
    `,
    sql`
      select count(*)::int as n
      from hampers
      where created_at >= ${from}::timestamptz and created_at <= ${toTs}::timestamptz
    `,
    sql`
      select decision, count(*)::int as n
      from qc_reviews
      where created_at >= ${from}::timestamptz and created_at <= ${toTs}::timestamptz
      group by decision
    `,
    sql`
      select count(*)::int as n
      from dispatches
      where created_at >= ${from}::timestamptz and created_at <= ${toTs}::timestamptz
    `,
    getRtoSummary(from, to),
  ]) as [
    { n: number; kg: number }[],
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
      accepted: decided.accepted ?? 0,
      held: decided.held ?? 0,
      rejected: decided.rejected ?? 0,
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
             coalesce(sum(quantity_kg) filter (where uom = 'kg'), 0)::float8 as kg
      from batches
      where created_at >= ${from}::timestamptz and created_at <= ${toTs}::timestamptz
      group by day
    `,
    sql`
      select to_char(returned_at::date, 'YYYY-MM-DD') as day,
             coalesce(sum(bags_filled), 0)::int as bags
      from packing_runs
      where status = 'completed' and returned_at >= ${from}::timestamptz and returned_at <= ${toTs}::timestamptz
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
  lotsAccepted: number;
  packingRuns: number;
  bagsFilled: number;
}

export interface VendorBreakdownRow {
  vendorCode: string;
  lotsRegistered: number;
  kgReceived: number;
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
             count(*)::int as lots, coalesce(sum(quantity_kg) filter (where uom = 'kg'), 0)::float8 as kg,
             coalesce(sum(case when status = 'accepted' then 1 else 0 end), 0)::int as accepted
      from batches
      where created_at >= ${from}::timestamptz and created_at <= ${toTs}::timestamptz
      group by flavour_code
    `,
    sql`
      select flavour_code, count(*)::int as runs, coalesce(sum(bags_filled), 0)::int as bags
      from packing_runs
      where status = 'completed'
        and returned_at >= ${from}::timestamptz and returned_at <= ${toTs}::timestamptz
      group by flavour_code
    `,
  ]) as [
    { flavour_code: string; product_name: string; lots: number; kg: number; accepted: number }[],
    { flavour_code: string; runs: number; bags: number }[],
  ];

  const packingMap = new Map(packing.map((p) => [p.flavour_code, p]));
  return inward
    .map((r) => ({
      flavourCode: r.flavour_code,
      productName: r.product_name,
      lotsRegistered: r.lots,
      kgReceived: r.kg,
      lotsAccepted: r.accepted,
      packingRuns: packingMap.get(r.flavour_code)?.runs ?? 0,
      bagsFilled: packingMap.get(r.flavour_code)?.bags ?? 0,
    }))
    .sort((a, b) => b.kgReceived - a.kgReceived);
}

export async function getAnalyticsByVendor(from: string, to: string): Promise<VendorBreakdownRow[]> {
  const sql = getDb();
  const toTs = `${to}T23:59:59.999`;
  const rows = (await sql`
    select vendor_code,
           count(*)::int as lots, coalesce(sum(quantity_kg) filter (where uom = 'kg'), 0)::float8 as kg,
           coalesce(sum(case when status = 'accepted' then 1 else 0 end), 0)::int as accepted,
           coalesce(sum(case when status = 'held' then 1 else 0 end), 0)::int as held,
           coalesce(sum(case when status = 'rejected' then 1 else 0 end), 0)::int as rejected
    from batches
    where created_at >= ${from}::timestamptz and created_at <= ${toTs}::timestamptz
    group by vendor_code
    order by kg desc
  `) as { vendor_code: string; lots: number; kg: number; accepted: number; held: number; rejected: number }[];
  return rows.map((r) => ({
    vendorCode: r.vendor_code,
    lotsRegistered: r.lots,
    kgReceived: r.kg,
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
        and returned_at >= ${from}::timestamptz and returned_at <= ${toTs}::timestamptz
      group by flavour_code
    `,
    sql`select distinct flavour_code, product_name from batches`,
    sql`
      select coalesce(sum(qty_scrapped), 0)::int as scrapped
      from rto_packaging_log
      where created_at >= ${from}::timestamptz and created_at <= ${toTs}::timestamptz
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
