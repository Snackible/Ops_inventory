import { getDb } from "./db";
import { logEvent, EVENT_TYPES } from "./events";
import { getBatch, getBatchRemaining, getOldestOpenBatch, takeBatchStock } from "./batches";
import { addPackedStock } from "./packedStock";

// Packing runs: draw raw kg from accepted batches (M3), fill bags, weigh the
// leftover, flag loss over 1%, and write the packed bags to the shared packed_stock
// ledger (M0) so Track B's hampers/dispatch can take from it. M4 owns packing_runs
// and packing_run_sources; it does NOT own packed_stock (that is the M0 contract).

export const LOSS_FLAG_PCT = 1; // alert above 1% loss (PLAN.md Packing)

export interface PackingSourceInput {
  batchCode: string;
  /** "primary" (its batch code forms the run code; the dip for two-part runs),
   *  plus "dip" / "chips" / "component" for extra sources. Exactly one primary. */
  role: string;
  /** kg taken out of the batch for this run. */
  inputKg: number;
  /** kg returned to the batch afterwards. consumed = input - leftover. */
  leftoverKg?: number;
}

export interface CreatePackingRunInput {
  sources: PackingSourceInput[];
  packSizeG: number;
  bagsFilled: number;
  fifoReason?: string | null;
  packedBy?: string | null;
}

export interface PackingRun {
  id: number;
  run_code: string;
  run_no: number;
  primary_batch_code: string;
  flavour_code: string;
  sku: string;
  pack_size_g: string;
  bags_filled: number;
  consumed_kg: string;
  packed_kg: string;
  leftover_kg: string;
  loss_kg: string;
  loss_pct: string;
  loss_flagged: boolean;
  fifo_skipped: boolean;
  fifo_reason: string | null;
  packed_by: string | null;
  created_at: string;
}

const pad2 = (n: number) => String(n).padStart(2, "0");
const round3 = (n: number) => Math.round(n * 1000) / 1000;

export async function createPackingRun(input: CreatePackingRunInput): Promise<PackingRun> {
  if (!input.sources || input.sources.length === 0) throw new Error("At least one source batch is required");
  if (!(input.packSizeG > 0)) throw new Error("packSizeG must be positive");
  if (!Number.isInteger(input.bagsFilled) || input.bagsFilled <= 0) {
    throw new Error("bagsFilled must be a positive whole number");
  }

  const primary = input.sources.find((s) => s.role === "primary") ?? input.sources[0];
  const primaryBatch = await getBatch(primary.batchCode);
  if (!primaryBatch) throw new Error(`Unknown batch ${primary.batchCode}`);
  if (primaryBatch.status !== "accepted") {
    throw new Error(`Batch ${primary.batchCode} is ${primaryBatch.status}, not accepted`);
  }

  // Per-source consumed kg, with a remaining-stock check up front.
  const sources = input.sources.map((s) => {
    const leftover = s.leftoverKg ?? 0;
    const consumed = round3(s.inputKg - leftover);
    if (consumed < 0) throw new Error(`Leftover exceeds input for batch ${s.batchCode}`);
    return { ...s, leftoverKg: leftover, consumedKg: consumed };
  });
  for (const s of sources) {
    const remaining = await getBatchRemaining(s.batchCode);
    if (remaining < s.consumedKg) {
      throw new Error(`Batch ${s.batchCode} has ${remaining} kg, run needs ${s.consumedKg} kg`);
    }
  }

  const consumedTotal = round3(sources.reduce((a, s) => a + s.consumedKg, 0));
  const leftoverTotal = round3(sources.reduce((a, s) => a + s.leftoverKg, 0));
  if (consumedTotal <= 0) throw new Error("This run consumed no stock");
  const packedKg = round3((input.bagsFilled * input.packSizeG) / 1000);
  if (packedKg > consumedTotal) {
    throw new Error(`Packed weight (${packedKg} kg) exceeds consumed (${consumedTotal} kg) — check the numbers`);
  }
  const lossKg = round3(consumedTotal - packedKg);
  const lossPct = round3((lossKg / consumedTotal) * 100);
  const lossFlagged = lossPct > LOSS_FLAG_PCT;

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
  const sku = `${primaryBatch.flavour_code}-${Math.round(input.packSizeG)}g`;

  const runRows = (await sql`
    insert into packing_runs (
      run_code, run_no, primary_batch_code, flavour_code, sku, pack_size_g,
      bags_filled, consumed_kg, packed_kg, leftover_kg, loss_kg, loss_pct,
      loss_flagged, fifo_skipped, fifo_reason, packed_by
    ) values (
      ${runCode}, ${runNo}, ${primaryBatch.batch_code}, ${primaryBatch.flavour_code},
      ${sku}, ${input.packSizeG}, ${input.bagsFilled}, ${consumedTotal}, ${packedKg},
      ${leftoverTotal}, ${lossKg}, ${lossPct}, ${lossFlagged}, ${fifoSkipped},
      ${input.fifoReason ?? null}, ${input.packedBy ?? null}
    )
    returning id, run_code, run_no, primary_batch_code, flavour_code, sku, pack_size_g,
      bags_filled, consumed_kg, packed_kg, leftover_kg, loss_kg, loss_pct,
      loss_flagged, fifo_skipped, fifo_reason, packed_by, created_at
  `) as PackingRun[];
  const run = runRows[0];

  for (const s of sources) {
    await sql`
      insert into packing_run_sources (run_code, batch_code, role, input_kg, leftover_kg, consumed_kg)
      values (${runCode}, ${s.batchCode}, ${s.role}, ${s.inputKg}, ${s.leftoverKg}, ${s.consumedKg})
    `;
    if (s.consumedKg > 0) {
      await takeBatchStock({
        batchCode: s.batchCode,
        qtyKg: s.consumedKg,
        actor: input.packedBy ?? null,
        reason: `packing ${runCode}`,
      });
    }
  }

  // The output: bags of this SKU into the shared packed-stock ledger.
  await addPackedStock({
    sku,
    runCode,
    qty: input.bagsFilled,
    actor: input.packedBy ?? null,
  });

  await logEvent({
    type: EVENT_TYPES.PACKING_COMPLETED,
    module: "m4",
    actor: input.packedBy ?? null,
    entityType: "run",
    entityId: runCode,
    payload: { sku, bags: input.bagsFilled, lossPct },
  });
  if (lossFlagged) {
    await logEvent({
      type: EVENT_TYPES.PACKING_LOSS_FLAGGED,
      module: "m4",
      actor: input.packedBy ?? null,
      entityType: "run",
      entityId: runCode,
      payload: { lossPct, lossKg },
    });
  }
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

export async function listPackingRuns(limit = 50): Promise<PackingRun[]> {
  const sql = getDb();
  const lim = Math.min(Math.max(limit, 1), 500);
  return (await sql`
    select id, run_code, run_no, primary_batch_code, flavour_code, sku, pack_size_g,
      bags_filled, consumed_kg, packed_kg, leftover_kg, loss_kg, loss_pct,
      loss_flagged, fifo_skipped, fifo_reason, packed_by, created_at
    from packing_runs
    order by created_at desc
    limit ${lim}
  `) as PackingRun[];
}
