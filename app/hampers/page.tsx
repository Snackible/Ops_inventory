import AppShell from "@/components/AppShell";
import HamperForm from "@/components/HamperForm";
import { getCurrentUser } from "@/lib/session";
import { getHamperConfig } from "@/lib/ratecard";
import { getPackedStockBySku } from "@/lib/packedStock";
import { listHampers, type Hamper } from "@/lib/hampers";

export const dynamic = "force-dynamic";

async function safe<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

const STATUS_STYLE: Record<string, string> = {
  submitted: "bg-[var(--warn-soft-bg)] text-[var(--warn)]",
  approved: "bg-[var(--ok-soft-bg)] text-[var(--ok)]",
  rejected: "bg-[var(--danger-soft-bg)] text-[var(--danger)]",
};

export default async function HampersPage() {
  const user = await getCurrentUser();
  const [config, stock, hampers] = await Promise.all([
    safe(() => getHamperConfig(), { boxes: [], addOns: [] }),
    safe(() => getPackedStockBySku(), []),
    safe(() => listHampers(undefined, 15), [] as Hamper[]),
  ]);

  return (
    <AppShell user={user}>
      <h1 className="text-2xl font-semibold tracking-tight">Hampers</h1>
      <p className="mt-1 text-sm text-[var(--text-muted)]">
        Build a batch of identical hampers from a box preset. Oldest cartons are
        used first; the batch then goes to QC.
      </p>

      <div className="mt-5">
        <HamperForm
          boxes={config.boxes.map((b) => ({ id: b.id, name: b.name, maxItems: b.maxItems }))}
          skus={stock.filter((s) => s.remaining > 0)}
          addOns={config.addOns.map((a) => ({ id: a.id, name: a.name }))}
        />
      </div>

      <section className="mt-6">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
          Recent batches
        </h2>
        {hampers.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--text-muted)]">None yet.</p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {hampers.map((h) => (
              <li key={h.hamper_code} className="card flex items-center justify-between px-3 py-2 text-sm">
                <span className="min-w-0">
                  <span className="font-mono text-xs text-[var(--accent-soft-fg)]">{h.hamper_code}</span>
                  <span className="ml-2 text-[var(--text-secondary)]">
                    {h.quantity} × {h.box_name}
                  </span>
                </span>
                <span
                  className={`ml-2 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                    STATUS_STYLE[h.status] ?? ""
                  }`}
                >
                  {h.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </AppShell>
  );
}
