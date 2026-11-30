import AppShell from "@/components/AppShell";
import DispatchForm from "@/components/DispatchForm";
import { getCurrentUser } from "@/lib/session";
import { getDispatchableHampers, listDispatches, type Dispatch } from "@/lib/dispatch";
import { getPackedStockBySku } from "@/lib/packedStock";

export const dynamic = "force-dynamic";

async function safe<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

export default async function DispatchPage() {
  const user = await getCurrentUser();
  if (user.role !== "admin") {
    return (
      <AppShell user={user}>
        <h1 className="text-2xl font-semibold tracking-tight">Dispatch</h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">Admin only.</p>
      </AppShell>
    );
  }

  const [hampers, stock, dispatches] = await Promise.all([
    safe(() => getDispatchableHampers(), []),
    safe(() => getPackedStockBySku(), []),
    safe(() => listDispatches(15), [] as Dispatch[]),
  ]);

  return (
    <AppShell user={user}>
      <h1 className="text-2xl font-semibold tracking-tight">Dispatch</h1>
      <p className="mt-1 text-sm text-[var(--text-muted)]">
        Log QC-approved hampers and loose cartons leaving the building. Cartons come
        off packed stock.
      </p>

      <div className="mt-5">
        <DispatchForm hampers={hampers} skus={stock.filter((s) => s.remaining > 0)} />
      </div>

      <section className="mt-6">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
          Recent dispatches
        </h2>
        {dispatches.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--text-muted)]">None yet.</p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {dispatches.map((d) => (
              <li key={d.dispatch_code} className="card flex items-center justify-between px-3 py-2 text-sm">
                <span className="min-w-0">
                  <span className="font-mono text-xs text-[var(--accent-soft-fg)]">{d.dispatch_code}</span>
                  {d.customer_ref && <span className="ml-2 text-[var(--text-secondary)]">{d.customer_ref}</span>}
                </span>
                <span className="ml-2 shrink-0 text-xs text-[var(--text-muted)]">
                  {d.courier || "—"}
                  {d.tracking_no ? ` · ${d.tracking_no}` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </AppShell>
  );
}
