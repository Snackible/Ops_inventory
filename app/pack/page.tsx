import { Suspense } from "react";
import AppShell from "@/components/AppShell";
import PackForm from "@/components/PackForm";
import PackReturns from "@/components/PackReturns";
import { FormSkeleton, ListSkeleton } from "@/components/Skeletons";
import { getCurrentUser } from "@/lib/session";
import { getOpenBatches } from "@/lib/batches";
import { listPackingRuns, listCheckedOutRuns, type PackingRun } from "@/lib/packing";
import { listFlavourCodes } from "@/lib/flavourCodes";
import { presetsFor } from "@/lib/packSizePresets";

export const dynamic = "force-dynamic";

async function safe<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

export default async function PackPage() {
  const user = await getCurrentUser();

  return (
    <AppShell user={user}>
      <h1 className="text-2xl font-semibold tracking-tight">Packing</h1>
      <p className="mt-1 text-sm text-[var(--text-muted)]">
        Two steps: check bulk out of an accepted batch (oldest stock first), then
        return the leftover once it&apos;s packed.
      </p>

      <div className="mt-5">
        <Suspense fallback={<FormSkeleton />}>
          <PackWorkArea />
        </Suspense>
      </div>

      <section className="mt-6">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
          Recent completed runs
        </h2>
        <div className="mt-2">
          <Suspense fallback={<ListSkeleton rows={4} />}>
            <RecentRuns />
          </Suspense>
        </div>
      </section>
    </AppShell>
  );
}

async function PackWorkArea() {
  const [open, checkedOut, flavours] = await Promise.all([
    safe(() => getOpenBatches(), []),
    safe(() => listCheckedOutRuns(), []),
    safe(() => listFlavourCodes(), []),
  ]);
  const flavourName = new Map(flavours.map((f) => [f.code, f.name]));

  return (
    <>
      {checkedOut.length > 0 && (
        <section className="mb-5">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Awaiting return ({checkedOut.length})
          </h2>
          <div className="mt-2">
            <PackReturns
              runs={checkedOut.map((r) => ({
                run_code: r.run_code,
                flavour_code: r.flavour_code,
                fifo_skipped: r.fifo_skipped,
                fifo_reason: r.fifo_reason,
                packed_by: r.packed_by,
                created_at: r.created_at,
                sources: r.sources.map((s) => ({ batch_code: s.batch_code, role: s.role, input_kg: s.input_kg })),
                presets: presetsFor(flavourName.get(r.flavour_code) ?? ""),
              }))}
            />
          </div>
        </section>
      )}

      <section>
        <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
          Check out bulk
        </h2>
        <div className="mt-2">
          <PackForm
            batches={open.map((b) => ({
              batchCode: b.batchCode,
              flavourCode: b.flavourCode,
              productName: b.productName,
              vendorCode: b.vendorCode,
              arrivalDate: b.arrivalDate,
              remainingKg: b.remainingKg,
            }))}
          />
        </div>
      </section>
    </>
  );
}

async function RecentRuns() {
  const runs = await safe(() => listPackingRuns({ status: "completed", limit: 15 }), [] as PackingRun[]);
  if (runs.length === 0) {
    return <p className="text-sm text-[var(--text-muted)]">None yet.</p>;
  }
  return (
    <ul className="space-y-1.5">
      {runs.map((r) => (
        <li key={r.run_code} className="card flex items-center justify-between px-3 py-2 text-sm">
          <span className="min-w-0">
            <span className="font-mono text-xs text-[var(--accent-soft-fg)]">{r.run_code}</span>
            <span className="ml-2 text-[var(--text-secondary)]">
              {r.bags_filled} × {Math.round(Number(r.pack_size_g))} g
            </span>
          </span>
          <span className="ml-2 flex shrink-0 items-center gap-2 text-xs text-[var(--text-muted)]">
            {Number(r.loss_pct)}% loss
            {r.loss_flagged && (
              <span className="rounded-full bg-[var(--warn-soft-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--warn)]">
                loss
              </span>
            )}
            {r.fifo_skipped && (
              <span className="rounded-full bg-[var(--warn-soft-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--warn)]">
                FIFO
              </span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
