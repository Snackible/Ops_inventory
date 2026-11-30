import Link from "next/link";
import AppShell from "@/components/AppShell";
import { getCurrentUser } from "@/lib/session";
import { getAlerts } from "@/lib/admin";

export const dynamic = "force-dynamic";

const LABEL: Record<string, string> = {
  "packing.loss_flagged": "Loss over 1%",
  "packing.fifo_skipped": "FIFO skipped",
  "inward.rejected": "Lot rejected",
  "inward.held": "Lot held",
  "qc.rejected": "QC rejected",
};

export default async function AlertsPage() {
  const user = await getCurrentUser();
  if (user.role !== "admin") {
    return (
      <AppShell user={user}>
        <p className="text-sm text-[var(--text-muted)]">Admin only.</p>
      </AppShell>
    );
  }

  let flags: Awaited<ReturnType<typeof getAlerts>>["flags"] = [];
  let pendingArrivals = 0;
  let dbReady = true;
  try {
    ({ flags, pendingArrivals } = await getAlerts());
  } catch {
    dbReady = false;
  }

  return (
    <AppShell user={user}>
      <div className="text-sm text-[var(--text-muted)]">
        <Link href="/admin" className="hover:text-[var(--accent)]">
          Admin
        </Link>{" "}
        / Alerts &amp; flags
      </div>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">Alerts &amp; flags</h1>

      {!dbReady ? (
        <p className="mt-4 text-sm text-[var(--text-muted)]">Database not connected.</p>
      ) : (
        <>
          {pendingArrivals > 0 && (
            <Link
              href="/inward/pending"
              className="mt-4 block rounded-xl border border-[var(--warn)] bg-[var(--warn-soft-bg)] px-4 py-3 text-sm text-[var(--text-secondary)]"
            >
              <strong className="text-[var(--warn)]">{pendingArrivals}</strong> lot
              {pendingArrivals === 1 ? "" : "s"} awaiting an arrival check →
            </Link>
          )}

          <ul className="mt-4 space-y-1.5">
            {flags.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">No flags. All clear.</p>
            ) : (
              flags.map((f) => (
                <li key={f.id} className="card px-3 py-2 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">{LABEL[f.type] ?? f.type}</span>
                    <time className="text-xs text-[var(--text-muted)]">
                      {new Date(f.ts).toLocaleString()}
                    </time>
                  </div>
                  <div className="text-xs text-[var(--text-muted)]">
                    {f.entity_id && <span className="font-mono">{f.entity_id}</span>}
                    {f.actor && <span> · {f.actor}</span>}
                  </div>
                </li>
              ))
            )}
          </ul>
        </>
      )}
    </AppShell>
  );
}
