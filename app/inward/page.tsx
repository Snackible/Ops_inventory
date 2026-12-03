import Link from "next/link";
import AppShell from "@/components/AppShell";
import InwardForm from "@/components/InwardForm";
import RecentLots from "@/components/RecentLots";
import { getCurrentUser, can } from "@/lib/session";
import { listFlavourCodes } from "@/lib/flavourCodes";
import { getVendors } from "@/lib/vendors";
import { listBatches, type Batch } from "@/lib/batches";
import { getPOCards, isPOCardConfigured } from "@/lib/poCards";

export const dynamic = "force-dynamic";

async function safe<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

export default async function InwardPage() {
  const user = await getCurrentUser();
  const [flavours, vendors, batches, poCards, pendingCount] = await Promise.all([
    safe(() => listFlavourCodes("confirmed"), []),
    safe(() => getVendors(), []),
    safe(() => listBatches(undefined, 15), [] as Batch[]),
    safe(() => getPOCards(), []),
    safe(async () => (await listBatches("pending")).length, 0),
  ]);

  return (
    <AppShell user={user}>
      <h1 className="text-2xl font-semibold tracking-tight">Inward</h1>
      <p className="mt-1 text-sm text-[var(--text-muted)]">
        Register a bulk lot. It gets a batch code and waits for the admin check
        before it can be packed.
      </p>

      {can(user, "admin", "qc") && (
        <Link
          href="/inward/pending"
          className={`mt-4 flex items-center justify-between rounded-xl border px-4 py-3 transition hover:opacity-90 ${
            pendingCount
              ? "border-[var(--warn)] bg-[var(--warn-soft-bg)] text-[var(--warn)]"
              : "border-[var(--panel-border)] bg-[var(--panel-bg)] text-[var(--text-secondary)]"
          }`}
        >
          <span className="text-sm font-semibold">
            {pendingCount
              ? `${pendingCount} lot${pendingCount === 1 ? "" : "s"} awaiting arrival check`
              : "Arrival checks — nothing waiting"}
          </span>
          <span aria-hidden className="text-lg leading-none">
            →
          </span>
        </Link>
      )}

      <div className="mt-5">
        <InwardForm
          flavours={flavours.map((f) => ({ code: f.code, name: f.name, category: f.category }))}
          vendors={vendors.map((v) => ({ code: v.code, name: v.name, products: v.products }))}
          poCards={poCards}
          poCardsConfigured={isPOCardConfigured}
        />
      </div>

      <section className="mt-6">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
          Recent lots
        </h2>
        <RecentLots batches={batches} canDelete={user.role === "admin"} />
      </section>
    </AppShell>
  );
}
