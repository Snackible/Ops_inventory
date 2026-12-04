import Link from "next/link";
import AppShell from "@/components/AppShell";
import { getCurrentUser } from "@/lib/session";
import {
  getAnalytics,
  getAnalyticsByItem,
  getAnalyticsByVendor,
  getLiveInventory,
  type AnalyticsSummary,
} from "@/lib/admin";

export const dynamic = "force-dynamic";

// The admin home: analytics for a date range, broken down by item and vendor —
// not a grid of module links. Stock/trace/alerts/daily-output still exist as
// their own pages (linked below, small) for the cases a breakdown table doesn't
// cover; the Activity log is the detailed, filterable record of everything.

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
  let dbReady = true;
  try {
    [summary, byItem, byVendor, live] = await Promise.all([
      getAnalytics(from, to),
      getAnalyticsByItem(from, to),
      getAnalyticsByVendor(from, to),
      getLiveInventory(),
    ]);
  } catch {
    dbReady = false;
  }

  const field =
    "rounded-lg border border-[var(--input-border)] bg-[var(--input-bg)] px-2.5 py-1.5 text-xs";

  return (
    <AppShell user={user}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">Live inventory, plus analytics by item and by vendor.</p>
        </div>
        <Link
          href="/admin/logs"
          className="rounded-lg bg-[var(--accent)] px-3 py-2 text-xs font-medium text-[var(--accent-fg)]"
        >
          Activity log →
        </Link>
      </div>

      {dbReady && (live.byItem.length > 0 || live.bySku.length > 0) && (
        <section className="mt-5">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Live inventory — right now
          </h2>
          <div className="mt-2 grid gap-4 sm:grid-cols-2">
            <div className="overflow-x-auto rounded-xl border border-[var(--panel-border)]">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[var(--panel-bg)] text-left text-xs text-[var(--text-muted)]">
                    <th className="px-3 py-2 font-medium">Item</th>
                    <th className="px-3 py-2 text-right font-medium">Raw bulk</th>
                    <th className="px-3 py-2 text-right font-medium">In process</th>
                  </tr>
                </thead>
                <tbody>
                  {live.byItem.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-3 py-2 text-xs text-[var(--text-muted)]">
                        No raw or in-process stock.
                      </td>
                    </tr>
                  ) : (
                    live.byItem.map((r) => (
                      <tr key={r.flavourCode} className="border-t border-[var(--panel-border)]">
                        <td className="px-3 py-2">
                          <span className="font-mono text-xs text-[var(--accent-soft-fg)]">{r.flavourCode}</span>
                          <span className="ml-2 text-[var(--text-secondary)]">{r.productName}</span>
                        </td>
                        <td className="px-3 py-2 text-right">{r.rawKg.toFixed(1)} kg</td>
                        <td className="px-3 py-2 text-right">
                          {r.wipKg > 0 ? (
                            <span className="font-medium text-[var(--warn)]">{r.wipKg.toFixed(1)} kg</span>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="overflow-x-auto rounded-xl border border-[var(--panel-border)]">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[var(--panel-bg)] text-left text-xs text-[var(--text-muted)]">
                    <th className="px-3 py-2 font-medium">Packed SKU</th>
                    <th className="px-3 py-2 text-right font-medium">Bags on hand</th>
                  </tr>
                </thead>
                <tbody>
                  {live.bySku.length === 0 ? (
                    <tr>
                      <td colSpan={2} className="px-3 py-2 text-xs text-[var(--text-muted)]">
                        No packed stock.
                      </td>
                    </tr>
                  ) : (
                    live.bySku.map((p) => (
                      <tr key={p.sku} className="border-t border-[var(--panel-border)]">
                        <td className="px-3 py-2 font-mono text-xs text-[var(--accent-soft-fg)]">{p.sku}</td>
                        <td className="px-3 py-2 text-right font-medium">{p.remaining}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
          <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
            &quot;In process&quot; is bulk checked out for packing that hasn&apos;t been returned yet — not idle,
            not lost, just on the floor.
          </p>
        </section>
      )}

      <form method="get" className="mt-6 flex flex-wrap items-end gap-2">
        {[
          { label: "7 days", from: daysAgoStr(7), to: todayStr() },
          { label: "30 days", from: daysAgoStr(30), to: todayStr() },
          { label: "90 days", from: daysAgoStr(90), to: todayStr() },
        ].map((p) => (
          <Link
            key={p.label}
            href={`/admin?from=${p.from}&to=${p.to}`}
            className={`rounded-full px-2.5 py-1.5 text-xs ${
              from === p.from && to === p.to
                ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                : "bg-[var(--panel-border)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            }`}
          >
            {p.label}
          </Link>
        ))}
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-medium text-[var(--text-muted)]">From</span>
          <input type="date" name="from" defaultValue={from} max={to} className={field} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-medium text-[var(--text-muted)]">To</span>
          <input type="date" name="to" defaultValue={to} max={todayStr()} className={field} />
        </label>
        <button className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-fg)]">
          Apply
        </button>
      </form>

      {!dbReady ? (
        <p className="mt-4 text-sm text-[var(--text-muted)]">Database not connected.</p>
      ) : (
        <>
          {summary && (
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {[
                { label: "Lots registered", value: summary.inward.registered, unit: `${summary.inward.kgReceived.toFixed(0)} kg` },
                { label: "Lots accepted", value: summary.inward.accepted, unit: `${summary.inward.held} held · ${summary.inward.rejected} rejected` },
                { label: "Packing runs", value: summary.packing.runs, unit: `${summary.packing.bagsFilled} bags filled` },
                { label: "Dispatches", value: summary.dispatch.count, unit: "logged" },
              ].map((m) => (
                <div key={m.label} className="card p-3.5">
                  <div className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                    {m.label}
                  </div>
                  <div className="mt-1 text-xl font-semibold tracking-tight">{m.value}</div>
                  <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">{m.unit}</div>
                </div>
              ))}
            </div>
          )}

          <section className="mt-6">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">By item</h2>
            {byItem.length === 0 ? (
              <p className="mt-2 text-sm text-[var(--text-muted)]">No activity in this range.</p>
            ) : (
              <div className="mt-2 overflow-x-auto rounded-xl border border-[var(--panel-border)]">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-[var(--panel-bg)] text-left text-xs text-[var(--text-muted)]">
                      <th className="px-3 py-2 font-medium">Item</th>
                      <th className="px-3 py-2 text-right font-medium">Lots</th>
                      <th className="px-3 py-2 text-right font-medium">Kg received</th>
                      <th className="px-3 py-2 text-right font-medium">Accepted</th>
                      <th className="px-3 py-2 text-right font-medium">Runs</th>
                      <th className="px-3 py-2 text-right font-medium">Bags</th>
                    </tr>
                  </thead>
                  <tbody>
                    {byItem.map((r) => (
                      <tr key={r.flavourCode} className="border-t border-[var(--panel-border)]">
                        <td className="px-3 py-2">
                          <span className="font-mono text-xs text-[var(--accent-soft-fg)]">{r.flavourCode}</span>
                          <span className="ml-2 text-[var(--text-secondary)]">{r.productName}</span>
                        </td>
                        <td className="px-3 py-2 text-right">{r.lotsRegistered}</td>
                        <td className="px-3 py-2 text-right">{r.kgReceived.toFixed(0)}</td>
                        <td className="px-3 py-2 text-right">{r.lotsAccepted}</td>
                        <td className="px-3 py-2 text-right">{r.packingRuns || "—"}</td>
                        <td className="px-3 py-2 text-right font-medium">{r.bagsFilled || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="mt-6">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">By vendor</h2>
            {byVendor.length === 0 ? (
              <p className="mt-2 text-sm text-[var(--text-muted)]">No activity in this range.</p>
            ) : (
              <div className="mt-2 overflow-x-auto rounded-xl border border-[var(--panel-border)]">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-[var(--panel-bg)] text-left text-xs text-[var(--text-muted)]">
                      <th className="px-3 py-2 font-medium">Vendor</th>
                      <th className="px-3 py-2 text-right font-medium">Lots</th>
                      <th className="px-3 py-2 text-right font-medium">Kg received</th>
                      <th className="px-3 py-2 text-right font-medium">Accepted</th>
                      <th className="px-3 py-2 text-right font-medium">Held</th>
                      <th className="px-3 py-2 text-right font-medium">Rejected</th>
                    </tr>
                  </thead>
                  <tbody>
                    {byVendor.map((r) => (
                      <tr key={r.vendorCode} className="border-t border-[var(--panel-border)]">
                        <td className="px-3 py-2 font-mono text-xs text-[var(--accent-soft-fg)]">{r.vendorCode}</td>
                        <td className="px-3 py-2 text-right">{r.lotsRegistered}</td>
                        <td className="px-3 py-2 text-right">{r.kgReceived.toFixed(0)}</td>
                        <td className="px-3 py-2 text-right">{r.lotsAccepted}</td>
                        <td className="px-3 py-2 text-right">{r.lotsHeld || "—"}</td>
                        <td
                          className={`px-3 py-2 text-right ${r.lotsRejected > 0 ? "font-medium text-[var(--danger)]" : ""}`}
                        >
                          {r.lotsRejected || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      <p className="mt-8 text-xs text-[var(--text-muted)]">
        More:{" "}
        <Link href="/admin/stock" className="hover:text-[var(--accent)]">
          Stock &amp; batch age
        </Link>{" "}
        ·{" "}
        <Link href="/admin/trace" className="hover:text-[var(--accent)]">
          Trace search
        </Link>{" "}
        ·{" "}
        <Link href="/admin/alerts" className="hover:text-[var(--accent)]">
          Alerts &amp; flags
        </Link>{" "}
        ·{" "}
        <Link href="/admin/output" className="hover:text-[var(--accent)]">
          Daily output
        </Link>
      </p>
    </AppShell>
  );
}
