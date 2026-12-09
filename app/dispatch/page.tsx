import { Suspense } from "react";
import { Truck } from "@phosphor-icons/react/ssr";
import AppShell from "@/components/AppShell";
import PageHeader from "@/components/PageHeader";
import DispatchForm from "@/components/DispatchForm";
import OverviewPanel from "@/components/OverviewPanel";
import { FormSkeleton, ListSkeleton } from "@/components/Skeletons";
import { can, getCurrentUser } from "@/lib/session";
import {
  getDispatchableHampers,
  listDispatches,
  getDispatchDaily,
  getDispatchChannelCounts,
  DISPATCH_CHANNELS,
  type Dispatch,
} from "@/lib/dispatch";
import { getPackedStockBySku } from "@/lib/packedStock";
import { getDeliveryOrders } from "@/lib/deliveryOrders";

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
  if (!can(user, "operator", "admin")) {
    return (
      <AppShell user={user}>
        <h1 className="text-2xl font-semibold tracking-tight">Dispatch</h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">Operator or admin only.</p>
      </AppShell>
    );
  }

  return (
    <AppShell user={user}>
      <PageHeader
        title="Dispatch"
        description="Log QC-approved hampers and loose cartons leaving the building. Cartons come off packed stock."
        tone="indigo"
        Icon={Truck}
      />

      <div className="mt-5">
        <Suspense fallback={<div className="skeleton h-56 rounded-[14px]" />}>
          <DispatchOverview />
        </Suspense>
      </div>

      <div className="mt-5">
        <Suspense fallback={<FormSkeleton />}>
          <DispatchFormData />
        </Suspense>
      </div>

      <section className="mt-6">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
          Recent dispatches
        </h2>
        <div className="mt-2">
          <Suspense fallback={<ListSkeleton rows={4} />}>
            <RecentDispatches />
          </Suspense>
        </div>
      </section>
    </AppShell>
  );
}

const CHANNEL_TONE: Record<string, "indigo" | "violet" | "teal" | "accent"> = {
  b2b: "indigo",
  ecom: "violet",
  gtmt: "teal",
  other: "accent",
};

async function DispatchOverview() {
  const [daily, channels] = await Promise.all([
    safe(() => getDispatchDaily(14), []),
    safe(() => getDispatchChannelCounts(7), []),
  ]);
  const last7 = daily.slice(-7);
  const count7 = last7.reduce((s, d) => s + d.count, 0);
  const channelMap = new Map(channels.map((c) => [c.channel, c.n]));

  return (
    <OverviewPanel
      iconName="Truck"
      tone="indigo"
      title="Dispatch"
      subtitle="Last 7 days"
      hero={{ label: "Dispatches", value: count7, unit: "logged" }}
      stats={DISPATCH_CHANNELS.map((c) => ({
        label: c.label,
        value: channelMap.get(c.value) ?? 0,
        tone: CHANNEL_TONE[c.value],
      }))}
      series={daily.map((d) => ({ day: d.day, value: d.count }))}
      seriesLabel="Dispatches per day"
      seriesTotal={`${daily.reduce((s, d) => s + d.count, 0)} over 14 days`}
      emptyLabel="No dispatches in the last 14 days."
    />
  );
}

async function DispatchFormData() {
  const [hampers, stock, orders] = await Promise.all([
    safe(() => getDispatchableHampers(), []),
    safe(() => getPackedStockBySku(), []),
    safe(() => getDeliveryOrders(), []),
  ]);
  return (
    <DispatchForm
      hampers={hampers}
      skus={stock.filter((s) => s.remaining > 0)}
      orders={orders}
    />
  );
}

async function RecentDispatches() {
  const dispatches = await safe(() => listDispatches(15), [] as Dispatch[]);
  if (dispatches.length === 0) {
    return <p className="text-sm text-[var(--text-muted)]">None yet.</p>;
  }
  return (
    <ul className="space-y-1.5">
      {dispatches.map((d) => (
        <li key={d.dispatch_code} className="card flex items-center gap-2.5 px-3 py-2 text-sm">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] bg-[var(--c-indigo-soft)] text-[var(--c-indigo)]">
            <Truck size={14} weight="duotone" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="font-mono text-xs text-[var(--accent-soft-fg)]">{d.dispatch_code}</span>
            <span className="ml-2 text-[10px] font-semibold uppercase text-[var(--text-muted)]">{d.channel}</span>
            {d.customer_ref && <span className="ml-2 text-[var(--text-secondary)]">{d.customer_ref}</span>}
          </span>
          <span className="ml-2 shrink-0 text-xs text-[var(--text-muted)]">
            {d.courier || "—"}
            {d.tracking_no ? ` · ${d.tracking_no}` : ""}
          </span>
        </li>
      ))}
    </ul>
  );
}
