import { getDb } from "./db";
import { logEvent, EVENT_TYPES } from "./events";
import { audit } from "./audit";
import { getOldestPackedRun, takePackedStock, getPackedStockBySku } from "./packedStock";

// Dispatch (admin): log what leaves the building — QC-approved hamper batches (M5)
// and loose cartons (which draw packed bags from M0/M4 with carton FIFO). M6 owns
// dispatches + dispatch_lines.

export type DispatchChannel = "b2b" | "ecom" | "gtmt" | "other";
export const DISPATCH_CHANNELS: { value: DispatchChannel; label: string }[] = [
  { value: "b2b", label: "B2B" },
  { value: "ecom", label: "Ecom" },
  { value: "gtmt", label: "GT/MT" },
  { value: "other", label: "Other" },
];

export interface Dispatch {
  id: number;
  dispatch_code: string;
  seq: number;
  channel: DispatchChannel;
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
    select id, dispatch_code, seq, channel, customer_ref, order_ref, courier, tracking_no,
      invoice_no, note, dispatched_by, created_at
    from dispatches order by created_at desc limit ${lim}
  `) as Dispatch[];
}

export interface DispatchDailyPoint {
  day: string;
  count: number;
}

// Powers the Dispatch page's Overview panel: a 14-day daily series plus the
// last-7-days channel split (channels added in a prior session's work).
export async function getDispatchDaily(days = 14): Promise<DispatchDailyPoint[]> {
  const sql = getDb();
  const span = Math.min(Math.max(days, 1), 60);
  const since = `${span} days`;
  const rows = (await sql`
    select to_char(created_at::date, 'YYYY-MM-DD') as day, count(*)::int as n
    from dispatches
    where created_at >= current_date - ${since}::interval
    group by day
  `) as { day: string; n: number }[];

  const map = new Map(rows.map((r) => [r.day, r.n]));
  const out: DispatchDailyPoint[] = [];
  const d = new Date();
  d.setDate(d.getDate() - (span - 1));
  for (let i = 0; i < span; i++) {
    const day = d.toISOString().slice(0, 10);
    out.push({ day, count: map.get(day) ?? 0 });
    d.setDate(d.getDate() + 1);
  }
  return out;
}

export async function getDispatchChannelCounts(days = 7): Promise<{ channel: DispatchChannel; n: number }[]> {
  const sql = getDb();
  const span = Math.min(Math.max(days, 1), 60);
  const since = `${span} days`;
  return (await sql`
    select channel, count(*)::int as n
    from dispatches
    where created_at >= current_date - ${since}::interval
    group by channel
  `) as { channel: DispatchChannel; n: number }[];
}

export interface DispatchLineRow {
  id: number;
  kind: string;
  ref: string;
  qty: number;
  run_code: string | null;
}

export async function getDispatch(
  code: string,
): Promise<{ dispatch: Dispatch; lines: DispatchLineRow[] } | null> {
  const sql = getDb();
  const rows = (await sql`
    select id, dispatch_code, seq, channel, customer_ref, order_ref, courier, tracking_no,
      invoice_no, note, dispatched_by, created_at
    from dispatches where dispatch_code = ${code}
  `) as Dispatch[];
  if (rows.length === 0) return null;
  const lines = (await sql`
    select id, kind, ref, qty, run_code from dispatch_lines where dispatch_code = ${code} order by id
  `) as DispatchLineRow[];
  return { dispatch: rows[0], lines };
}

export interface DispatchEditInput {
  customerRef?: string | null;
  orderRef?: string | null;
  courier?: string | null;
  trackingNo?: string | null;
  invoiceNo?: string | null;
  note?: string | null;
}

/** Admin correction to a logged dispatch. Header fields (customer/order ref,
 *  courier, tracking, invoice, note) are plain metadata. A line's qty can also
 *  be corrected: a carton line's change is applied to the exact run it was
 *  drawn from (refused if that would take more than the run has left); a
 *  hamper line's qty is just the record's own count and carries no ledger. */
export async function updateDispatch(input: {
  dispatchCode: string;
  edit?: DispatchEditInput;
  lineEdits?: { id: number; qty: number }[];
  by?: string | null;
}): Promise<{ dispatch: Dispatch; lines: DispatchLineRow[] }> {
  const current = await getDispatch(input.dispatchCode);
  if (!current) throw new Error(`Unknown dispatch ${input.dispatchCode}`);
  const sql = getDb();

  for (const le of input.lineEdits ?? []) {
    if (!(Number.isInteger(le.qty) && le.qty > 0)) throw new Error("qty must be a positive whole number");
    const line = current.lines.find((l) => l.id === le.id);
    if (!line) throw new Error(`Unknown dispatch line ${le.id}`);
    if (le.qty === line.qty) continue;
    const delta = le.qty - line.qty;
    if (line.kind === "carton") {
      if (!line.run_code) throw new Error(`Line ${le.id} has no run to adjust`);
      if (delta > 0) {
        await takePackedStock({
          sku: line.ref,
          runCode: line.run_code,
          qty: delta,
          actor: input.by ?? null,
          reason: `dispatch ${input.dispatchCode} adjusted`,
        });
      } else {
        await sql`
          insert into packed_stock (sku, run_code, qty, reason, actor)
          values (${line.ref}, ${line.run_code}, ${-delta}, ${`dispatch ${input.dispatchCode} adjusted`}, ${input.by ?? null})
        `;
      }
    }
    await sql`update dispatch_lines set qty = ${le.qty} where id = ${le.id}`;
  }

  const e = input.edit ?? {};
  const d = current.dispatch;
  await sql`
    update dispatches
    set customer_ref = ${e.customerRef !== undefined ? e.customerRef : d.customer_ref},
        order_ref = ${e.orderRef !== undefined ? e.orderRef : d.order_ref},
        courier = ${e.courier !== undefined ? e.courier : d.courier},
        tracking_no = ${e.trackingNo !== undefined ? e.trackingNo : d.tracking_no},
        invoice_no = ${e.invoiceNo !== undefined ? e.invoiceNo : d.invoice_no},
        note = ${e.note !== undefined ? e.note : d.note}
    where dispatch_code = ${input.dispatchCode}
  `;

  const updated = await getDispatch(input.dispatchCode);
  await audit({
    actor: input.by ?? null,
    action: "dispatch.edited",
    entityType: "dispatch",
    entityId: input.dispatchCode,
    before: current,
    after: updated,
  });
  return updated!;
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
  channel?: DispatchChannel;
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
    insert into dispatches (dispatch_code, seq, channel, customer_ref, order_ref, courier,
      tracking_no, invoice_no, note, dispatched_by)
    values (${dispatchCode}, ${seq}, ${input.channel ?? "b2b"}, ${input.customerRef ?? null}, ${input.orderRef ?? null},
      ${input.courier ?? null}, ${input.trackingNo ?? null}, ${input.invoiceNo ?? null},
      ${input.note ?? null}, ${input.dispatchedBy ?? null})
    returning id, dispatch_code, seq, channel, customer_ref, order_ref, courier, tracking_no,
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
    payload: {
      channel: input.channel ?? "b2b",
      hampers: hamperCodes.length,
      cartonSkus: needBySku.size,
      courier: input.courier ?? null,
    },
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
