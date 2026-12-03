import Link from "next/link";
import AppShell from "@/components/AppShell";
import InwardForm from "@/components/InwardForm";
import { getCurrentUser } from "@/lib/session";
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

const STATUS_STYLE: Record<string, string> = {
  pending: "bg-[var(--warn-soft-bg)] text-[var(--warn)]",
  accepted: "bg-[var(--ok-soft-bg)] text-[var(--ok)]",
  held: "bg-[var(--warn-soft-bg)] text-[var(--warn)]",
  rejected: "bg-[var(--danger-soft-bg)] text-[var(--danger)]",
};

export default async function InwardPage() {
  const user = await getCurrentUser();
  const [flavours, vendors, batches, poCards] = await Promise.all([
    safe(() => listFlavourCodes("confirmed"), []),
    safe(() => getVendors(), []),
    safe(() => listBatches(undefined, 15), [] as Batch[]),
    safe(() => getPOCards(), []),
  ]);
  const pendingCount = await safe(
    async () => (await listBatches("pending")).length,
    0,
  );

  return (
    <AppShell user={user}>
      <h1 className="text-2xl font-semibold tracking-tight">Inward</h1>
      <p className="mt-1 text-sm text-[var(--text-muted)]">
        Register a bulk lot. It gets a batch code and waits for the admin check
        before it can be packed.
      </p>

      {user.role === "admin" && (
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
        {batches.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--text-muted)]">None yet.</p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {batches.map((b) => (
              <li key={b.batch_code} className="card flex items-center justify-between px-3 py-2 text-sm">
                <span className="min-w-0">
                  <span className="font-mono text-xs text-[var(--accent-soft-fg)]">
                    {b.batch_code}
                  </span>
                  <span className="ml-2 text-[var(--text-secondary)]">{b.product_name}</span>
                </span>
                <span
                  className={`ml-2 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                    STATUS_STYLE[b.status] ?? ""
                  }`}
                >
                  {b.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </AppShell>
  );
}
