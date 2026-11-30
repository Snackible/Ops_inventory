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
