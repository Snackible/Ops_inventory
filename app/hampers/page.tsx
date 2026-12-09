import { Suspense } from "react";
import { Gift } from "@phosphor-icons/react/ssr";
import AppShell from "@/components/AppShell";
import PageHeader from "@/components/PageHeader";
import HamperForm from "@/components/HamperForm";
import { FormSkeleton, ListSkeleton } from "@/components/Skeletons";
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

  return (
    <AppShell user={user}>
      <PageHeader
        title="Hampers"
        description="Build a batch of identical hampers from a box preset. Oldest cartons are used first; the batch then goes to QC."
        tone="rose"
        Icon={Gift}
      />

      <div className="mt-5">
        <Suspense fallback={<FormSkeleton />}>
          <HamperFormData />
        </Suspense>
      </div>

      <section className="mt-6">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
          Recent batches
        </h2>
        <div className="mt-2">
          <Suspense fallback={<ListSkeleton rows={4} />}>
            <RecentHampers />
          </Suspense>
        </div>
      </section>
    </AppShell>
  );
}

async function HamperFormData() {
  const [config, stock] = await Promise.all([
    safe(() => getHamperConfig(), { boxes: [], addOns: [] }),
    safe(() => getPackedStockBySku(), []),
  ]);
  return (
    <HamperForm
      boxes={config.boxes.map((b) => ({ id: b.id, name: b.name, maxItems: b.maxItems }))}
      skus={stock.filter((s) => s.remaining > 0)}
      addOns={config.addOns.map((a) => ({ id: a.id, name: a.name }))}
    />
  );
}

async function RecentHampers() {
  const hampers = await safe(() => listHampers(undefined, 15), [] as Hamper[]);
  if (hampers.length === 0) {
    return <p className="text-sm text-[var(--text-muted)]">None yet.</p>;
  }
  return (
    <ul className="space-y-1.5">
      {hampers.map((h) => (
        <li key={h.hamper_code} className="card flex items-center gap-2.5 px-3 py-2 text-sm">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] bg-[var(--c-rose-soft)] text-[var(--c-rose)]">
            <Gift size={14} weight="duotone" />
          </span>
          <span className="min-w-0 flex-1">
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
  );
}
