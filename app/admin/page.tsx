import Link from "next/link";
import AppShell from "@/components/AppShell";
import { getCurrentUser } from "@/lib/session";
import { getStockOverview, getAlerts } from "@/lib/admin";

export const dynamic = "force-dynamic";

async function safe<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

export default async function AdminPage() {
  const user = await getCurrentUser();
  if (user.role !== "admin") {
    return (
      <AppShell user={user}>
        <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">Admin only.</p>
      </AppShell>
    );
  }

  const [stock, alerts] = await Promise.all([
    safe(() => getStockOverview(), { raw: [], packed: [] }),
    safe(() => getAlerts(10), { flags: [], pendingArrivals: 0 }),
  ]);

  const views = [
    {
      href: "/admin/stock",
      title: "Stock & batch age",
      value: `${stock.raw.length} open batches · ${stock.packed.length} packed SKUs`,
    },
    {
      href: "/admin/trace",
      title: "Trace search",
      value: "Complaint → run → batch → vendor",
    },
    {
      href: "/admin/alerts",
      title: "Alerts & flags",
      value: `${alerts.flags.length} flags · ${alerts.pendingArrivals} pending arrivals`,
    },
    {
      href: "/admin/output",
      title: "Daily output",
      value: "Registered, accepted, packed per day",
    },
    {
      href: "/admin/logs",
      title: "Activity log",
      value: "Every event, end to end — filter by date & type",
    },
  ];

  return (
    <AppShell user={user}>
      <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
      <p className="mt-1 text-sm text-[var(--text-muted)]">
        The four day-one views over everything the floor records.
      </p>
      <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {views.map((v) => (
          <Link key={v.href} href={v.href} className="card block p-4 hover:border-[var(--accent)]">
            <div className="font-medium">{v.title}</div>
            <div className="mt-1 text-xs text-[var(--text-muted)]">{v.value}</div>
          </Link>
        ))}
      </div>
    </AppShell>
  );
}
