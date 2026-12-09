import { getDb } from "./db";
import { logEvent, EVENT_TYPES } from "./events";
import { audit } from "./audit";
import { addPackedStock } from "./packedStock";

// M9 RTO (Return to Origin): a shipment comes back — a vendor/distributor truck
// return, or a dispatched order bouncing back — and the operator accepts it as
// a case. QC then records what happened to each batch (resold, repacked,
// cleared, disposed…) in the disposition log. Admin reads the case P&L and the
// range summary. Ported from the standalone "ops-reject-returns-tracker"
// spreadsheet (Return_Cases / Batch_Lines / Disposition_Log / Packaging_Log /
// Case_PnL), with the P&L computed here instead of spreadsheet formulas.
//
// Left out of that port: the spreadsheet's "suggested action" auto-scoring and
// its per-channel handling-cost defaults. Both need a priced product master
// (selling price, shelf life %, per-channel handling rate) this app doesn't
// mirror — inventing those numbers would make the P&L look precise while being
// fiction. QC picks the channel/decision directly instead.

export type RtoStatus = "open" | "in_progress" | "closed";
export type RtoCondition = "intact" | "outer_damaged" | "primary_damaged";
export type RtoAction =
  | "resold"
  | "repacked_sold"
  | "clearance"
  | "staff_sale"
  | "donated"
  | "sampled"
  | "disposed";

export const RTO_CONDITIONS: { value: RtoCondition; label: string }[] = [
  { value: "intact", label: "Intact" },
  { value: "outer_damaged", label: "Outer damaged" },
  { value: "primary_damaged", label: "Primary damaged" },
];

export const RTO_ACTIONS: { value: RtoAction; label: string }[] = [
  { value: "resold", label: "Resold" },
  { value: "repacked_sold", label: "Repacked-sold" },
  { value: "clearance", label: "Clearance" },
  { value: "staff_sale", label: "Staff sale" },
  { value: "donated", label: "Donated" },
  { value: "sampled", label: "Sampled" },
  { value: "disposed", label: "Disposed" },
];

export const RTO_CHANNELS: { value: string; label: string }[] = [
  { value: "resale", label: "Resale (distributor)" },
  { value: "repack", label: "Repack and sell" },
  { value: "clearance", label: "Clearance" },
  { value: "staff_sale", label: "Staff sale" },
  { value: "donation", label: "Donation" },
  { value: "sampling", label: "Sampling" },
];

export interface RtoCase {
  id: number;
  case_code: string;
  seq: number;
  invoice_no: string | null;
  vendor: string | null;
  dispatch_date: string | null;
  cancel_date: string | null;
  arrival_date: string;
  reason: string | null;
  forward_freight: number;
  return_freight: number;
  vendor_recovery: number;
  owner: string | null;
  status: RtoStatus;
  close_date: string | null;
  accepted_by: string | null;
  created_at: string;
}

export interface RtoBatchLine {
  id: number;
  case_code: string;
  sku: string;
  batch_no: string;
  mfg_date: string | null;
  expiry_date: string | null;
  qty_shipped: number | null;
  qty_returned: number;
  qty_damaged: number;
  unit_cost: number;
  condition: RtoCondition;
  qc_decision: string | null;
  qc_approver: string | null;
  created_at: string;
}

export interface RtoDispositionEntry {
  id: number;
  case_code: string;
  batch_no: string;
  log_date: string;
  action: RtoAction;
  channel: string | null;
  qty: number;
  cash_received: number;
  repacking_labour: number;
  new_material: number;
  other_cost: number;
  disposal_cost: number;
  logged_by: string | null;
  added_to_stock: boolean;
  created_at: string;
}

export interface RtoPackagingEntry {
  id: number;
  case_code: string;
  item: string;
  sku: string | null;
  batch_no: string | null;
  qty_returned: number;
  qty_reused: number;
  qty_scrapped: number;
  unit_cost: number;
  part_of_resold_goods: boolean;
  created_at: string;
}

export interface RtoCasePnl {
  unitsReturned: number;
  productCostReturned: number;
  forwardFreight: number;
  returnFreight: number;
  repackingAndOtherCost: number;
  disposalCost: number;
  cashReceived: number;
  packagingReusedAtCost: number;
  vendorRecovery: number;
  netLoss: number;
  noSalvageLoss: number;
  amountSaved: number;
  recoveryPct: number | null;
  pendingUnits: number;
  pendingCost: number;
  result: "provisional" | "final";
  daysToClose: number | null;
}

export interface RtoCaseDetail {
  case: RtoCase;
  lines: RtoBatchLine[];
  log: RtoDispositionEntry[];
  packaging: RtoPackagingEntry[];
  pnl: RtoCasePnl;
}

function daysBetween(a: string, b: string): number {
  return Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86_400_000);
}

function computePnl(
  c: RtoCase,
  lines: RtoBatchLine[],
  log: RtoDispositionEntry[],
  packaging: RtoPackagingEntry[],
): RtoCasePnl {
  const unitsReturned = lines.reduce((s, l) => s + l.qty_returned, 0);
  const productCostReturned = lines.reduce((s, l) => s + l.qty_returned * l.unit_cost, 0);
  const repackingAndOtherCost = log.reduce((s, d) => s + d.repacking_labour + d.new_material + d.other_cost, 0);
  const disposalCost = log.reduce((s, d) => s + d.disposal_cost, 0);
  const cashReceived = log.reduce((s, d) => s + d.cash_received, 0);
  const packagingReusedAtCost = packaging.reduce(
    (s, p) => s + (p.part_of_resold_goods ? 0 : p.qty_reused * p.unit_cost),
    0,
  );

  const loggedByBatch = new Map<string, number>();
  for (const d of log) loggedByBatch.set(d.batch_no, (loggedByBatch.get(d.batch_no) ?? 0) + d.qty);
  const pendingUnits = lines.reduce(
    (s, l) => s + Math.max(0, l.qty_returned - (loggedByBatch.get(l.batch_no) ?? 0)),
    0,
  );
  const pendingCost = lines.reduce(
    (s, l) => s + Math.max(0, l.qty_returned - (loggedByBatch.get(l.batch_no) ?? 0)) * l.unit_cost,
    0,
  );

  const netLoss =
    productCostReturned +
    c.forward_freight +
    c.return_freight +
    repackingAndOtherCost +
    disposalCost -
    cashReceived -
    packagingReusedAtCost -
    c.vendor_recovery;
  // What this would have cost with nothing salvaged: product cost + both
  // freights, minus whatever the vendor paid back. No disposal-cost guess —
  // that would need a per-unit disposal rate this app doesn't have.
  const noSalvageLoss = productCostReturned + c.forward_freight + c.return_freight - c.vendor_recovery;

  return {
    unitsReturned,
    productCostReturned,
    forwardFreight: c.forward_freight,
    returnFreight: c.return_freight,
    repackingAndOtherCost,
    disposalCost,
    cashReceived,
    packagingReusedAtCost,
    vendorRecovery: c.vendor_recovery,
    netLoss,
    noSalvageLoss,
    amountSaved: noSalvageLoss - netLoss,
    recoveryPct: productCostReturned > 0 ? ((cashReceived + packagingReusedAtCost) / productCostReturned) * 100 : null,
    pendingUnits,
    pendingCost,
    result: pendingUnits !== 0 ? "provisional" : "final",
    daysToClose: c.status === "closed" && c.close_date ? daysBetween(c.arrival_date, c.close_date) : null,
  };
}

export async function listCases(status?: RtoStatus, limit = 50): Promise<RtoCase[]> {
  const sql = getDb();
  const lim = Math.min(Math.max(limit, 1), 500);
  return (await sql`
    select id, case_code, seq, invoice_no, vendor, dispatch_date::text as dispatch_date,
      cancel_date::text as cancel_date, arrival_date::text as arrival_date, reason,
      forward_freight::float8 as forward_freight, return_freight::float8 as return_freight,
      vendor_recovery::float8 as vendor_recovery, owner, status,
      close_date::text as close_date, accepted_by, created_at::text as created_at
    from rto_cases
    where (${status ?? null}::text is null or status = ${status ?? null})
    order by arrival_date desc, seq desc
    limit ${lim}
  `) as RtoCase[];
}

export async function createCase(input: {
  invoiceNo?: string | null;
  vendor?: string | null;
  dispatchDate?: string | null;
  cancelDate?: string | null;
  arrivalDate: string;
  reason?: string | null;
  forwardFreight?: number;
  returnFreight?: number;
  vendorRecovery?: number;
  owner?: string | null;
  acceptedBy?: string | null;
}): Promise<RtoCase> {
  if (!input.arrivalDate) throw new Error("Arrival date is required");
  const sql = getDb();
  const seqRows = (await sql`select nextval('rto_case_seq') as seq`) as { seq: string }[];
  const seq = Number(seqRows[0].seq);
  const caseCode = `RTO-${String(seq).padStart(5, "0")}`;

  const rows = (await sql`
    insert into rto_cases (case_code, seq, invoice_no, vendor, dispatch_date, cancel_date,
      arrival_date, reason, forward_freight, return_freight, vendor_recovery, owner, accepted_by)
    values (${caseCode}, ${seq}, ${input.invoiceNo ?? null}, ${input.vendor ?? null},
      ${input.dispatchDate ?? null}, ${input.cancelDate ?? null}, ${input.arrivalDate},
      ${input.reason ?? null}, ${input.forwardFreight ?? 0}, ${input.returnFreight ?? 0},
      ${input.vendorRecovery ?? 0}, ${input.owner ?? null}, ${input.acceptedBy ?? null})
    returning id, case_code, seq, invoice_no, vendor, dispatch_date::text as dispatch_date,
      cancel_date::text as cancel_date, arrival_date::text as arrival_date, reason,
      forward_freight::float8 as forward_freight, return_freight::float8 as return_freight,
      vendor_recovery::float8 as vendor_recovery, owner, status,
      close_date::text as close_date, accepted_by, created_at::text as created_at
  `) as RtoCase[];
  const created = rows[0];

  await logEvent({
    type: EVENT_TYPES.RTO_ACCEPTED,
    module: "m9",
    actor: input.acceptedBy ?? null,
    entityType: "rto_case",
    entityId: caseCode,
    payload: { vendor: input.vendor, reason: input.reason, arrivalDate: input.arrivalDate },
  });
  await audit({ actor: input.acceptedBy ?? null, action: "rto.case_accepted", entityType: "rto_case", entityId: caseCode, after: created });

  return created;
}

export async function getCase(caseCode: string): Promise<RtoCase | null> {
  const sql = getDb();
  const rows = (await sql`
    select id, case_code, seq, invoice_no, vendor, dispatch_date::text as dispatch_date,
      cancel_date::text as cancel_date, arrival_date::text as arrival_date, reason,
      forward_freight::float8 as forward_freight, return_freight::float8 as return_freight,
      vendor_recovery::float8 as vendor_recovery, owner, status,
      close_date::text as close_date, accepted_by, created_at::text as created_at
    from rto_cases where case_code = ${caseCode}
  `) as RtoCase[];
  return rows[0] ?? null;
}

export async function getCaseDetail(caseCode: string): Promise<RtoCaseDetail | null> {
  const sql = getDb();
  const c = await getCase(caseCode);
  if (!c) return null;

  const [lines, log, packaging] = (await Promise.all([
    sql`
      select id, case_code, sku, batch_no, mfg_date::text as mfg_date, expiry_date::text as expiry_date,
        qty_shipped, qty_returned, qty_damaged, unit_cost::float8 as unit_cost, condition,
        qc_decision, qc_approver, created_at::text as created_at
      from rto_batch_lines where case_code = ${caseCode} order by id
    `,
    sql`
      select id, case_code, batch_no, log_date::text as log_date, action, channel, qty,
        cash_received::float8 as cash_received, repacking_labour::float8 as repacking_labour,
        new_material::float8 as new_material, other_cost::float8 as other_cost,
        disposal_cost::float8 as disposal_cost, logged_by, added_to_stock, created_at::text as created_at
      from rto_disposition_log where case_code = ${caseCode} order by id
    `,
    sql`
      select id, case_code, item, sku, batch_no, qty_returned, qty_reused, qty_scrapped,
        unit_cost::float8 as unit_cost, part_of_resold_goods, created_at::text as created_at
      from rto_packaging_log where case_code = ${caseCode} order by id
    `,
  ])) as [RtoBatchLine[], RtoDispositionEntry[], RtoPackagingEntry[]];

  return { case: c, lines, log, packaging, pnl: computePnl(c, lines, log, packaging) };
}

export async function addBatchLine(
  caseCode: string,
  input: {
    sku: string;
    batchNo: string;
    mfgDate?: string | null;
    expiryDate?: string | null;
    qtyShipped?: number | null;
    qtyReturned: number;
    qtyDamaged?: number;
    unitCost?: number;
    condition: RtoCondition;
    qcDecision?: string | null;
    qcApprover?: string | null;
  },
): Promise<RtoBatchLine> {
  if (!input.sku || !input.batchNo) throw new Error("SKU and batch number are required");
  if (!Number.isFinite(input.qtyReturned) || input.qtyReturned < 0) throw new Error("Qty returned must be 0 or more");
  const sql = getDb();
  const rows = (await sql`
    insert into rto_batch_lines (case_code, sku, batch_no, mfg_date, expiry_date, qty_shipped,
      qty_returned, qty_damaged, unit_cost, condition, qc_decision, qc_approver)
    values (${caseCode}, ${input.sku}, ${input.batchNo}, ${input.mfgDate ?? null}, ${input.expiryDate ?? null},
      ${input.qtyShipped ?? null}, ${input.qtyReturned}, ${input.qtyDamaged ?? 0}, ${input.unitCost ?? 0},
      ${input.condition}, ${input.qcDecision ?? null}, ${input.qcApprover ?? null})
    returning id, case_code, sku, batch_no, mfg_date::text as mfg_date, expiry_date::text as expiry_date,
      qty_shipped, qty_returned, qty_damaged, unit_cost::float8 as unit_cost, condition,
      qc_decision, qc_approver, created_at::text as created_at
  `) as RtoBatchLine[];
  return rows[0];
}

export async function addDispositionEntry(
  caseCode: string,
  input: {
    batchNo: string;
    logDate?: string | null;
    action: RtoAction;
    channel?: string | null;
    qty: number;
    cashReceived?: number;
    repackingLabour?: number;
    newMaterial?: number;
    otherCost?: number;
    disposalCost?: number;
    loggedBy?: string | null;
    /** Puts `qty` back into packed_stock for the batch line's SKU — only when it's intact. */
    addToStock?: boolean;
  },
): Promise<RtoDispositionEntry> {
  if (!input.batchNo) throw new Error("Batch number is required");
  if (!Number.isFinite(input.qty) || input.qty <= 0) throw new Error("Qty must be greater than 0");
  const sql = getDb();

  let restockSku: string | null = null;
  if (input.addToStock) {
    const lineRows = (await sql`
      select sku, condition from rto_batch_lines
      where case_code = ${caseCode} and batch_no = ${input.batchNo}
      order by id desc limit 1
    `) as { sku: string; condition: RtoCondition }[];
    const line = lineRows[0];
    if (!line) throw new Error("No batch line found for that batch number");
    if (line.condition !== "intact") throw new Error("Only intact batch lines can be added back to stock");
    restockSku = line.sku;
  }

  const rows = (await sql`
    insert into rto_disposition_log (case_code, batch_no, log_date, action, channel, qty,
      cash_received, repacking_labour, new_material, other_cost, disposal_cost, logged_by, added_to_stock)
    values (${caseCode}, ${input.batchNo}, ${input.logDate ?? new Date().toISOString().slice(0, 10)},
      ${input.action}, ${input.channel ?? null}, ${input.qty}, ${input.cashReceived ?? 0},
      ${input.repackingLabour ?? 0}, ${input.newMaterial ?? 0}, ${input.otherCost ?? 0},
      ${input.disposalCost ?? 0}, ${input.loggedBy ?? null}, ${restockSku !== null})
    returning id, case_code, batch_no, log_date::text as log_date, action, channel, qty,
      cash_received::float8 as cash_received, repacking_labour::float8 as repacking_labour,
      new_material::float8 as new_material, other_cost::float8 as other_cost,
      disposal_cost::float8 as disposal_cost, logged_by, added_to_stock, created_at::text as created_at
  `) as RtoDispositionEntry[];
  const entry = rows[0];

  if (restockSku !== null) {
    await addPackedStock({
      sku: restockSku,
      runCode: `${caseCode}-${input.batchNo}`,
      qty: input.qty,
      actor: input.loggedBy ?? null,
      reason: "rto_restock",
    });
  }

  return entry;
}

export async function addPackagingEntry(
  caseCode: string,
  input: {
    item: string;
    sku?: string | null;
    batchNo?: string | null;
    qtyReturned?: number;
    qtyReused?: number;
    qtyScrapped?: number;
    unitCost?: number;
    partOfResoldGoods?: boolean;
  },
): Promise<RtoPackagingEntry> {
  if (!input.item) throw new Error("Item is required");
  const sql = getDb();
  const rows = (await sql`
    insert into rto_packaging_log (case_code, item, sku, batch_no, qty_returned, qty_reused, qty_scrapped,
      unit_cost, part_of_resold_goods)
    values (${caseCode}, ${input.item}, ${input.sku ?? null}, ${input.batchNo ?? null}, ${input.qtyReturned ?? 0},
      ${input.qtyReused ?? 0}, ${input.qtyScrapped ?? 0}, ${input.unitCost ?? 0}, ${input.partOfResoldGoods ?? false})
    returning id, case_code, item, sku, batch_no, qty_returned, qty_reused, qty_scrapped,
      unit_cost::float8 as unit_cost, part_of_resold_goods, created_at::text as created_at
  `) as RtoPackagingEntry[];
  return rows[0];
}

export async function setCaseStatus(
  caseCode: string,
  status: RtoStatus,
  opts?: { closeDate?: string | null; actor?: string | null },
): Promise<RtoCase> {
  const sql = getDb();
  const closeDate = status === "closed" ? opts?.closeDate ?? new Date().toISOString().slice(0, 10) : null;
  const rows = (await sql`
    update rto_cases set status = ${status}, close_date = ${closeDate}
    where case_code = ${caseCode}
    returning id, case_code, seq, invoice_no, vendor, dispatch_date::text as dispatch_date,
      cancel_date::text as cancel_date, arrival_date::text as arrival_date, reason,
      forward_freight::float8 as forward_freight, return_freight::float8 as return_freight,
      vendor_recovery::float8 as vendor_recovery, owner, status,
      close_date::text as close_date, accepted_by, created_at::text as created_at
  `) as RtoCase[];
  if (rows.length === 0) throw new Error("RTO case not found");
  if (status === "closed") {
    await logEvent({
      type: EVENT_TYPES.RTO_CLOSED,
      module: "m9",
      actor: opts?.actor ?? null,
      entityType: "rto_case",
      entityId: caseCode,
    });
  }
  await audit({ actor: opts?.actor ?? null, action: "rto.status_changed", entityType: "rto_case", entityId: caseCode, after: { status, closeDate } });
  return rows[0];
}

export interface RtoSummary {
  cases: number;
  unitsReturned: number;
  valueReturned: number;
  cashRecovered: number;
  netLoss: number;
  amountSaved: number;
  pendingUnits: number;
  pendingCost: number;
}

/** Range summary for the admin dashboard — cases whose truck arrived in [from, to]. */
export async function getRtoSummary(from: string, to: string): Promise<RtoSummary> {
  const sql = getDb();
  const rows = (await sql`
    with cases as (
      select case_code, forward_freight, return_freight, vendor_recovery
      from rto_cases
      where arrival_date >= ${from}::date and arrival_date <= ${to}::date
    ),
    lines as (
      select case_code,
        coalesce(sum(qty_returned), 0)::float8 as qty_returned,
        coalesce(sum(qty_returned * unit_cost), 0)::float8 as cost_returned
      from rto_batch_lines
      where case_code in (select case_code from cases)
      group by case_code
    ),
    logged as (
      select case_code,
        coalesce(sum(cash_received), 0)::float8 as cash_received,
        coalesce(sum(repacking_labour + new_material + other_cost + disposal_cost), 0)::float8 as other_costs,
        coalesce(sum(qty), 0)::float8 as qty_logged
      from rto_disposition_log
      where case_code in (select case_code from cases)
      group by case_code
    ),
    packed as (
      select case_code,
        coalesce(sum(case when not part_of_resold_goods then qty_reused * unit_cost else 0 end), 0)::float8 as packaging_reused
      from rto_packaging_log
      where case_code in (select case_code from cases)
      group by case_code
    )
    select
      count(*)::int as cases,
      coalesce(sum(l.qty_returned), 0)::float8 as units_returned,
      coalesce(sum(l.cost_returned), 0)::float8 as value_returned,
      coalesce(sum(lg.cash_received), 0)::float8 as cash_recovered,
      coalesce(sum(p.packaging_reused), 0)::float8 as packaging_reused,
      coalesce(sum(c.vendor_recovery), 0)::float8 as vendor_recovery,
      coalesce(sum(c.forward_freight + c.return_freight), 0)::float8 as freight,
      coalesce(sum(lg.other_costs), 0)::float8 as other_costs,
      coalesce(sum(l.qty_returned), 0)::float8 - coalesce(sum(lg.qty_logged), 0)::float8 as pending_units
    from cases c
    left join lines l on l.case_code = c.case_code
    left join logged lg on lg.case_code = c.case_code
    left join packed p on p.case_code = c.case_code
  `) as {
    cases: number;
    units_returned: number;
    value_returned: number;
    cash_recovered: number;
    packaging_reused: number;
    vendor_recovery: number;
    freight: number;
    other_costs: number;
    pending_units: number;
  }[];

  const r = rows[0];
  if (!r || r.cases === 0) {
    return { cases: 0, unitsReturned: 0, valueReturned: 0, cashRecovered: 0, netLoss: 0, amountSaved: 0, pendingUnits: 0, pendingCost: 0 };
  }
  const netLoss =
    r.value_returned + r.freight + r.other_costs - r.cash_recovered - r.packaging_reused - r.vendor_recovery;
  const noSalvageLoss = r.value_returned + r.freight - r.vendor_recovery;
  // Pending stock's cost isn't broken out by this query (it needs per-line
  // unit cost, not just case totals) — approximate at the average cost/unit.
  const avgUnitCost = r.units_returned > 0 ? r.value_returned / r.units_returned : 0;
  return {
    cases: r.cases,
    unitsReturned: r.units_returned,
    valueReturned: r.value_returned,
    cashRecovered: r.cash_recovered,
    netLoss,
    amountSaved: noSalvageLoss - netLoss,
    pendingUnits: Math.max(0, r.pending_units),
    pendingCost: Math.max(0, r.pending_units) * avgUnitCost,
  };
}
