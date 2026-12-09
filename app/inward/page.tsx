import { Suspense } from "react";
import Link from "next/link";
import { Package } from "@phosphor-icons/react/ssr";
import AppShell from "@/components/AppShell";
import PageHeader from "@/components/PageHeader";
import InwardForm from "@/components/InwardForm";
import RecentLots from "@/components/RecentLots";
import { FormSkeleton, ListSkeleton, BannerSkeleton } from "@/components/Skeletons";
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

// The shell (header, nav, title) renders immediately; each data region streams in
// behind its own skeleton, so switching to Inward feels instant even before the
// vendor/PO data is ready. See lib/vendors + lib/poCards (local DB mirrors).
export default async function InwardPage() {
  const user = await getCurrentUser();

  return (
    <AppShell user={user}>
      <PageHeader
        title="Inward"
        description="Register a bulk lot. It gets a batch code and waits for the admin check before it can be packed."
        tone="blue"
        Icon={Package}
      />

      {can(user, "admin", "qc") && (
        <div className="mt-4">
          <Suspense fallback={<BannerSkeleton />}>
            <PendingChecksLink />
          </Suspense>
        </div>
      )}

      <div className="mt-5">
        <Suspense fallback={<FormSkeleton />}>
          <InwardFormData />
        </Suspense>
      </div>

      <section className="mt-6">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
          Recent lots
        </h2>
        <div className="mt-2">
          <Suspense fallback={<ListSkeleton rows={4} />}>
            <RecentLotsData canDelete={user.role === "admin"} />
          </Suspense>
        </div>
      </section>
    </AppShell>
  );
}

async function PendingChecksLink() {
  const pendingCount = await safe(async () => (await listBatches("pending")).length, 0);
  return (
    <Link
      href="/inward/pending"
      className={`flex items-center justify-between rounded-xl border px-4 py-3 transition hover:opacity-90 ${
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
  );
}

async function InwardFormData() {
  const [flavours, vendors, poCards] = await Promise.all([
    safe(() => listFlavourCodes("confirmed"), []),
    safe(() => getVendors(), []),
    safe(() => getPOCards(), []),
  ]);
  return (
    <InwardForm
      flavours={flavours.map((f) => ({ code: f.code, name: f.name, category: f.category }))}
      vendors={vendors.map((v) => ({ code: v.code, name: v.name, products: v.products }))}
      poCards={poCards}
      poCardsConfigured={isPOCardConfigured}
    />
  );
}

async function RecentLotsData({ canDelete }: { canDelete: boolean }) {
  const batches = await safe(() => listBatches(undefined, 15), [] as Batch[]);
  return <RecentLots batches={batches} canDelete={canDelete} />;
}
