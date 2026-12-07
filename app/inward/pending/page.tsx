import { Suspense } from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import PendingBatches from "@/components/PendingBatches";
import { ListSkeleton } from "@/components/Skeletons";
import { getCurrentUser, can } from "@/lib/session";
import { listBatches, type Batch } from "@/lib/batches";

export const dynamic = "force-dynamic";

export default async function PendingPage() {
  const user = await getCurrentUser();

  if (!can(user, "admin", "qc")) {
    return (
      <AppShell user={user}>
        <h1 className="text-2xl font-semibold tracking-tight">Arrival checks</h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">
          Admin or QC only. Ask one of them to check arrivals.
        </p>
      </AppShell>
    );
  }

  return (
    <AppShell user={user}>
      <div className="flex items-center gap-2 text-sm text-[var(--text-muted)]">
        <Link href="/inward" className="hover:text-[var(--accent)]">
          Inward
        </Link>
        <span>/</span>
        <span className="text-[var(--text-primary)]">Arrival checks</span>
      </div>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">Arrival checks</h1>
      <p className="mt-1 text-sm text-[var(--text-muted)]">
        Accept a lot to make it packable, hold it for a query, or reject it.
      </p>

      <div className="mt-5">
        <Suspense fallback={<ListSkeleton rows={4} />}>
          <PendingData />
        </Suspense>
      </div>
    </AppShell>
  );
}

async function PendingData() {
  let batches: Batch[] = [];
  try {
    const [pending, held] = await Promise.all([listBatches("pending"), listBatches("held")]);
    batches = [...pending, ...held];
  } catch {
    return (
      <div className="rounded-xl border border-[var(--warn)] bg-[var(--warn-soft-bg)] p-4 text-sm text-[var(--text-secondary)]">
        Database not connected.
      </div>
    );
  }
  return <PendingBatches batches={batches} />;
}
