import AppShell from "@/components/AppShell";
import AdminDashboard from "@/components/AdminDashboard";
import { getCurrentUser } from "@/lib/session";
import {
  getAnalytics,
  getAnalyticsByItem,
  getAnalyticsByVendor,
  getLiveInventory,
  getWastageAnalysis,
  type AnalyticsSummary,
  type WastageSummary,
} from "@/lib/admin";

export const dynamic = "force-dynamic";

// The admin home: a live dashboard — KPIs, wastage analysis, stock on hand, and
// breakdowns by item and vendor, all for a date range. The heavier per-page
// reports (stock age, trace, alerts, daily output, edit) hang off "Deeper views".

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

  let summary: AnalyticsSummary | null = null;
  let byItem: Awaited<ReturnType<typeof getAnalyticsByItem>> = [];
  let byVendor: Awaited<ReturnType<typeof getAnalyticsByVendor>> = [];
  let live: Awaited<ReturnType<typeof getLiveInventory>> = { byItem: [], bySku: [] };
  let wastage: WastageSummary | null = null;
  let dbReady = true;
  try {
    [summary, byItem, byVendor, live, wastage] = await Promise.all([
      getAnalytics(from, to),
      getAnalyticsByItem(from, to),
      getAnalyticsByVendor(from, to),
      getLiveInventory(),
      getWastageAnalysis(from, to),
    ]);
  } catch {
    dbReady = false;
  }

  return (
    <AppShell user={user}>
      <AdminDashboard
        from={from}
        to={to}
        dbReady={dbReady}
        summary={summary}
        byItem={byItem}
        byVendor={byVendor}
        wastage={wastage}
        live={live}
      />
    </AppShell>
  );
}
