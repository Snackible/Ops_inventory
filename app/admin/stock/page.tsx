import Link from "next/link";
import AppShell from "@/components/AppShell";
import { getCurrentUser } from "@/lib/session";
import { getStockOverview } from "@/lib/admin";

export const dynamic = "force-dynamic";

export default async function StockPage() {
  const user = await getCurrentUser();
  if (user.role !== "admin") {
    return (
      <AppShell user={user}>
        <p className="text-sm text-[var(--text-muted)]">Admin only.</p>
      </AppShell>
    );
  }

  let raw: Awaited<ReturnType<typeof getStockOverview>>["raw"] = [];
  let packed: Awaited<ReturnType<typeof getStockOverview>>["packed"] = [];
  let dbReady = true;
  try {
    ({ raw, packed } = await getStockOverview());
  } catch {
    dbReady = false;
  }

  return (
    <AppShell user={user}>
      <div className="text-sm text-[var(--text-muted)]">
        <Link href="/admin" className="hover:text-[var(--accent)]">
          Admin
        </Link>{" "}
        / Stock &amp; batch age
      </div>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">Stock &amp; batch age</h1>

      {!dbReady ? (
        <p className="mt-4 text-sm text-[var(--text-muted)]">Database not connected.</p>
      ) : (
        <>
          <section className="mt-5">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              Raw bulk (oldest first)
            </h2>
            {raw.length === 0 ? (
              <p className="mt-2 text-sm text-[var(--text-muted)]">No accepted stock.</p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {raw.map((b) => (
                  <li key={b.batch_code} className="card flex items-center justify-between px-3 py-2 text-sm">
                    <span className="min-w-0">
                      <span className="font-mono text-xs text-[var(--accent-soft-fg)]">{b.batch_code}</span>
                      <span className="ml-2 text-[var(--text-secondary)]">{b.product_name}</span>
                    </span>
                    <span className="ml-2 flex shrink-0 items-center gap-2 text-xs text-[var(--text-muted)]">
                      {b.remaining_kg} kg
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          b.age_days > 30
                            ? "bg-[var(--warn-soft-bg)] text-[var(--warn)]"
                            : "bg-[var(--panel-border)] text-[var(--text-muted)]"
                        }`}
                      >
                        {b.age_days}d
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="mt-6">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              Packed bags by SKU
            </h2>
            {packed.length === 0 ? (
              <p className="mt-2 text-sm text-[var(--text-muted)]">No packed stock.</p>
            ) : (
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                {packed.map((p) => (
                  <div key={p.sku} className="card flex items-center justify-between px-3 py-2 text-sm">
                    <span className="font-mono text-xs text-[var(--accent-soft-fg)]">{p.sku}</span>
                    <span className="text-[var(--text-secondary)]">{p.remaining}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </AppShell>
  );
}
