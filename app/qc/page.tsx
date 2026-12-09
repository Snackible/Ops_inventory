import { Suspense } from "react";
import { SealCheck } from "@phosphor-icons/react/ssr";
import AppShell from "@/components/AppShell";
import PageHeader from "@/components/PageHeader";
import QcQueue from "@/components/QcQueue";
import OverviewPanel from "@/components/OverviewPanel";
import { ListSkeleton } from "@/components/Skeletons";
import { getCurrentUser } from "@/lib/session";
import { listHampers, getQcDaily, type Hamper } from "@/lib/hampers";

export const dynamic = "force-dynamic";

async function safe<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

export default async function QcPage() {
  const user = await getCurrentUser();
  if (user.role !== "qc" && user.role !== "admin") {
    return (
      <AppShell user={user}>
        <h1 className="text-2xl font-semibold tracking-tight">QC</h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">QC or admin only.</p>
      </AppShell>
    );
  }

  return (
    <AppShell user={user}>
      <PageHeader
        title="QC queue"
        description="Check a sample from each batch, confirm the contents match, then approve or reject back to the packer."
        tone="ok"
        Icon={SealCheck}
      />
      <div className="mt-5">
        <Suspense fallback={<div className="skeleton h-56 rounded-[14px]" />}>
          <QcOverview />
        </Suspense>
      </div>
      <div className="mt-5">
        <Suspense fallback={<ListSkeleton rows={4} />}>
          <QcQueueData />
        </Suspense>
      </div>
    </AppShell>
  );
}

async function QcOverview() {
  const [hampers, daily] = await Promise.all([
    safe(() => listHampers("submitted"), [] as Hamper[]),
    safe(() => getQcDaily(14), []),
  ]);
  const last7 = daily.slice(-7);
  const approved7 = last7.reduce((s, d) => s + d.approved, 0);
  const rejected7 = last7.reduce((s, d) => s + d.rejected, 0);
  const passRate7 = approved7 + rejected7 > 0 ? (approved7 / (approved7 + rejected7)) * 100 : null;

  return (
    <OverviewPanel
      iconName="SealCheck"
      tone="ok"
      title="QC"
      subtitle="Last 7 days"
      hero={{ label: "In queue now", value: hampers.length, unit: "hampers awaiting review" }}
      stats={[
        { label: "Approved", value: approved7, tone: "ok" },
        { label: "Rejected", value: rejected7, tone: rejected7 > 0 ? "danger" : "ok" },
        {
          label: "Pass rate",
          value: passRate7 ?? 0,
          suffix: "%",
          text: passRate7 === null ? "—" : undefined,
          tone: passRate7 !== null && passRate7 < 90 ? "warn" : "ok",
        },
      ]}
      series={daily.map((d) => ({ day: d.day, value: d.approved + d.rejected }))}
      seriesLabel="Decisions per day"
      seriesTotal={`${daily.reduce((s, d) => s + d.approved + d.rejected, 0)} over 14 days`}
      emptyLabel="No QC decisions in the last 14 days."
    />
  );
}

async function QcQueueData() {
  let hampers: Hamper[] = [];
  let dbReady = true;
  try {
    hampers = await listHampers("submitted");
  } catch {
    dbReady = false;
  }
  if (!dbReady) {
    return <p className="text-sm text-[var(--text-muted)]">Database not connected.</p>;
  }
  return <QcQueue hampers={hampers} />;
}
