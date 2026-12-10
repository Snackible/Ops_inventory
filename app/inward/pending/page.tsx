import { Suspense } from "react";
import Link from "next/link";
import { ClipboardText } from "@phosphor-icons/react/ssr";
import AppShell from "@/components/AppShell";
import PageHeader from "@/components/PageHeader";
import PillTabs from "@/components/PillTabs";
import PendingBatches from "@/components/PendingBatches";
import DecidedBatches from "@/components/DecidedBatches";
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
      <PageHeader
        title="Arrival checks"
        description="Accept a lot to make it packable, hold it for a query, or reject it."
        tone="warn"
        Icon={ClipboardText}
        eyebrow={
          <div className="mb-0.5 flex items-center gap-2 text-sm text-[var(--text-muted)]">
            <Link href="/inward" className="hover:text-[var(--accent)]">
              Inward
            </Link>
            <span>/</span>
            <span className="text-[var(--text-primary)]">Arrival checks</span>
          </div>
        }
      />

      <div className="mt-5">
        <PillTabs
          tabs={[
            {
              key: "pending",
              label: "To check",
              content: (
                <Suspense fallback={<ListSkeleton rows={4} />}>
                  <PendingData />
                </Suspense>
              ),
            },
            {
              key: "history",
              label: "Previously decided",
              content: (
                <Suspense fallback={<ListSkeleton rows={4} />}>
                  <HistoryData />
                </Suspense>
              ),
            },
          ]}
        />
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

async function HistoryData() {
  let batches: Batch[] = [];
  try {
    const [accepted, rejected] = await Promise.all([listBatches("accepted", 50), listBatches("rejected", 50)]);
    batches = [...accepted, ...rejected].sort((a, b) => (a.decided_at ?? "").localeCompare(b.decided_at ?? "") * -1);
  } catch {
    return (
      <div className="rounded-xl border border-[var(--warn)] bg-[var(--warn-soft-bg)] p-4 text-sm text-[var(--text-secondary)]">
        Database not connected.
      </div>
    );
  }
  return <DecidedBatches batches={batches} />;
}
