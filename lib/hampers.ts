import { getDb } from "./db";
import { logEvent, EVENT_TYPES } from "./events";
import { audit } from "./audit";
import {
  getOldestPackedRun,
  takePackedStock,
  getPackedStockBySku,
} from "./packedStock";

// Hampers & QC. A hamper batch is N identical hampers built from a box preset
// (M2), consuming packed bags (M4) with soft carton FIFO — oldest runs first.
// M5 owns these tables; M6 Dispatch will read approved hampers.

export type HamperStatus = "submitted" | "approved" | "rejected";

export interface Hamper {
  id: number;
  hamper_code: string;
  seq: number;
  box_name: string;
  box_preset_id: string | null;
  quantity: number;
  items_per_hamper: number;
  over_limit: boolean;
  over_limit_reason: string | null;
  status: HamperStatus;
  client_ref: string | null;
  packed_by: string | null;
  created_at: string;
}

export interface HamperItem {
  id: number;
  hamper_code: string;
  sku: string | null;
  label: string | null;
  qty_per_hamper: number;
  is_addon: boolean;
}

export interface HamperItemInput {
  sku?: string;
  label?: string;
  qtyPerHamper: number;
  isAddon?: boolean;
}

export async function listHampers(status?: HamperStatus, limit = 100): Promise<Hamper[]> {
  const sql = getDb();
  const lim = Math.min(Math.max(limit, 1), 500);
  return (await sql`
    select id, hamper_code, seq, box_name, box_preset_id, quantity, items_per_hamper,
      over_limit, over_limit_reason, status, client_ref, packed_by, created_at
    from hampers
    where (${status ?? null}::text is null or status = ${status ?? null})
    order by created_at desc
    limit ${lim}
  `) as Hamper[];
}

export interface HamperDailyPoint {
  day: string;
  submitted: number;
  approved: number;
  rejected: number;
}

// Powers the Hampers page's Overview panel: a 14-day daily series.
export async function getHamperDaily(days = 14): Promise<HamperDailyPoint[]> {
  const sql = getDb();
  const span = Math.min(Math.max(days, 1), 60);
  const since = `${span} days`;
  const rows = (await sql`
    select to_char(created_at::date, 'YYYY-MM-DD') as day,
           count(*)::int as submitted,
           coalesce(sum(case when status = 'approved' then 1 else 0 end), 0)::int as approved,
           coalesce(sum(case when status = 'rejected' then 1 else 0 end), 0)::int as rejected
    from hampers
    where created_at >= current_date - ${since}::interval
    group by day
  `) as { day: string; submitted: number; approved: number; rejected: number }[];

  const map = new Map(rows.map((r) => [r.day, r]));
  const out: HamperDailyPoint[] = [];
  const d = new Date();
  d.setDate(d.getDate() - (span - 1));
  for (let i = 0; i < span; i++) {
    const day = d.toISOString().slice(0, 10);
    const r = map.get(day);
    out.push({ day, submitted: r?.submitted ?? 0, approved: r?.approved ?? 0, rejected: r?.rejected ?? 0 });
    d.setDate(d.getDate() + 1);
  }
  return out;
}

export interface QcDailyPoint {
  day: string;
  approved: number;
  rejected: number;
}

// Powers the QC page's Overview panel: a 14-day daily series of decisions
// (qc_reviews), separate from the hamper lifecycle series above.
export async function getQcDaily(days = 14): Promise<QcDailyPoint[]> {
  const sql = getDb();
  const span = Math.min(Math.max(days, 1), 60);
  const since = `${span} days`;
  const rows = (await sql`
    select to_char(created_at::date, 'YYYY-MM-DD') as day,
           coalesce(sum(case when decision = 'approved' then 1 else 0 end), 0)::int as approved,
           coalesce(sum(case when decision = 'rejected' then 1 else 0 end), 0)::int as rejected
    from qc_reviews
    where created_at >= current_date - ${since}::interval
    group by day
  `) as { day: string; approved: number; rejected: number }[];

  const map = new Map(rows.map((r) => [r.day, r]));
  const out: QcDailyPoint[] = [];
  const d = new Date();
  d.setDate(d.getDate() - (span - 1));
  for (let i = 0; i < span; i++) {
    const day = d.toISOString().slice(0, 10);
    const r = map.get(day);
    out.push({ day, approved: r?.approved ?? 0, rejected: r?.rejected ?? 0 });
    d.setDate(d.getDate() + 1);
  }
  return out;
}

export async function getHamper(
  hamperCode: string,
): Promise<{ hamper: Hamper; items: HamperItem[] } | null> {
  const sql = getDb();
  const rows = (await sql`
    select id, hamper_code, seq, box_name, box_preset_id, quantity, items_per_hamper,
      over_limit, over_limit_reason, status, client_ref, packed_by, created_at
    from hampers where hamper_code = ${hamperCode}
  `) as Hamper[];
  if (rows.length === 0) return null;
  const items = (await sql`
    select id, hamper_code, sku, label, qty_per_hamper, is_addon
    from hamper_items where hamper_code = ${hamperCode} order by is_addon, id
  `) as HamperItem[];
  return { hamper: rows[0], items };
}

/** Consume packed bags for one SKU with soft carton FIFO (oldest runs first). */
async function consumeSku(sku: string, totalBags: number, hamperCode: string, actor: string | null) {
  let need = totalBags;
  while (need > 0) {
    const run = await getOldestPackedRun(sku);
    if (!run) throw new Error(`Ran out of packed ${sku} while filling ${hamperCode}`);
    const take = Math.min(need, run.remaining);
    await takePackedStock({ sku, runCode: run.runCode, qty: take, actor, reason: `hamper ${hamperCode}` });
    need -= take;
  }
}

/** Reverse part of what a hamper consumed for one SKU — credits bags back to
 *  the same runs it took from, for a quantity-correction edit. */
async function giveBackSku(sku: string, qty: number, hamperCode: string, actor: string | null) {
  const sql = getDb();
  const taken = (await sql`
    select run_code, -sum(qty)::int as taken
    from packed_stock
    where sku = ${sku} and qty < 0 and reason like ${`hamper ${hamperCode}%`}
    group by run_code
    having sum(qty) < 0
    order by run_code desc
  `) as { run_code: string; taken: number }[];
  let need = qty;
  for (const t of taken) {
    if (need <= 0) break;
    const give = Math.min(need, t.taken);
    await sql`
      insert into packed_stock (sku, run_code, qty, reason, actor)
      values (${sku}, ${t.run_code}, ${give}, ${`hamper ${hamperCode} qty adjusted`}, ${actor})
    `;
    need -= give;
  }
  if (need > 0) {
    throw new Error(`Can't reduce ${sku} by ${qty} — this batch only drew ${qty - need} of it`);
  }
}

export interface HamperEditInput {
  boxName?: string;
  clientRef?: string | null;
  itemsPerHamper?: number;
  quantity?: number;
}

/** Admin correction to a hamper batch already on file. Box name, client ref and
 *  items-per-hamper are plain fields. A quantity change draws more packed stock
 *  (FIFO, same as building fresh units) or credits stock back to the runs this
 *  batch originally took from — refused if there isn't enough of either to
 *  cover the change. */
export async function updateHamper(input: {
  hamperCode: string;
  edit: HamperEditInput;
  by?: string | null;
}): Promise<Hamper> {
  const current = await getHamper(input.hamperCode);
  if (!current) throw new Error(`Unknown hamper ${input.hamperCode}`);
  const { hamper, items } = current;
  const e = input.edit;
  if (e.quantity !== undefined && !(Number.isInteger(e.quantity) && e.quantity > 0)) {
    throw new Error("quantity must be a positive whole number");
  }
  if (e.itemsPerHamper !== undefined && !(Number.isInteger(e.itemsPerHamper) && e.itemsPerHamper > 0)) {
    throw new Error("itemsPerHamper must be a positive whole number");
  }

  if (e.quantity !== undefined && e.quantity !== hamper.quantity) {
    const packedItems = items.filter((i) => !i.is_addon && i.sku);
    if (packedItems.length === 0) throw new Error("This batch has no packed items to adjust stock for");
    const deltaUnits = e.quantity - hamper.quantity;
    for (const i of packedItems) {
      const deltaBags = i.qty_per_hamper * deltaUnits;
      if (deltaBags === 0) continue;
      if (deltaBags > 0) {
        const avail = (await getPackedStockBySku(i.sku!))[0]?.remaining ?? 0;
        if (avail < deltaBags) {
          throw new Error(`Not enough packed ${i.sku}: need ${deltaBags} more, have ${avail}`);
        }
        await consumeSku(i.sku!, deltaBags, input.hamperCode, input.by ?? null);
      } else {
        await giveBackSku(i.sku!, -deltaBags, input.hamperCode, input.by ?? null);
      }
    }
  }

  const sql = getDb();
  const rows = (await sql`
    update hampers
    set box_name = ${e.boxName ?? hamper.box_name},
        client_ref = ${e.clientRef !== undefined ? e.clientRef : hamper.client_ref},
        items_per_hamper = ${e.itemsPerHamper ?? hamper.items_per_hamper},
        quantity = ${e.quantity ?? hamper.quantity}
    where hamper_code = ${input.hamperCode}
    returning id, hamper_code, seq, box_name, box_preset_id, quantity, items_per_hamper,
      over_limit, over_limit_reason, status, client_ref, packed_by, created_at
  `) as Hamper[];
  const updated = rows[0];

  await audit({
    actor: input.by ?? null,
    action: "hamper.edited",
    entityType: "hamper",
    entityId: input.hamperCode,
    before: hamper,
    after: updated,
  });
  return updated;
}

/**
 * Create a hamper batch: N identical hampers from a box preset. Over the box's
 * item limit is allowed only with a reason. Checks stock up front so it never
 * half-consumes, then draws bags FIFO and submits the batch for QC.
 */
export async function createHamperBatch(input: {
  boxName: string;
  boxPresetId?: string | null;
  maxItems?: number | null;
  quantity: number;
  items: HamperItemInput[];
  clientRef?: string | null;
  overLimitReason?: string | null;
  packedBy?: string | null;
}): Promise<Hamper> {
  if (!(input.quantity > 0)) throw new Error("quantity must be positive");
  const packedItems = input.items.filter((i) => !i.isAddon && i.sku);
  if (packedItems.length === 0) throw new Error("Add at least one packed item");

  const itemsPerHamper = packedItems.reduce((a, i) => a + i.qtyPerHamper, 0);
  const overLimit = Boolean(input.maxItems && itemsPerHamper > input.maxItems);
  if (overLimit && !input.overLimitReason) {
    throw new Error(`Over the box limit of ${input.maxItems} items — a reason is required`);
  }

  // Up-front stock check so we never consume part of a batch and fail.
  const bySku = new Map<string, number>();
  for (const i of packedItems) bySku.set(i.sku!, (bySku.get(i.sku!) ?? 0) + i.qtyPerHamper * input.quantity);
  const available = await getPackedStockBySku();
  const avail = new Map(available.map((a) => [a.sku, a.remaining]));
  for (const [sku, need] of bySku) {
    if ((avail.get(sku) ?? 0) < need) {
      throw new Error(`Not enough packed ${sku}: need ${need}, have ${avail.get(sku) ?? 0}`);
    }
  }

  const sql = getDb();
  const seqRows = (await sql`select nextval('hamper_seq') as seq`) as { seq: string }[];
  const seq = Number(seqRows[0].seq);
  const hamperCode = `HMP-${String(seq).padStart(5, "0")}`;

  const rows = (await sql`
    insert into hampers (hamper_code, seq, box_name, box_preset_id, quantity,
      items_per_hamper, over_limit, over_limit_reason, client_ref, packed_by)
    values (${hamperCode}, ${seq}, ${input.boxName}, ${input.boxPresetId ?? null},
      ${input.quantity}, ${itemsPerHamper}, ${overLimit}, ${input.overLimitReason ?? null},
      ${input.clientRef ?? null}, ${input.packedBy ?? null})
    returning id, hamper_code, seq, box_name, box_preset_id, quantity, items_per_hamper,
      over_limit, over_limit_reason, status, client_ref, packed_by, created_at
  `) as Hamper[];

  for (const i of input.items) {
    await sql`
      insert into hamper_items (hamper_code, sku, label, qty_per_hamper, is_addon)
      values (${hamperCode}, ${i.sku ?? null}, ${i.label ?? null}, ${i.qtyPerHamper}, ${Boolean(i.isAddon)})
    `;
  }
  for (const [sku, need] of bySku) await consumeSku(sku, need, hamperCode, input.packedBy ?? null);

  await logEvent({
    type: EVENT_TYPES.HAMPER_SUBMITTED,
    module: "m5",
    actor: input.packedBy ?? null,
    entityType: "hamper",
    entityId: hamperCode,
    payload: { box: input.boxName, quantity: input.quantity },
  });
  return rows[0];
}

/** QC reviews a submitted batch: approve, or reject (whole batch or some units)
 *  back to the packer, with the admin alerted. */
export async function reviewHamper(input: {
  hamperCode: string;
  decision: "approve" | "reject";
  sampleSize?: number | null;
  contentsMatch?: boolean | null;
  photoUrl?: string | null;
  rejectScope?: "all" | "some" | null;
  rejectedUnits?: number | null;
  note?: string | null;
  reviewedBy?: string | null;
}): Promise<Hamper> {
  const current = await getHamper(input.hamperCode);
  if (!current) throw new Error(`Unknown hamper ${input.hamperCode}`);
  if (current.hamper.status !== "submitted") throw new Error("This batch is not awaiting QC");

  const status: HamperStatus = input.decision === "approve" ? "approved" : "rejected";
  const sql = getDb();
  await sql`
    insert into qc_reviews (hamper_code, decision, sample_size, contents_match, photo_url,
      reject_scope, rejected_units, note, reviewed_by)
    values (${input.hamperCode}, ${status === "approved" ? "approved" : "rejected"},
      ${input.sampleSize ?? null}, ${input.contentsMatch ?? null}, ${input.photoUrl ?? null},
      ${input.rejectScope ?? null}, ${input.rejectedUnits ?? null}, ${input.note ?? null},
      ${input.reviewedBy ?? null})
  `;
  const rows = (await sql`
    update hampers set status = ${status} where hamper_code = ${input.hamperCode}
    returning id, hamper_code, seq, box_name, box_preset_id, quantity, items_per_hamper,
      over_limit, over_limit_reason, status, client_ref, packed_by, created_at
  `) as Hamper[];

  const eventType = status === "approved" ? EVENT_TYPES.QC_APPROVED : EVENT_TYPES.QC_REJECTED;
  await logEvent({
    type: eventType,
    module: "m5",
    actor: input.reviewedBy ?? null,
    entityType: "hamper",
    entityId: input.hamperCode,
    payload: { scope: input.rejectScope ?? null, units: input.rejectedUnits ?? null },
  });
  await audit({
    actor: input.reviewedBy ?? null,
    action: eventType,
    entityType: "hamper",
    entityId: input.hamperCode,
    before: current.hamper,
    after: rows[0],
  });
  return rows[0];
}

/** Packer resubmits a rejected batch after rework. */
export async function resubmitHamper(hamperCode: string, by?: string | null): Promise<Hamper> {
  const current = await getHamper(hamperCode);
  if (!current) throw new Error(`Unknown hamper ${hamperCode}`);
  if (current.hamper.status !== "rejected") throw new Error("Only a rejected batch can be resubmitted");
  const sql = getDb();
  const rows = (await sql`
    update hampers set status = 'submitted' where hamper_code = ${hamperCode}
    returning id, hamper_code, seq, box_name, box_preset_id, quantity, items_per_hamper,
      over_limit, over_limit_reason, status, client_ref, packed_by, created_at
  `) as Hamper[];
  await logEvent({
    type: EVENT_TYPES.HAMPER_SUBMITTED,
    module: "m5",
    actor: by ?? null,
    entityType: "hamper",
    entityId: hamperCode,
    payload: { resubmitted: true },
  });
  return rows[0];
}
