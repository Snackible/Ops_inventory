import { getDb } from "./db";
import { logEvent, EVENT_TYPES } from "./events";
import { getBatch, getBatchRemaining, getOldestOpenBatch, takeBatchStock, returnBatchStock } from "./batches";
import { addPackedStock } from "./packedStock";

// Packing runs: draw raw kg from accepted batches (M3), fill bags, weigh the
// leftover, flag loss over 1%, and write the packed bags to the shared packed_stock
// ledger (M0) so Track B's hampers/dispatch can take from it. M4 owns packing_runs
// and packing_run_sources; it does NOT own packed_stock (that is the M0 contract).
//
// Packing is two steps, matching the floor: checkout takes the bulk out of the
// batch(es) right away (status 'checked_out'; nothing about the output is known
// yet, so those columns are null); return weighs the leftover back in and records
// pack size + bags filled, completing the run (status 'completed'). Only the
// leftover comes back to the batch — the rest stays consumed.

export const LOSS_FLAG_PCT = 1; // alert above 1% loss (PLAN.md Packing)

export type PackingRunStatus = "checked_out" | "completed";

export interface PackingSourceInput {
  batchCode: string;
  /** "primary" (its batch code forms the run code; the dip for two-part runs),
   *  plus "dip" / "chips" / "component" for extra sources. Exactly one primary. */
  role: string;
  /** kg taken out of the batch at checkout. */
  inputKg: number;
}

export interface CheckoutPackingInput {
  sources: PackingSourceInput[];
  fifoReason?: string | null;
  packedBy?: string | null;
}

export interface ReturnPackingInput {
  runCode: string;
  packSizeG: number;
  bagsFilled: number;
  /** batchCode -> kg of that source's leftover weighed back in. Missing = 0. */
  leftovers: Record<string, number>;
  packedBy?: string | null;
}

export interface PackingRun {
  id: number;
  run_code: string;
  run_no: number;
  primary_batch_code: string;
  flavour_code: string;
  sku: string | null;
  pack_size_g: string | null;
  bags_filled: number | null;
  consumed_kg: string | null;
  packed_kg: string | null;
  leftover_kg: string | null;
  loss_kg: string | null;
  loss_pct: string | null;
  loss_flagged: boolean;
  fifo_skipped: boolean;
  fifo_reason: string | null;
  packed_by: string | null;
  status: PackingRunStatus;
  created_at: string;
  returned_at: string | null;
}

export interface PackingRunSource {
  run_code: string;
  batch_code: string;
  role: string;
  input_kg: string;
  leftover_kg: string;
  consumed_kg: string;
}

const pad2 = (n: number) => String(n).padStart(2, "0");
const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** Step 1: take bulk kg out of one or two accepted batches. Creates the run in
 *  'checked_out' status — pack size, bags and loss are unknown until return. */
export async function checkoutPacking(input: CheckoutPackingInput): Promise<PackingRun> {
  if (!input.sources || input.sources.length === 0) throw new Error("At least one source batch is required");
  for (const s of input.sources) {
    if (!(s.inputKg > 0)) throw new Error(`inputKg for ${s.batchCode} must be positive`);
  }

  const primary = input.sources.find((s) => s.role === "primary") ?? input.sources[0];
  const primaryBatch = await getBatch(primary.batchCode);
  if (!primaryBatch) throw new Error(`Unknown batch ${primary.batchCode}`);
  if (primaryBatch.status !== "accepted") {
    throw new Error(`Batch ${primary.batchCode} is ${primaryBatch.status}, not accepted`);
  }

  for (const s of input.sources) {
    const remaining = await getBatchRemaining(s.batchCode);
    if (remaining < s.inputKg) {
      throw new Error(`Batch ${s.batchCode} has ${remaining} kg, checkout needs ${s.inputKg} kg`);
    }
  }

  // Soft FIFO: warn + require a reason if this is not the oldest open batch.
  const oldest = await getOldestOpenBatch(primaryBatch.flavour_code);
  const fifoSkipped = Boolean(oldest && oldest.batchCode !== primaryBatch.batch_code);
  if (fifoSkipped && !input.fifoReason) {
    throw new Error(
      `${primaryBatch.batch_code} is not the oldest ${primaryBatch.flavour_code} batch (that is ${oldest!.batchCode}). A reason is required to skip FIFO.`,
    );
  }

  const sql = getDb();
  const noRows = (await sql`
    select coalesce(max(run_no), 0) + 1 as n
    from packing_runs where primary_batch_code = ${primaryBatch.batch_code}
  `) as { n: number }[];
  const runNo = Number(noRows[0].n);
  const runCode = `${primaryBatch.batch_code}-${pad2(runNo)}`;

  const runRows = (await sql`
    insert into packing_runs (
      run_code, run_no, primary_batch_code, flavour_code, status,
      fifo_skipped, fifo_reason, packed_by
    ) values (
      ${runCode}, ${runNo}, ${primaryBatch.batch_code}, ${primaryBatch.flavour_code},
      'checked_out', ${fifoSkipped}, ${input.fifoReason ?? null}, ${input.packedBy ?? null}
    )
    returning id, run_code, run_no, primary_batch_code, flavour_code, sku, pack_size_g,
      bags_filled, consumed_kg, packed_kg, leftover_kg, loss_kg, loss_pct,
      loss_flagged, fifo_skipped, fifo_reason, packed_by, status,
      created_at::text as created_at, returned_at::text as returned_at
  `) as PackingRun[];
  const run = runRows[0];

  // Take the full amount out now — only the leftover comes back at return.
  // consumed_kg starts equal to input_kg (worst case) and is corrected down then.
  for (const s of input.sources) {
    await sql`
      insert into packing_run_sources (run_code, batch_code, role, input_kg, leftover_kg, consumed_kg)
      values (${runCode}, ${s.batchCode}, ${s.role}, ${s.inputKg}, 0, ${s.inputKg})
    `;
    await takeBatchStock({
      batchCode: s.batchCode,
      qtyKg: s.inputKg,
      actor: input.packedBy ?? null,
      reason: `packing checkout ${runCode}`,
    });
  }

  await logEvent({
    type: EVENT_TYPES.PACKING_CHECKED_OUT,
    module: "m4",
    actor: input.packedBy ?? null,
    entityType: "run",
    entityId: runCode,
    payload: { sources: input.sources },
  });
  if (fifoSkipped) {
    await logEvent({
      type: EVENT_TYPES.PACKING_FIFO_SKIPPED,
      module: "m4",
      actor: input.packedBy ?? null,
      entityType: "run",
      entityId: runCode,
      payload: { chose: primaryBatch.batch_code, oldest: oldest?.batchCode, reason: input.fifoReason },
    });
  }

  return run;
}

/** Step 2: weigh the leftover back in, record pack size + bags filled, and
 *  complete the run — writes the packed bags to the shared stock ledger. */
export async function returnPacking(input: ReturnPackingInput): Promise<PackingRun> {
  if (!(input.packSizeG > 0)) throw new Error("packSizeG must be positive");
  if (!Number.isInteger(input.bagsFilled) || input.bagsFilled <= 0) {
    throw new Error("bagsFilled must be a positive whole number");
  }

  const sql = getDb();
  const run = (
    (await sql`
      select id, run_code, run_no, primary_batch_code, flavour_code, sku, pack_size_g,
        bags_filled, consumed_kg, packed_kg, leftover_kg, loss_kg, loss_pct,
        loss_flagged, fifo_skipped, fifo_reason, packed_by, status,
        created_at::text as created_at, returned_at::text as returned_at
      from packing_runs where run_code = ${input.runCode}
    `) as PackingRun[]
  )[0];
  if (!run) throw new Error(`Unknown packing run ${input.runCode}`);
  if (run.status !== "checked_out") throw new Error(`Run ${input.runCode} has already been returned`);

  const sources = (await sql`
    select run_code, batch_code, role, input_kg, leftover_kg, consumed_kg
    from packing_run_sources where run_code = ${input.runCode}
  `) as PackingRunSource[];

  const resolved = sources.map((s) => {
    const inputKg = Number(s.input_kg);
    const leftover = round3(input.leftovers[s.batch_code] ?? 0);
    if (leftover > inputKg) {
      throw new Error(`Leftover for ${s.batch_code} (${leftover} kg) exceeds what was taken (${inputKg} kg)`);
    }
    const consumed = round3(inputKg - leftover);
    return { ...s, leftoverKg: leftover, consumedKg: consumed };
  });

  const consumedTotal = round3(resolved.reduce((a, s) => a + s.consumedKg, 0));
  const leftoverTotal = round3(resolved.reduce((a, s) => a + s.leftoverKg, 0));
  if (consumedTotal <= 0) throw new Error("This run consumed no stock");
  const packedKg = round3((input.bagsFilled * input.packSizeG) / 1000);
  if (packedKg > consumedTotal) {
    throw new Error(`Packed weight (${packedKg} kg) exceeds consumed (${consumedTotal} kg) — check the numbers`);
  }
  const lossKg = round3(consumedTotal - packedKg);
  const lossPct = round3((lossKg / consumedTotal) * 100);
  const lossFlagged = lossPct > LOSS_FLAG_PCT;
  const sku = `${run.flavour_code}-${Math.round(input.packSizeG)}g`;

  const updatedRows = (await sql`
    update packing_runs
    set sku = ${sku}, pack_size_g = ${input.packSizeG}, bags_filled = ${input.bagsFilled},
        consumed_kg = ${consumedTotal}, packed_kg = ${packedKg}, leftover_kg = ${leftoverTotal},
        loss_kg = ${lossKg}, loss_pct = ${lossPct}, loss_flagged = ${lossFlagged},
        status = 'completed', returned_at = now()
    where run_code = ${input.runCode} and status = 'checked_out'
    returning id, run_code, run_no, primary_batch_code, flavour_code, sku, pack_size_g,
      bags_filled, consumed_kg, packed_kg, leftover_kg, loss_kg, loss_pct,
      loss_flagged, fifo_skipped, fifo_reason, packed_by, status,
      created_at::text as created_at, returned_at::text as returned_at
  `) as PackingRun[];
  if (updatedRows.length === 0) throw new Error(`Run ${input.runCode} has already been returned`);
  const updated = updatedRows[0];

  for (const s of resolved) {
    await sql`
      update packing_run_sources
      set leftover_kg = ${s.leftoverKg}, consumed_kg = ${s.consumedKg}
      where run_code = ${input.runCode} and batch_code = ${s.batch_code} and role = ${s.role}
    `;
    if (s.leftoverKg > 0) {
      await returnBatchStock({
        batchCode: s.batch_code,
        qtyKg: s.leftoverKg,
        actor: input.packedBy ?? null,
        reason: `packing return ${input.runCode}`,
      });
    }
  }

  await addPackedStock({
    sku,
    runCode: input.runCode,
    qty: input.bagsFilled,
    actor: input.packedBy ?? null,
  });

  await logEvent({
    type: EVENT_TYPES.PACKING_COMPLETED,
    module: "m4",
    actor: input.packedBy ?? null,
    entityType: "run",
    entityId: input.runCode,
    payload: { sku, bags: input.bagsFilled, lossPct },
  });
  if (lossFlagged) {
    await logEvent({
      type: EVENT_TYPES.PACKING_LOSS_FLAGGED,
      module: "m4",
      actor: input.packedBy ?? null,
      entityType: "run",
      entityId: input.runCode,
      payload: { lossPct, lossKg },
    });
  }

  return updated;
}

export async function getPackingRun(
  runCode: string,
): Promise<(PackingRun & { sources: PackingRunSource[] }) | null> {
  const sql = getDb();
  const run = (
    (await sql`
      select id, run_code, run_no, primary_batch_code, flavour_code, sku, pack_size_g,
        bags_filled, consumed_kg, packed_kg, leftover_kg, loss_kg, loss_pct,
        loss_flagged, fifo_skipped, fifo_reason, packed_by, status,
        created_at::text as created_at, returned_at::text as returned_at
      from packing_runs where run_code = ${runCode}
    `) as PackingRun[]
  )[0];
  if (!run) return null;
  const sources = (await sql`
    select run_code, batch_code, role, input_kg, leftover_kg, consumed_kg
    from packing_run_sources where run_code = ${runCode}
  `) as PackingRunSource[];
  return { ...run, sources };
}

export async function listPackingRuns(opts?: { status?: PackingRunStatus; limit?: number }): Promise<PackingRun[]> {
  const sql = getDb();
  const lim = Math.min(Math.max(opts?.limit ?? 50, 1), 500);
  return (await sql`
    select id, run_code, run_no, primary_batch_code, flavour_code, sku, pack_size_g,
      bags_filled, consumed_kg, packed_kg, leftover_kg, loss_kg, loss_pct,
      loss_flagged, fifo_skipped, fifo_reason, packed_by, status,
      created_at::text as created_at, returned_at::text as returned_at
    from packing_runs
    where (${opts?.status ?? null}::text is null or status = ${opts?.status ?? null})
    order by created_at desc
    limit ${lim}
  `) as PackingRun[];
}

/** Checked-out runs with their sources, oldest first — what the Pack page's
 *  "awaiting return" list shows. */
export async function listCheckedOutRuns(): Promise<(PackingRun & { sources: PackingRunSource[] })[]> {
  const sql = getDb();
  const runs = (await sql`
    select id, run_code, run_no, primary_batch_code, flavour_code, sku, pack_size_g,
      bags_filled, consumed_kg, packed_kg, leftover_kg, loss_kg, loss_pct,
      loss_flagged, fifo_skipped, fifo_reason, packed_by, status,
      created_at::text as created_at, returned_at::text as returned_at
    from packing_runs where status = 'checked_out'
    order by created_at asc
  `) as PackingRun[];
  if (runs.length === 0) return [];
  const codes = runs.map((r) => r.run_code);
  const sources = (await sql`
    select run_code, batch_code, role, input_kg, leftover_kg, consumed_kg
    from packing_run_sources where run_code = any(${codes})
  `) as PackingRunSource[];
  return runs.map((r) => ({ ...r, sources: sources.filter((s) => s.run_code === r.run_code) }));
}
