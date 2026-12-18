import { isTestMode } from "./testMode";
import { getDb } from "./db";
import { logEvent, EVENT_TYPES } from "./events";
import { audit } from "./audit";
import { buildBatchCode } from "./batchCode";

// Inward: bulk lots and their raw-material (kg) stock. M3 owns these tables; M4
// Packing reads accepted batches and draws stock down via the functions at the
// bottom (the M3 -> M4 handoff), the same pattern as lib/packedStock.ts.

export type BatchStatus = "pending" | "accepted" | "held" | "rejected";

export interface Batch {
  id: number;
  batch_code: string;
  seq: number;
  flavour_code: string;
  product_name: string;
  vendor_code: string;
  quantity_kg: string; // numeric comes back as a string from the driver
  /** 'pcs' lots store the piece count in quantity_kg and skip the kg ledger. */
  uom: "kg" | "pcs";
  mfg_date: string | null;
  arrival_date: string;
  best_before: string | null;
  po_ref: string | null;
  label_photo_url: string | null;
  invoice_url: string | null;
  decision_photo_url: string | null;
  status: BatchStatus;
  registered_by: string | null;
  decided_by: string | null;
  decided_at: string | null;
  decision_note: string | null;
  created_at: string;
}

export async function listBatches(status?: BatchStatus, limit = 100): Promise<Batch[]> {
  const sql = getDb();
  const lim = Math.min(Math.max(limit, 1), 500);
  return (await sql`
    select id, batch_code, seq, flavour_code, product_name, vendor_code,
      quantity_kg, uom, mfg_date::text as mfg_date, arrival_date::text as arrival_date,
      best_before::text as best_before, po_ref, label_photo_url, invoice_url, decision_photo_url,
      status, registered_by, decided_by, decided_at::text as decided_at,
      decision_note, created_at::text as created_at
    from batches
    where (${status ?? null}::text is null or status = ${status ?? null})
    order by created_at desc
    limit ${lim}
  `) as Batch[];
}

export async function getBatch(batchCode: string): Promise<Batch | null> {
  const sql = getDb();
  const rows = (await sql`
    select id, batch_code, seq, flavour_code, product_name, vendor_code,
      quantity_kg, uom, mfg_date::text as mfg_date, arrival_date::text as arrival_date,
      best_before::text as best_before, po_ref, label_photo_url, invoice_url, decision_photo_url,
      status, registered_by, decided_by, decided_at::text as decided_at,
      decision_note, created_at::text as created_at
    from batches where batch_code = ${batchCode}
  `) as Batch[];
  return rows[0] ?? null;
}

/** Register a new bulk lot. Generates the next global batch code and starts it
 *  pending, awaiting the admin arrival check. */
export async function registerBatch(input: {
  flavourCode: string;
  vendorCode: string;
  productName: string;
  quantityKg: number;
  uom?: "kg" | "pcs";
  arrivalDate: string;
  mfgDate?: string | null;
  bestBefore?: string | null;
  poRef?: string | null;
  labelPhotoUrl?: string | null;
  invoiceUrl?: string | null;
  registeredBy?: string | null;
}): Promise<Batch> {
  if (!(input.quantityKg > 0)) throw new Error("quantityKg must be positive");
  if (!input.arrivalDate) throw new Error("arrivalDate is required");
  const sql = getDb();
  const seqRows = (await sql`select nextval('batch_seq') as seq`) as { seq: string }[];
  const seq = Number(seqRows[0].seq);
  const batchCode = buildBatchCode(input.flavourCode, input.vendorCode, seq);

  const rows = (await sql`
    insert into batches (
      batch_code, seq, flavour_code, product_name, vendor_code, quantity_kg, uom,
      mfg_date, arrival_date, best_before, po_ref, label_photo_url, invoice_url, registered_by, is_test
    ) values (
      ${batchCode}, ${seq}, ${input.flavourCode.toUpperCase()}, ${input.productName},
      ${input.vendorCode}, ${input.quantityKg}, ${input.uom ?? "kg"}, ${input.mfgDate ?? null},
      ${input.arrivalDate}, ${input.bestBefore ?? null}, ${input.poRef ?? null},
      ${input.labelPhotoUrl ?? null}, ${input.invoiceUrl ?? null}, ${input.registeredBy ?? null},
      ${await isTestMode()}
    )
    returning id, batch_code, seq, flavour_code, product_name, vendor_code,
      quantity_kg, uom, mfg_date::text as mfg_date, arrival_date::text as arrival_date,
      best_before::text as best_before, po_ref, label_photo_url, invoice_url, decision_photo_url,
      status, registered_by, decided_by, decided_at::text as decided_at,
      decision_note, created_at::text as created_at
  `) as Batch[];

  await logEvent({
    type: EVENT_TYPES.INWARD_REGISTERED,
    module: "m3",
    actor: input.registeredBy ?? null,
    entityType: "batch",
    entityId: batchCode,
    payload: {
      flavourCode: input.flavourCode,
      vendorCode: input.vendorCode,
      quantityKg: input.quantityKg,
    },
  });
  // Admin needs to check the arrival before it can be packed.
  await logEvent({
    type: EVENT_TYPES.ARRIVAL_PENDING,
    module: "m3",
    actor: input.registeredBy ?? null,
    entityType: "batch",
    entityId: batchCode,
    payload: { productName: input.productName },
  });
  return rows[0];
}

/** Admin decision on a pending/held batch: accept (stock becomes available),
 *  hold, or reject. Accepting writes the inward kg into the stock ledger once. */
export async function decideBatch(input: {
  batchCode: string;
  decision: "accept" | "hold" | "reject";
  by?: string | null;
  note?: string | null;
  photoUrl?: string | null;
}): Promise<Batch> {
  const current = await getBatch(input.batchCode);
  if (!current) throw new Error(`Unknown batch ${input.batchCode}`);
  if (current.status === "accepted" && input.decision === "accept") return current;
  if (current.status === "rejected") throw new Error("A rejected batch cannot be changed");

  const status: BatchStatus =
    input.decision === "accept" ? "accepted" : input.decision === "hold" ? "held" : "rejected";
  const photoUrl = input.photoUrl ?? current.decision_photo_url;

  const sql = getDb();
  const rows = (await sql`
    update batches
    set status = ${status}, decided_by = ${input.by ?? null},
        decided_at = now(), decision_note = ${input.note ?? null},
        decision_photo_url = ${photoUrl}
    where batch_code = ${input.batchCode}
    returning id, batch_code, seq, flavour_code, product_name, vendor_code,
      quantity_kg, uom, mfg_date::text as mfg_date, arrival_date::text as arrival_date,
      best_before::text as best_before, po_ref, label_photo_url, invoice_url, decision_photo_url,
      status, registered_by, decided_by, decided_at::text as decided_at,
      decision_note, created_at::text as created_at
  `) as Batch[];
  const updated = rows[0];

  if (status === "accepted" && updated.uom === "kg") {
    // Add the inward kg exactly once, even if accept is clicked twice.
    const existing = (await sql`
      select 1 from batch_stock
      where batch_code = ${input.batchCode} and reason = 'inward' limit 1
    `) as unknown[];
    if (existing.length === 0) {
      await sql`
        insert into batch_stock (batch_code, qty_kg, reason, actor)
        values (${input.batchCode}, ${updated.quantity_kg}, 'inward', ${input.by ?? null})
      `;
    }
  }

  const eventType =
    status === "accepted"
      ? EVENT_TYPES.INWARD_ACCEPTED
      : status === "held"
        ? EVENT_TYPES.INWARD_HELD
        : EVENT_TYPES.INWARD_REJECTED;
  await logEvent({
    type: eventType,
    module: "m3",
    actor: input.by ?? null,
    entityType: "batch",
    entityId: input.batchCode,
    payload: { note: input.note ?? null },
  });
  await audit({
    actor: input.by ?? null,
    action: eventType,
    entityType: "batch",
    entityId: input.batchCode,
    before: current,
    after: updated,
  });
  return updated;
}

/** Attach (or replace) a photo on a batch regardless of its status — unlike
 *  decideBatch, this never touches status/decision, so it works for an already
 *  accepted or rejected batch too (e.g. adding a damage photo after the fact). */
export async function addBatchDecisionPhoto(input: {
  batchCode: string;
  photoUrl: string;
  by?: string | null;
}): Promise<Batch> {
  const current = await getBatch(input.batchCode);
  if (!current) throw new Error(`Unknown batch ${input.batchCode}`);
  const sql = getDb();
  const rows = (await sql`
    update batches set decision_photo_url = ${input.photoUrl}
    where batch_code = ${input.batchCode}
    returning id, batch_code, seq, flavour_code, product_name, vendor_code,
      quantity_kg, uom, mfg_date::text as mfg_date, arrival_date::text as arrival_date,
      best_before::text as best_before, po_ref, label_photo_url, invoice_url, decision_photo_url,
      status, registered_by, decided_by, decided_at::text as decided_at,
      decision_note, created_at::text as created_at
  `) as Batch[];
  const updated = rows[0];
  await audit({
    actor: input.by ?? null,
    action: "batch.photo_added",
    entityType: "batch",
    entityId: input.batchCode,
    before: current,
    after: updated,
  });
  return updated;
}

/** Undo a mis-entered accept. Only allowed while nothing has been packed from
 *  it yet - once packing has drawn on the batch, deleting it would orphan
 *  those runs, so it's refused instead. */
export async function deleteAcceptedBatch(input: {
  batchCode: string;
  by?: string | null;
}): Promise<void> {
  const current = await getBatch(input.batchCode);
  if (!current) throw new Error(`Unknown batch ${input.batchCode}`);
  if (current.status !== "accepted") throw new Error("Only an accepted batch can be deleted");

  const sql = getDb();
  const used = (await sql`
    select 1 from packing_run_sources where batch_code = ${input.batchCode}
    union all
    select 1 from packing_runs where primary_batch_code = ${input.batchCode}
    limit 1
  `) as unknown[];
  if (used.length > 0) {
    throw new Error("Already used in a packing run - can't be deleted");
  }

  await sql`delete from batch_stock where batch_code = ${input.batchCode}`;
  await sql`delete from batches where batch_code = ${input.batchCode}`;

  await logEvent({
    type: EVENT_TYPES.INWARD_DELETED,
    module: "m3",
    actor: input.by ?? null,
    entityType: "batch",
    entityId: input.batchCode,
    payload: { productName: current.product_name, quantityKg: current.quantity_kg },
  });
  await audit({
    actor: input.by ?? null,
    action: EVENT_TYPES.INWARD_DELETED,
    entityType: "batch",
    entityId: input.batchCode,
    before: current,
    after: null,
  });
}

export interface BatchEditInput {
  productName?: string;
  mfgDate?: string | null;
  arrivalDate?: string;
  bestBefore?: string | null;
  poRef?: string | null;
  quantityKg?: number;
}

/** Admin correction to a lot already on file — a typo in the product name, a
 *  wrong date, or a mis-weighed quantity. Flavour/vendor are baked into the
 *  batch code and can't change here; status changes still go through
 *  decideBatch. A quantity_kg change on an accepted batch is applied as a
 *  signed correction to the stock ledger (never an overwrite), and is refused
 *  if it would push remaining stock below zero. */
export async function updateBatch(input: {
  batchCode: string;
  edit: BatchEditInput;
  by?: string | null;
}): Promise<Batch> {
  const current = await getBatch(input.batchCode);
  if (!current) throw new Error(`Unknown batch ${input.batchCode}`);

  const e = input.edit;
  if (e.quantityKg !== undefined && !(e.quantityKg > 0)) {
    throw new Error("quantityKg must be positive");
  }
  if (e.arrivalDate !== undefined && !e.arrivalDate) {
    throw new Error("arrivalDate is required");
  }

  const sql = getDb();

  if (e.quantityKg !== undefined && current.status === "accepted" && current.uom === "kg") {
    const delta = e.quantityKg - Number(current.quantity_kg);
    if (delta !== 0) {
      const remaining = await getBatchRemaining(input.batchCode);
      if (remaining + delta < 0) {
        throw new Error(
          `Can't set quantity to ${e.quantityKg} kg — only ${remaining} kg is left to adjust`,
        );
      }
      await sql`
        insert into batch_stock (batch_code, qty_kg, reason, actor)
        values (${input.batchCode}, ${delta}, 'correction', ${input.by ?? null})
      `;
    }
  }

  const next = {
    productName: e.productName ?? current.product_name,
    mfgDate: e.mfgDate !== undefined ? e.mfgDate : current.mfg_date,
    arrivalDate: e.arrivalDate ?? current.arrival_date,
    bestBefore: e.bestBefore !== undefined ? e.bestBefore : current.best_before,
    poRef: e.poRef !== undefined ? e.poRef : current.po_ref,
    quantityKg: e.quantityKg ?? Number(current.quantity_kg),
  };

  const rows = (await sql`
    update batches
    set product_name = ${next.productName}, mfg_date = ${next.mfgDate},
        arrival_date = ${next.arrivalDate}, best_before = ${next.bestBefore},
        po_ref = ${next.poRef}, quantity_kg = ${next.quantityKg}
    where batch_code = ${input.batchCode}
    returning id, batch_code, seq, flavour_code, product_name, vendor_code,
      quantity_kg, uom, mfg_date::text as mfg_date, arrival_date::text as arrival_date,
      best_before::text as best_before, po_ref, label_photo_url, invoice_url, decision_photo_url,
      status, registered_by, decided_by, decided_at::text as decided_at,
      decision_note, created_at::text as created_at
  `) as Batch[];
  const updated = rows[0];

  await audit({
    actor: input.by ?? null,
    action: "batch.edited",
    entityType: "batch",
    entityId: input.batchCode,
    before: current,
    after: updated,
  });
  return updated;
}

// -- Raw-stock ledger + M3 -> M4 handoff -------------------------------------

export async function getBatchRemaining(batchCode: string): Promise<number> {
  const sql = getDb();
  const rows = (await sql`
    select coalesce(sum(qty_kg), 0)::float8 as remaining
    from batch_stock where batch_code = ${batchCode}
  `) as { remaining: number }[];
  return rows[0]?.remaining ?? 0;
}

export interface OpenBatch {
  batchCode: string;
  flavourCode: string;
  productName: string;
  vendorCode: string;
  arrivalDate: string;
  bestBefore: string | null;
  remainingKg: number;
}

/** Accepted batches that still have raw stock, oldest arrival first (soft FIFO).
 *  M4 uses this to pre-select the oldest batch to pack from. */
export async function getOpenBatches(flavourCode?: string): Promise<OpenBatch[]> {
  const sql = getDb();
  const rows = (await sql`
    select b.batch_code, b.flavour_code, b.product_name, b.vendor_code,
           b.arrival_date::text as arrival_date, b.best_before::text as best_before,
           coalesce(sum(s.qty_kg), 0)::float8 as remaining_kg
    from batches b
    join batch_stock s on s.batch_code = b.batch_code
    where b.status = 'accepted'
      and (${flavourCode ?? null}::text is null or b.flavour_code = ${flavourCode ?? null})
    group by b.batch_code, b.seq, b.flavour_code, b.product_name, b.vendor_code,
             b.arrival_date, b.best_before
    having coalesce(sum(s.qty_kg), 0) > 0
    order by b.arrival_date asc, b.seq asc
  `) as Record<string, unknown>[];
  return rows.map((r) => ({
    batchCode: r.batch_code as string,
    flavourCode: r.flavour_code as string,
    productName: r.product_name as string,
    vendorCode: r.vendor_code as string,
    arrivalDate: r.arrival_date as string,
    bestBefore: (r.best_before as string | null) ?? null,
    remainingKg: r.remaining_kg as number,
  }));
}

export async function getOldestOpenBatch(flavourCode: string): Promise<OpenBatch | null> {
  const batches = await getOpenBatches(flavourCode);
  return batches[0] ?? null;
}

/** M4 calls this to consume raw kg from a batch. Guards against going below zero. */
export async function takeBatchStock(input: {
  batchCode: string;
  qtyKg: number;
  actor?: string | null;
  reason?: string;
}): Promise<void> {
  if (!(input.qtyKg > 0)) throw new Error("takeBatchStock: qtyKg must be positive");
  const remaining = await getBatchRemaining(input.batchCode);
  if (remaining < input.qtyKg) {
    throw new Error(
      `takeBatchStock: batch ${input.batchCode} has ${remaining} kg, cannot take ${input.qtyKg}`,
    );
  }
  const sql = getDb();
  await sql`
    insert into batch_stock (batch_code, qty_kg, reason, actor)
    values (${input.batchCode}, ${-input.qtyKg}, ${input.reason ?? "packing"}, ${input.actor ?? null})
  `;
}

/** M4 calls this to give back kg that was taken out for a packing checkout but
 *  came back unused (the leftover weighed in at return). */
export async function returnBatchStock(input: {
  batchCode: string;
  qtyKg: number;
  actor?: string | null;
  reason?: string;
}): Promise<void> {
  if (!(input.qtyKg > 0)) return;
  const sql = getDb();
  await sql`
    insert into batch_stock (batch_code, qty_kg, reason, actor)
    values (${input.batchCode}, ${input.qtyKg}, ${input.reason ?? "packing_return"}, ${input.actor ?? null})
  `;
}
