import { getDb } from "./db";
import { logEvent, EVENT_TYPES } from "./events";
import { audit } from "./audit";
import { getOldestPackedRun, takePackedStock, getPackedStockBySku } from "./packedStock";

// Dispatch (admin): log what leaves the building — QC-approved hamper batches (M5)
// and loose cartons (which draw packed bags from M0/M4 with carton FIFO). M6 owns
// dispatches + dispatch_lines.

export interface Dispatch {
  id: number;
  dispatch_code: string;
  seq: number;
  customer_ref: string | null;
  order_ref: string | null;
  courier: string | null;
  tracking_no: string | null;
  invoice_no: string | null;
  note: string | null;
  dispatched_by: string | null;
  created_at: string;
}

export interface DispatchableHamper {
  hamper_code: string;
  box_name: string;
  quantity: number;
}

/** Approved hamper batches not yet on any dispatch. */
export async function getDispatchableHampers(): Promise<DispatchableHamper[]> {
  const sql = getDb();
  return (await sql`
    select h.hamper_code, h.box_name, h.quantity
    from hampers h
    where h.status = 'approved'
      and not exists (
        select 1 from dispatch_lines dl where dl.kind = 'hamper' and dl.ref = h.hamper_code
      )
    order by h.created_at
  `) as DispatchableHamper[];
}

export async function listDispatches(limit = 50): Promise<Dispatch[]> {
  const sql = getDb();
  const lim = Math.min(Math.max(limit, 1), 500);
  return (await sql`
    select id, dispatch_code, seq, customer_ref, order_ref, courier, tracking_no,
      invoice_no, note, dispatched_by, created_at
    from dispatches order by created_at desc limit ${lim}
  `) as Dispatch[];
}

export async function getDispatch(
  code: string,
): Promise<{ dispatch: Dispatch; lines: { kind: string; ref: string; qty: number; run_code: string | null }[] } | null> {
  const sql = getDb();
  const rows = (await sql`
    select id, dispatch_code, seq, customer_ref, order_ref, courier, tracking_no,
      invoice_no, note, dispatched_by, created_at
    from dispatches where dispatch_code = ${code}
  `) as Dispatch[];
  if (rows.length === 0) return null;
  const lines = (await sql`
    select kind, ref, qty, run_code from dispatch_lines where dispatch_code = ${code} order by id
  `) as { kind: string; ref: string; qty: number; run_code: string | null }[];
  return { dispatch: rows[0], lines };
}

/** Consume loose cartons of a SKU with carton FIFO, recording the runs used. */
async function consumeCartons(
  sku: string,
  bags: number,
  dispatchCode: string,
  actor: string | null,
): Promise<{ runCode: string; qty: number }[]> {
  const used: { runCode: string; qty: number }[] = [];
  let need = bags;
  while (need > 0) {
    const run = await getOldestPackedRun(sku);
    if (!run) throw new Error(`Ran out of packed ${sku} while dispatching`);
    const take = Math.min(need, run.remaining);
    await takePackedStock({ sku, runCode: run.runCode, qty: take, actor, reason: `dispatch ${dispatchCode}` });
    used.push({ runCode: run.runCode, qty: take });
    need -= take;
  }
  return used;
}

export async function createDispatch(input: {
  customerRef?: string | null;
  orderRef?: string | null;
  courier?: string | null;
  trackingNo?: string | null;
  invoiceNo?: string | null;
  note?: string | null;
  hamperCodes?: string[];
  cartons?: { sku: string; qty: number }[];
  dispatchedBy?: string | null;
}): Promise<Dispatch> {
  const hamperCodes = input.hamperCodes ?? [];
  const cartons = (input.cartons ?? []).filter((c) => c.sku && c.qty > 0);
  if (hamperCodes.length === 0 && cartons.length === 0) {
    throw new Error("Add at least one hamper or carton to dispatch");
  }

  const sql = getDb();

  // Validate hampers are approved and not already dispatched.
  if (hamperCodes.length > 0) {
    const ok = (await sql`
      select h.hamper_code, h.quantity
      from hampers h
      where h.hamper_code = any(${hamperCodes}) and h.status = 'approved'
        and not exists (select 1 from dispatch_lines dl where dl.kind='hamper' and dl.ref = h.hamper_code)
    `) as { hamper_code: string; quantity: number }[];
    if (ok.length !== hamperCodes.length) {
      throw new Error("Some hampers are not approved or were already dispatched");
    }
  }
  // Up-front carton stock check.
  const avail = new Map((await getPackedStockBySku()).map((a) => [a.sku, a.remaining]));
  const needBySku = new Map<string, number>();
  for (const c of cartons) needBySku.set(c.sku, (needBySku.get(c.sku) ?? 0) + c.qty);
  for (const [sku, need] of needBySku) {
    if ((avail.get(sku) ?? 0) < need) throw new Error(`Not enough packed ${sku}: need ${need}, have ${avail.get(sku) ?? 0}`);
  }

  const seqRows = (await sql`select nextval('dispatch_seq') as seq`) as { seq: string }[];
  const seq = Number(seqRows[0].seq);
  const dispatchCode = `DSP-${String(seq).padStart(5, "0")}`;

  const rows = (await sql`
    insert into dispatches (dispatch_code, seq, customer_ref, order_ref, courier,
      tracking_no, invoice_no, note, dispatched_by)
    values (${dispatchCode}, ${seq}, ${input.customerRef ?? null}, ${input.orderRef ?? null},
      ${input.courier ?? null}, ${input.trackingNo ?? null}, ${input.invoiceNo ?? null},
      ${input.note ?? null}, ${input.dispatchedBy ?? null})
    returning id, dispatch_code, seq, customer_ref, order_ref, courier, tracking_no,
      invoice_no, note, dispatched_by, created_at
  `) as Dispatch[];

  // Hamper lines (qty = the batch size).
  if (hamperCodes.length > 0) {
    const qtys = (await sql`
      select hamper_code, quantity from hampers where hamper_code = any(${hamperCodes})
    `) as { hamper_code: string; quantity: number }[];
    const qmap = new Map(qtys.map((q) => [q.hamper_code, q.quantity]));
    for (const code of hamperCodes) {
      await sql`
        insert into dispatch_lines (dispatch_code, kind, ref, qty)
        values (${dispatchCode}, 'hamper', ${code}, ${qmap.get(code) ?? 1})
      `;
    }
  }
  // Carton lines consume packed stock (one line per run used, for traceability).
  for (const [sku, need] of needBySku) {
    const used = await consumeCartons(sku, need, dispatchCode, input.dispatchedBy ?? null);
    for (const u of used) {
      await sql`
        insert into dispatch_lines (dispatch_code, kind, ref, qty, run_code)
        values (${dispatchCode}, 'carton', ${sku}, ${u.qty}, ${u.runCode})
      `;
    }
  }

  await logEvent({
    type: EVENT_TYPES.DISPATCH_LOGGED,
    module: "m6",
    actor: input.dispatchedBy ?? null,
    entityType: "dispatch",
    entityId: dispatchCode,
    payload: { hampers: hamperCodes.length, cartonSkus: needBySku.size, courier: input.courier ?? null },
  });
  await audit({
    actor: input.dispatchedBy ?? null,
    action: EVENT_TYPES.DISPATCH_LOGGED,
    entityType: "dispatch",
    entityId: dispatchCode,
    before: null,
    after: rows[0],
  });
  return rows[0];
}
