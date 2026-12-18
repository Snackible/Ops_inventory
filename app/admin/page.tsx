import { Suspense } from "react";
import AppShell from "@/components/AppShell";
import AdminDashboard from "@/components/AdminDashboard";
import { getCurrentUser } from "@/lib/session";
import {
  getAnalytics,
  getAnalyticsByItem,
  getAnalyticsByVendor,
  getAttention,
  getDailySeries,
  getStockHealth,
  getWastageAnalysis,
  type AnalyticsSummary,
  type AttentionSummary,
  type WastageSummary,
} from "@/lib/admin";

export const dynamic = "force-dynamic";

// The admin home: what needs attention, stock right now, then the selected
// period (inflow, packing, by item, by vendor). The heavier per-page reports
// (stock age, trace, alerts, daily output, edit) hang off "Deeper views".
// The shell renders instantly; the dashboard body streams behind a skeleton.

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}
function daysAgoStr(n: number) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const user = await getCurrentUser();
  if (user.role !== "admin") {
    return (
      <AppShell user={user}>
        <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">Admin only.</p>
      </AppShell>
    );
  }

  const sp = await searchParams;
  const from = sp.from || daysAgoStr(30);
  const to = sp.to || todayStr();

  return (
    <AppShell user={user}>
      <Suspense key={`${from}:${to}`} fallback={<DashboardSkeleton />}>
        <DashboardData from={from} to={to} />
      </Suspense>
    </AppShell>
  );
}

async function DashboardData({ from, to }: { from: string; to: string }) {
  let summary: AnalyticsSummary | null = null;
  let byItem: Awaited<ReturnType<typeof getAnalyticsByItem>> = [];
  let byVendor: Awaited<ReturnType<typeof getAnalyticsByVendor>> = [];
  let stock: Awaited<ReturnType<typeof getStockHealth>> | null = null;
  let attention: AttentionSummary | null = null;
  let wastage: WastageSummary | null = null;
  let series: Awaited<ReturnType<typeof getDailySeries>> = [];
  let dbReady = true;
  try {
    [summary, byItem, byVendor, stock, attention, wastage, series] = await Promise.all([
      getAnalytics(from, to),
      getAnalyticsByItem(from, to),
      getAnalyticsByVendor(from, to),
      getStockHealth(),
      getAttention(),
      getWastageAnalysis(from, to),
      getDailySeries(from, to),
    ]);
  } catch {
    dbReady = false;
  }

  return (
    <AdminDashboard
      from={from}
      to={to}
      dbReady={dbReady}
      summary={summary}
      byItem={byItem}
      byVendor={byVendor}
      wastage={wastage}
      stock={stock}
      attention={attention}
      series={series}
    />
  );
}

function DashboardSkeleton() {
  return (
    <>
      <div className="skeleton h-7 w-40" />
      <div className="skeleton mt-2 h-3 w-64 max-w-full" />
      <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="card p-3.5">
            <div className="flex items-center justify-between">
              <div className="skeleton h-2.5 w-16" />
              <div className="skeleton h-7 w-7 rounded-[9px]" />
            </div>
            <div className="skeleton mt-3 h-6 w-20" />
          </div>
        ))}
      </div>
      <div className="mt-7 grid gap-2.5 sm:grid-cols-2">
        {Array.from({ length: 2 }).map((_, i) => (
          <div key={i} className="card space-y-2 p-4">
            <div className="skeleton h-3 w-24" />
            <div className="skeleton h-3 w-full" />
            <div className="skeleton h-3 w-full" />
            <div className="skeleton h-3 w-2/3" />
          </div>
        ))}
      </div>
    </>
  );
}
