import AppShell from "@/components/AppShell";
import PackForm from "@/components/PackForm";
import { getCurrentUser } from "@/lib/session";
import { getOpenBatches } from "@/lib/batches";
import { listPackingRuns, type PackingRun } from "@/lib/packing";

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
  const [open, runs] = await Promise.all([
    safe(() => getOpenBatches(), []),
    safe(() => listPackingRuns(15), [] as PackingRun[]),
  ]);

  return (
    <AppShell user={user}>
      <h1 className="text-2xl font-semibold tracking-tight">Packing</h1>
      <p className="mt-1 text-sm text-[var(--text-muted)]">
        Fill bags from an accepted batch. Oldest stock first; weigh the leftover.
      </p>

      <div className="mt-5">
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

      <section className="mt-6">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
          Recent runs
        </h2>
        {runs.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--text-muted)]">None yet.</p>
        ) : (
          <ul className="mt-2 space-y-1.5">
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
        )}
      </section>
    </AppShell>
  );
}
