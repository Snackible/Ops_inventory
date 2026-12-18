// Manual stock corrections — the one place inventory can be nudged by hand
// instead of flowing through inward/packing/dispatch. Kept auditable on
// purpose (date + mandatory reason + actor on every line, and every write
// still rides the same ledgers everything else uses) so it can't quietly
// become a way to make numbers say whatever's convenient.

import { isTestMode } from "./testMode";
import { getDb } from "./db";
import { addPackedStock } from "./packedStock";
import { getFlavourCode } from "./flavourCodes";
import { audit } from "./audit";

export type ManualEntryKind = "packed" | "raw";

export interface ManualInventoryLine {
  kind: ManualEntryKind;
  /** Required for kind "packed" — the SKU to credit. */
  sku?: string | null;
  /** Required for kind "raw" — the flavour this bulk stock belongs to. */
  flavourCode?: string | null;
  /** Required for kind "raw" — shown on the synthetic batch and in reports. */
  productName?: string | null;
  qty: number;
}

export interface ManualInventoryEntry {
  id: number;
  created_at: string;
  entry_date: string;
  kind: ManualEntryKind;
  sku: string | null;
  flavour_code: string | null;
  product_name: string | null;
  qty: string;
  reason: string;
  actor: string | null;
  ref_code: string | null;
  voided_at: string | null;
  voided_by: string | null;
}

const COLUMNS = `id, created_at::text as created_at, entry_date::text as entry_date, kind, sku,
  flavour_code, product_name, qty, reason, actor, ref_code,
  voided_at::text as voided_at, voided_by`;

/** Add one or more manual lines in a single batch-style submission — every
 *  line shares the entry date and reason, like an RTO case's batch lines. */
export async function addManualInventoryEntries(input: {
  entryDate: string;
  reason: string;
  lines: ManualInventoryLine[];
  actor?: string | null;
}): Promise<ManualInventoryEntry[]> {
  if (!input.entryDate) throw new Error("A date is required");
  if (!input.reason?.trim()) throw new Error("A reason is required");
  if (input.lines.length === 0) throw new Error("Add at least one line");

  const sql = getDb();
  const results: ManualInventoryEntry[] = [];

  for (const line of input.lines) {
    if (!(line.qty > 0)) throw new Error("Each line's quantity must be positive");

    let refCode: string;
    if (line.kind === "packed") {
      if (!line.sku) throw new Error("SKU is required for a packed line");
      refCode = `MANUAL-${input.entryDate}-${Date.now()}-${Math.round(Math.random() * 1e4)}`;
      await addPackedStock({
        sku: line.sku,
        runCode: refCode,
        qty: line.qty,
        actor: input.actor ?? null,
        reason: "manual_entry",
      });
    } else {
      // Raw bulk. We create an accepted batch directly rather than going through
      // registerBatch/decideBatch: those build a vendor-numbered batch code (no
      // vendor here) and fire an "arrival pending" notification, neither of which
      // fits a manual correction. The flavour FK must still be satisfied, so the
      // code has to already exist — caught here with a clear message, not a raw
      // FK error. Code format MAN-NNNNN keeps these visibly distinct from real
      // vendor lots.
      if (!line.flavourCode) throw new Error("Flavour code is required for a raw-stock line");
      const flavour = await getFlavourCode(line.flavourCode);
      if (!flavour) throw new Error(`Unknown flavour code "${line.flavourCode}" — add it under Master first`);
      const seqRows = (await sql`select nextval('batch_seq') as seq`) as { seq: string }[];
      const seq = Number(seqRows[0].seq);
      refCode = `MAN-${String(seq).padStart(5, "0")}`;
      await sql`
        insert into batches (batch_code, seq, flavour_code, product_name, vendor_code,
          quantity_kg, arrival_date, status, registered_by, decided_by, decided_at, decision_note, is_test)
        values (${refCode}, ${seq}, ${flavour.code}, ${line.productName || flavour.name},
          'MANUAL', ${line.qty}, ${input.entryDate}, 'accepted', ${input.actor ?? null},
          ${input.actor ?? null}, now(), ${input.reason.trim()}, ${await isTestMode()})
      `;
      await sql`
        insert into batch_stock (batch_code, qty_kg, reason, actor)
        values (${refCode}, ${line.qty}, 'manual_entry', ${input.actor ?? null})
      `;
    }

    const rows = (await sql`
      insert into manual_inventory_entries (entry_date, kind, sku, flavour_code, product_name, qty, reason, actor, ref_code)
      values (${input.entryDate}, ${line.kind}, ${line.sku ?? null}, ${line.flavourCode ?? null},
        ${line.productName ?? null}, ${line.qty}, ${input.reason.trim()}, ${input.actor ?? null}, ${refCode})
      returning ${sql.unsafe(COLUMNS)}
    `) as ManualInventoryEntry[];
    results.push(rows[0]);
  }

  await audit({
    actor: input.actor ?? null,
    action: "inventory.manual_entry",
    entityType: "manual_inventory",
    entityId: null,
    before: null,
    after: { entryDate: input.entryDate, reason: input.reason, lines: input.lines },
  });

  return results;
}

export async function listManualInventoryEntries(limit = 50): Promise<ManualInventoryEntry[]> {
  const sql = getDb();
  const lim = Math.min(Math.max(limit, 1), 500);
  return (await sql`
    select ${sql.unsafe(COLUMNS)}
    from manual_inventory_entries
    order by created_at desc
    limit ${lim}
  `) as ManualInventoryEntry[];
}

/** Entries created within [from, to] (inclusive, by created_at) — for the EOD digest. */
export async function getManualInventoryEntriesBetween(from: string, to: string): Promise<ManualInventoryEntry[]> {
  const sql = getDb();
  return (await sql`
    select ${sql.unsafe(COLUMNS)}
    from manual_inventory_entries
    where created_at >= ${from}::timestamptz and created_at <= ${to}::timestamptz
    order by created_at asc
  `) as ManualInventoryEntry[];
}

/** Reverse a manual entry that hasn't been consumed/built on yet — an
 *  append-only counter-entry, not a history rewrite (same rule packed_stock
 *  and batch_stock already follow). Packed stock can always be reversed with
 *  a negative ledger row; a raw-stock (batch) line can only be voided while
 *  nothing has been packed from it yet. */
export async function voidManualInventoryEntry(input: { id: number; by?: string | null }): Promise<void> {
  const sql = getDb();
  const rows = (await sql`select ${sql.unsafe(COLUMNS)} from manual_inventory_entries where id = ${input.id}`) as ManualInventoryEntry[];
  const entry = rows[0];
  if (!entry) throw new Error("Manual entry not found");
  if (entry.voided_at) throw new Error("Already voided");

  if (entry.kind === "packed") {
    // A void is a negative counter-row against the same run_code. But FIFO
    // (getOldestPackedRun) may have already handed these bags to a hamper or
    // dispatch, so check this run still holds the full amount — otherwise the
    // void would push the run (and possibly the SKU) negative.
    const remainingRows = (await sql`
      select coalesce(sum(qty), 0)::int as remaining
      from packed_stock where sku = ${entry.sku} and run_code = ${entry.ref_code}
    `) as { remaining: number }[];
    if ((remainingRows[0]?.remaining ?? 0) < Number(entry.qty)) {
      throw new Error("These bags have already been used — can't be voided");
    }
    await sql`
      insert into packed_stock (sku, run_code, qty, reason, actor)
      values (${entry.sku}, ${entry.ref_code}, ${-Number(entry.qty)}, 'manual_entry_void', ${input.by ?? null})
    `;
  } else {
    const used = (await sql`
      select 1 from packing_run_sources where batch_code = ${entry.ref_code}
      union all
      select 1 from packing_runs where primary_batch_code = ${entry.ref_code}
      limit 1
    `) as unknown[];
    if (used.length > 0) {
      throw new Error("This raw stock has already been drawn on for packing — can't be voided");
    }
    await sql`
      insert into batch_stock (batch_code, qty_kg, reason, actor)
      values (${entry.ref_code}, ${-Number(entry.qty)}, 'manual_void', ${input.by ?? null})
    `;
  }

  await sql`
    update manual_inventory_entries set voided_at = now(), voided_by = ${input.by ?? null}
    where id = ${input.id}
  `;
  await audit({
    actor: input.by ?? null,
    action: "inventory.manual_entry_voided",
    entityType: "manual_inventory",
    entityId: String(input.id),
    before: entry,
    after: null,
  });
}
