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
  | "disposed"
  | "reused";
export type RtoDecision = "reuse" | "trash";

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
  { value: "reused", label: "Reused (back to stock)" },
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
  expected_delivery: string | null;
  /** The actual delivery date — null until someone marks the case delivered. */
  arrival_date: string | null;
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
  condition: RtoCondition | null;
  qc_decision: string | null;
  qc_approver: string | null;
  /** The Reuse/Trash call — null until someone decides, only possible once the case is delivered. */
  decision: RtoDecision | null;
  decided_at: string | null;
  decided_by: string | null;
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
    daysToClose: c.status === "closed" && c.close_date && c.arrival_date ? daysBetween(c.arrival_date, c.close_date) : null,
  };
}

const CASE_COLUMNS = `id, case_code, seq, invoice_no, vendor, dispatch_date::text as dispatch_date,
      cancel_date::text as cancel_date, expected_delivery::text as expected_delivery,
      arrival_date::text as arrival_date, reason,
      forward_freight::float8 as forward_freight, return_freight::float8 as return_freight,
      vendor_recovery::float8 as vendor_recovery, owner, status,
      close_date::text as close_date, accepted_by, created_at::text as created_at`;

export async function listCases(status?: RtoStatus, limit = 50): Promise<RtoCase[]> {
  const sql = getDb();
  const lim = Math.min(Math.max(limit, 1), 500);
  return (await sql`
    select ${sql.unsafe(CASE_COLUMNS)}
    from rto_cases
    where (${status ?? null}::text is null or status = ${status ?? null})
    order by created_at desc, seq desc
    limit ${lim}
  `) as RtoCase[];
}

/** Registered but not yet delivered (arrival_date is still null) — the Active RTOs tab. */
export async function listActiveCases(limit = 50): Promise<RtoCase[]> {
  const sql = getDb();
  const lim = Math.min(Math.max(limit, 1), 500);
  return (await sql`
    select ${sql.unsafe(CASE_COLUMNS)}
    from rto_cases
    where arrival_date is null
    order by expected_delivery asc nulls last, seq asc
    limit ${lim}
  `) as RtoCase[];
}

export async function createCase(input: {
  invoiceNo?: string | null;
  vendor?: string | null;
  dispatchDate?: string | null;
  cancelDate?: string | null;
  expectedDelivery: string;
  reason?: string | null;
  forwardFreight?: number;
  returnFreight?: number;
  vendorRecovery?: number;
  owner?: string | null;
  acceptedBy?: string | null;
}): Promise<RtoCase> {
  if (!input.expectedDelivery) throw new Error("Expected delivery date is required");
  const sql = getDb();
  const seqRows = (await sql`select nextval('rto_case_seq') as seq`) as { seq: string }[];
  const seq = Number(seqRows[0].seq);
  const caseCode = `RTO-${String(seq).padStart(5, "0")}`;

  const rows = (await sql`
    insert into rto_cases (case_code, seq, invoice_no, vendor, dispatch_date, cancel_date,
      expected_delivery, reason, forward_freight, return_freight, vendor_recovery, owner, accepted_by)
    values (${caseCode}, ${seq}, ${input.invoiceNo ?? null}, ${input.vendor ?? null},
      ${input.dispatchDate ?? null}, ${input.cancelDate ?? null}, ${input.expectedDelivery},
      ${input.reason ?? null}, ${input.forwardFreight ?? 0}, ${input.returnFreight ?? 0},
      ${input.vendorRecovery ?? 0}, ${input.owner ?? null}, ${input.acceptedBy ?? null})
    returning ${sql.unsafe(CASE_COLUMNS)}
  `) as RtoCase[];
  const created = rows[0];

  await logEvent({
    type: EVENT_TYPES.RTO_ACCEPTED,
    module: "m9",
    actor: input.acceptedBy ?? null,
    entityType: "rto_case",
    entityId: caseCode,
    payload: { vendor: input.vendor, reason: input.reason, expectedDelivery: input.expectedDelivery },
  });
  await audit({ actor: input.acceptedBy ?? null, action: "rto.case_accepted", entityType: "rto_case", entityId: caseCode, after: created });

  return created;
}

export async function getCase(caseCode: string): Promise<RtoCase | null> {
  const sql = getDb();
  const rows = (await sql`
    select ${sql.unsafe(CASE_COLUMNS)}
    from rto_cases where case_code = ${caseCode}
  `) as RtoCase[];
  return rows[0] ?? null;
}

/** Marks a case delivered — the point at which its batch lines can be decided Reuse/Trash. */
export async function markDelivered(
  caseCode: string,
  input: { deliveredDate?: string | null; by?: string | null },
): Promise<RtoCase> {
  const sql = getDb();
  const deliveredDate = input.deliveredDate ?? new Date().toISOString().slice(0, 10);
  const rows = (await sql`
    update rto_cases set arrival_date = ${deliveredDate}
    where case_code = ${caseCode}
    returning ${sql.unsafe(CASE_COLUMNS)}
  `) as RtoCase[];
  if (rows.length === 0) throw new Error("RTO case not found");
  await audit({ actor: input.by ?? null, action: "rto.delivered", entityType: "rto_case", entityId: caseCode, after: { deliveredDate } });
  return rows[0];
}

export async function getCaseDetail(caseCode: string): Promise<RtoCaseDetail | null> {
  const sql = getDb();
  const c = await getCase(caseCode);
  if (!c) return null;

  const [lines, log, packaging] = (await Promise.all([
    sql`
      select id, case_code, sku, batch_no, mfg_date::text as mfg_date, expiry_date::text as expiry_date,
        qty_shipped, qty_returned, qty_damaged, unit_cost::float8 as unit_cost, condition,
        qc_decision, qc_approver, decision, decided_at::text as decided_at, decided_by,
        created_at::text as created_at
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

const BATCH_LINE_COLUMNS = `id, case_code, sku, batch_no, mfg_date::text as mfg_date, expiry_date::text as expiry_date,
      qty_shipped, qty_returned, qty_damaged, unit_cost::float8 as unit_cost, condition,
      qc_decision, qc_approver, decision, decided_at::text as decided_at, decided_by,
      created_at::text as created_at`;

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
    condition?: RtoCondition | null;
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
      ${input.condition ?? null}, ${input.qcDecision ?? null}, ${input.qcApprover ?? null})
    returning ${sql.unsafe(BATCH_LINE_COLUMNS)}
  `) as RtoBatchLine[];
  return rows[0];
}

/**
 * The Reuse/Trash call for a batch line — only once its case has been marked
 * delivered. Reuse needs mfg/expiry dates (not required before this point) and
 * credits packed_stock for the line's full qty_returned; Trash just records the
 * write-off. Both log to rto_disposition_log so the case P&L's pending-units
 * tracking keeps working unchanged.
 */
export async function decideBatchLine(
  caseCode: string,
  batchNo: string,
  input: {
    decision: RtoDecision;
    mfgDate?: string | null;
    expiryDate?: string | null;
    decidedBy?: string | null;
  },
): Promise<RtoBatchLine> {
  const sql = getDb();

  const c = await getCase(caseCode);
  if (!c) throw new Error("RTO case not found");
  if (!c.arrival_date) throw new Error("Mark the case delivered before deciding its product lines");

  const lineRows = (await sql`
    select ${sql.unsafe(BATCH_LINE_COLUMNS)} from rto_batch_lines
    where case_code = ${caseCode} and batch_no = ${batchNo}
    order by id desc limit 1
  `) as RtoBatchLine[];
  const line = lineRows[0];
  if (!line) throw new Error("No product line found for that batch number");
  if (line.decision) throw new Error(`This product line was already marked ${line.decision}`);

  if (input.decision === "reuse") {
    if (!input.mfgDate || !input.expiryDate) {
      throw new Error("Manufacturing date and expiry date are required to reuse stock");
    }
    // Guard before any write: a zero-qty reuse would mark the line reused and log
    // a disposition row, then fail at addPackedStock (qty must be positive),
    // leaving a half-written state.
    if (!(line.qty_returned > 0)) {
      throw new Error("This product line has no returned quantity to reuse");
    }
  }

  const rows = (await sql`
    update rto_batch_lines
    set decision = ${input.decision}, decided_at = now(), decided_by = ${input.decidedBy ?? null},
      mfg_date = coalesce(${input.mfgDate ?? null}::date, mfg_date),
      expiry_date = coalesce(${input.expiryDate ?? null}::date, expiry_date)
    where case_code = ${caseCode} and batch_no = ${batchNo}
    returning ${sql.unsafe(BATCH_LINE_COLUMNS)}
  `) as RtoBatchLine[];
  const updated = rows[0];

  await sql`
    insert into rto_disposition_log (case_code, batch_no, action, qty, logged_by, added_to_stock)
    values (${caseCode}, ${batchNo}, ${input.decision === "reuse" ? "reused" : "disposed"}, ${line.qty_returned},
      ${input.decidedBy ?? null}, ${input.decision === "reuse"})
  `;

  if (input.decision === "reuse") {
    await addPackedStock({
      sku: line.sku,
      runCode: `${caseCode}-${batchNo}`,
      qty: line.qty_returned,
      actor: input.decidedBy ?? null,
      reason: "rto_reuse",
    });
  }

  await audit({
    actor: input.decidedBy ?? null,
    action: `rto.batch_line_${input.decision}`,
    entityType: "rto_batch_line",
    entityId: `${caseCode}:${batchNo}`,
    after: updated,
  });

  return updated;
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
    if (!line) throw new Error("No product line found for that batch number");
    if (line.condition !== "intact") throw new Error("Only intact product lines can be added back to stock");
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

  if (status === "closed") {
    // Every product line must have a Reuse/Trash call before the case can be
    // closed — otherwise returned stock sits undecided with no one tracking it.
    const pendingRows = (await sql`
      select count(*)::int as n from rto_batch_lines
      where case_code = ${caseCode} and decision is null
    `) as { n: number }[];
    const pending = pendingRows[0]?.n ?? 0;
    if (pending > 0) {
      throw new Error(
        `${pending} product line${pending === 1 ? "" : "s"} still need${pending === 1 ? "s" : ""} a Reuse or Trash decision before this case can be closed`,
      );
    }
  }

  const closeDate = status === "closed" ? opts?.closeDate ?? new Date().toISOString().slice(0, 10) : null;
  const rows = (await sql`
    update rto_cases set status = ${status}, close_date = ${closeDate}
    where case_code = ${caseCode}
    returning ${sql.unsafe(CASE_COLUMNS)}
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

/** Past vendors/owners, for autofill on the Accept RTO case form — no fixed list exists. */
export async function getRtoAutofill(): Promise<{ vendors: string[]; owners: string[] }> {
  const sql = getDb();
  const [vendors, owners] = (await Promise.all([
    sql`select distinct vendor from rto_cases where vendor is not null and vendor <> '' order by vendor limit 200`,
    sql`select distinct owner from rto_cases where owner is not null and owner <> '' order by owner limit 200`,
  ])) as [{ vendor: string }[], { owner: string }[]];
  return { vendors: vendors.map((v) => v.vendor), owners: owners.map((o) => o.owner) };
}

export interface RtoDueReminder {
  case_code: string;
  vendor: string | null;
  expected_delivery: string;
  days_overdue: number;
}

export interface RtoExpiringReminder {
  case_code: string;
  sku: string;
  batch_no: string;
  expiry_date: string;
  days_to_expiry: number;
  qty_returned: number;
}

/** Active (undelivered) cases whose expected delivery is today or has passed. */
export async function getDueRtoReminders(): Promise<RtoDueReminder[]> {
  const sql = getDb();
  return (await sql`
    select case_code, vendor, expected_delivery::text as expected_delivery,
      (current_date - expected_delivery)::int as days_overdue
    from rto_cases
    where arrival_date is null and expected_delivery is not null and expected_delivery <= current_date
    order by expected_delivery asc
  `) as RtoDueReminder[];
}

/** Reused batch lines (so they're really in stock) expiring within `withinDays`. */
export async function getExpiringRtoReminders(withinDays = 14): Promise<RtoExpiringReminder[]> {
  const sql = getDb();
  return (await sql`
    select case_code, sku, batch_no, expiry_date::text as expiry_date,
      (expiry_date - current_date)::int as days_to_expiry, qty_returned
    from rto_batch_lines
    where decision = 'reuse' and expiry_date is not null
      and expiry_date <= current_date + ${withinDays}::int
    order by expiry_date asc
  `) as RtoExpiringReminder[];
}
