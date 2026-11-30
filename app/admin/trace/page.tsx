import Link from "next/link";
import AppShell from "@/components/AppShell";
import { getCurrentUser } from "@/lib/session";
import { traceSearch, type TraceResult } from "@/lib/admin";

export const dynamic = "force-dynamic";

export default async function TracePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const user = await getCurrentUser();
  if (user.role !== "admin") {
    return (
      <AppShell user={user}>
        <p className="text-sm text-[var(--text-muted)]">Admin only.</p>
      </AppShell>
    );
  }

  const { q } = await searchParams;
  let result: TraceResult | null = null;
  let dbReady = true;
  if (q) {
    try {
      result = await traceSearch(q);
    } catch {
      dbReady = false;
    }
  }

  return (
    <AppShell user={user}>
      <div className="text-sm text-[var(--text-muted)]">
        <Link href="/admin" className="hover:text-[var(--accent)]">
          Admin
        </Link>{" "}
        / Trace search
      </div>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">Trace search</h1>
      <p className="mt-1 text-sm text-[var(--text-muted)]">
        Enter a batch code, run code, or packed SKU to follow it back to the vendor.
      </p>

      <form method="get" className="mt-4 flex gap-2">
        <input
          name="q"
          defaultValue={q ?? ""}
          placeholder="PR07-00042 · PR07-00042-03 · PR07-57g"
          className="flex-1 rounded-lg border border-[var(--input-border)] bg-[var(--input-bg)] px-3 py-2 text-sm"
        />
        <button className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)]">
          Trace
        </button>
      </form>

      {!dbReady && <p className="mt-4 text-sm text-[var(--text-muted)]">Database not connected.</p>}

      {result && dbReady && (
        <div className="mt-5">
          {!result.found ? (
            <p className="text-sm text-[var(--text-muted)]">
              Nothing found for <span className="font-mono">{result.query}</span>.
            </p>
          ) : (
            <>
              <p className="text-xs text-[var(--text-muted)]">
                Matched as a {result.kind}.
              </p>

              <h2 className="mt-3 text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Source batch{result.batches.length === 1 ? "" : "es"} → vendor
              </h2>
              <ul className="mt-2 space-y-1.5">
                {result.batches.map((b) => (
                  <li key={b.batch_code} className="card px-3 py-2 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs text-[var(--accent-soft-fg)]">{b.batch_code}</span>
                      <span className="text-xs text-[var(--text-muted)]">vendor {b.vendor_code}</span>
                    </div>
                    <div className="text-[var(--text-secondary)]">{b.product_name}</div>
                    <div className="text-xs text-[var(--text-muted)]">
                      arrived {b.arrival_date}
                      {b.best_before && ` · best before ${b.best_before}`}
                      {b.registered_by && ` · in by ${b.registered_by}`} · {b.status}
                    </div>
                  </li>
                ))}
              </ul>

              <h2 className="mt-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Packing runs
              </h2>
              {result.runs.length === 0 ? (
                <p className="mt-2 text-sm text-[var(--text-muted)]">None.</p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {result.runs.map((r) => (
                    <li key={r.run_code} className="card flex items-center justify-between px-3 py-2 text-sm">
                      <span>
                        <span className="font-mono text-xs text-[var(--accent-soft-fg)]">{r.run_code}</span>
                        <span className="ml-2 text-[var(--text-muted)]">{r.sku}</span>
                      </span>
                      <span className="text-xs text-[var(--text-muted)]">
                        {r.bags_filled} bags{r.packed_by && ` · ${r.packed_by}`}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              <p className="mt-4 text-xs text-[var(--text-muted)]">{result.note}</p>
            </>
          )}
        </div>
      )}
    </AppShell>
  );
}
