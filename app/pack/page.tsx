import { Suspense } from "react";
import { Cube } from "@phosphor-icons/react/ssr";
import AppShell from "@/components/AppShell";
import PageHeader from "@/components/PageHeader";
import PackForm from "@/components/PackForm";
import PackReturns from "@/components/PackReturns";
import OverviewPanel from "@/components/OverviewPanel";
import { FormSkeleton, ListSkeleton } from "@/components/Skeletons";
import { getCurrentUser } from "@/lib/session";
import { getOpenBatches } from "@/lib/batches";
import { listPackingRuns, listCheckedOutRuns, getPackingDaily, type PackingRun } from "@/lib/packing";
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
      <PageHeader
        title="Packing"
        description="Two steps: check bulk out of an accepted batch (oldest stock first), then return the leftover once it's packed."
        tone="violet"
        Icon={Cube}
      />

      <div className="mt-5">
        <Suspense fallback={<div className="skeleton h-56 rounded-[14px]" />}>
          <PackOverview />
        </Suspense>
      </div>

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

async function PackOverview() {
  const daily = await safe(() => getPackingDaily(14), []);
  const last7 = daily.slice(-7);
  const bags7 = last7.reduce((s, d) => s + d.bags, 0);
  const runs7 = last7.reduce((s, d) => s + d.runs, 0);
  const lossKg7 = last7.reduce((s, d) => s + d.lossKg, 0);
  const consumedKg7 = last7.reduce((s, d) => s + d.consumedKg, 0);
  const avgLoss7 = consumedKg7 > 0 ? (lossKg7 / consumedKg7) * 100 : 0;

  return (
    <OverviewPanel
      iconName="Cube"
      tone="violet"
      title="Output"
      subtitle="Last 7 days"
      hero={{ label: "Bags filled", value: bags7, unit: `${runs7} runs completed` }}
      stats={[
        {
          label: "Avg loss",
          value: avgLoss7,
          decimals: 1,
          suffix: "%",
          tone: avgLoss7 >= 1 ? "warn" : "ok",
        },
      ]}
      series={daily.map((d) => ({ day: d.day, value: d.bags }))}
      seriesLabel="Bags filled per day"
      seriesTotal={`${daily.reduce((s, d) => s + d.bags, 0).toLocaleString()} bags over 14 days`}
      emptyLabel="No completed runs in the last 14 days."
    />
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
        <li key={r.run_code} className="card flex items-center gap-2.5 px-3 py-2 text-sm">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] bg-[var(--c-violet-soft)] text-[var(--c-violet)]">
            <Cube size={14} weight="duotone" />
          </span>
          <span className="min-w-0 flex-1">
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
