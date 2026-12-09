// The A <-> B meeting point, fixed here in M0 so Track B is not blocked on Track A.
//
// Track A's packing module (M4) WRITES packed-bag stock as it finishes runs.
// Track B's hampers (M5) and dispatch (M6) TAKE from it. Both sides use only the
// functions below, so B can build against the seed data M0 ships and switch to
// real data when M4 lands — without either side touching the other's code.
//
// packed_stock is an append-only ledger: one row per movement. A positive qty is
// stock added by a packing run; a negative qty is stock taken by a hamper or a
// dispatch. Current stock for a SKU is the sum of its rows. We never UPDATE a row,
// so the full history stays traceable (PLAN.md trace search, M8).

import { getDb } from "./db";

export interface PackedRun {
  /** Run code on the carton, e.g. "PR07-00042-03". */
  runCode: string;
  /** SKU = flavour code + pack size, e.g. "PR07-57g". */
  sku: string;
  /** Bags still available from this run (added minus taken). */
  remaining: number;
  /** When the run was packed — FIFO orders by this. */
  packedAt: string;
}

/** M4 calls this when a packing run finishes: adds `qty` bags of `sku` to stock. */
export async function addPackedStock(input: {
  sku: string;
  runCode: string;
  qty: number;
  actor?: string | null;
  reason?: string;
}): Promise<void> {
  if (input.qty <= 0) throw new Error("addPackedStock: qty must be positive");
  const sql = getDb();
  await sql`
    insert into packed_stock (sku, run_code, qty, reason, actor)
    values (${input.sku}, ${input.runCode}, ${input.qty}, ${input.reason ?? "packed"}, ${input.actor ?? null})
  `;
}

/**
 * M5/M6 call this to consume `qty` bags from a specific run (usually the one
 * getOldestPackedRun returned, keeping soft FIFO). Throws if the run does not have
 * enough left, so stock can never go negative.
 */
export async function takePackedStock(input: {
  sku: string;
  runCode: string;
  qty: number;
  actor?: string | null;
  reason?: string;
}): Promise<void> {
  if (input.qty <= 0) throw new Error("takePackedStock: qty must be positive");
  const sql = getDb();
  const rows = (await sql`
    select coalesce(sum(qty), 0)::int as remaining
    from packed_stock
    where sku = ${input.sku} and run_code = ${input.runCode}
  `) as { remaining: number }[];
  const remaining = rows[0]?.remaining ?? 0;
  if (remaining < input.qty) {
    throw new Error(
      `takePackedStock: run ${input.runCode} has ${remaining} of ${input.sku}, cannot take ${input.qty}`,
    );
  }
  await sql`
    insert into packed_stock (sku, run_code, qty, reason, actor)
    values (${input.sku}, ${input.runCode}, ${-input.qty}, ${input.reason ?? "used"}, ${input.actor ?? null})
  `;
}

/**
 * Soft FIFO: the oldest packing run that still has stock of this SKU, so hampers
 * use up older cartons first. Returns null when nothing is left.
 */
export async function getOldestPackedRun(sku: string): Promise<PackedRun | null> {
  const sql = getDb();
  const rows = (await sql`
    select
      ps.run_code,
      ps.sku,
      sum(ps.qty)::int as remaining,
      min(ps.ts) as packed_at
    from packed_stock ps
    where ps.sku = ${sku}
    group by ps.run_code, ps.sku
    having sum(ps.qty) > 0
    order by min(ps.ts) asc
    limit 1
  `) as { run_code: string; sku: string; remaining: number; packed_at: string }[];
  if (rows.length === 0) return null;
  const r = rows[0];
  return { runCode: r.run_code, sku: r.sku, remaining: r.remaining, packedAt: r.packed_at };
}

/** Total bags available per SKU, for stock views (M8) and the pack/hamper screens. */
export async function getPackedStockBySku(
  sku?: string,
): Promise<{ sku: string; remaining: number }[]> {
  const sql = getDb();
  return (await sql`
    select sku, sum(qty)::int as remaining
    from packed_stock
    where (${sku ?? null}::text is null or sku = ${sku ?? null})
    group by sku
    having sum(qty) <> 0
    order by sku
  `) as { sku: string; remaining: number }[];
}
