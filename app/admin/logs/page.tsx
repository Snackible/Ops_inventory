import Link from "next/link";
import AppShell from "@/components/AppShell";
import { getCurrentUser } from "@/lib/session";
import { listEvents, EVENT_TYPES, type EventRow } from "@/lib/events";

export const dynamic = "force-dynamic";

// The end-to-end activity log: every event any module has appended, filterable
// by date and type. Distinct from the home page's 8-row "recent activity" —
// this is the full record admin can search, not just a glance.

const ALL_TYPES = Object.values(EVENT_TYPES).sort();

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}
function daysAgoStr(n: number) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

export default async function LogsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; type?: string }>;
}) {
  const user = await getCurrentUser();
  if (user.role !== "admin") {
    return (
      <AppShell user={user}>
        <h1 className="text-2xl font-semibold tracking-tight">Activity log</h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">Admin only.</p>
      </AppShell>
    );
  }

  const sp = await searchParams;
  const from = sp.from || daysAgoStr(7);
  const to = sp.to || todayStr();
  const type = sp.type || "";

  let events: EventRow[] = [];
  let dbReady = true;
  try {
    events = await listEvents({
      from,
      to: `${to}T23:59:59.999Z`,
      type: type || null,
      limit: 500,
    });
  } catch {
    dbReady = false;
  }

  const field =
    "rounded-lg border border-[var(--input-border)] bg-[var(--input-bg)] px-3 py-2 text-sm";

  return (
    <AppShell user={user}>
      <div className="text-sm text-[var(--text-muted)]">
        <Link href="/admin" className="hover:text-[var(--accent)]">
          Admin
        </Link>{" "}
        / Activity log
      </div>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">Activity log</h1>
      <p className="mt-1 text-sm text-[var(--text-muted)]">
        Every event logged across the app, end to end — who did what, and when.
      </p>

      <form method="get" className="mt-4 flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-[var(--text-muted)]">From</span>
          <input type="date" name="from" defaultValue={from} className={field} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-[var(--text-muted)]">To</span>
          <input type="date" name="to" defaultValue={to} className={field} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-[var(--text-muted)]">Type</span>
          <select name="type" defaultValue={type} className={field}>
            <option value="">All types</option>
            {ALL_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <button className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)]">
          Filter
        </button>
      </form>

      {!dbReady ? (
        <p className="mt-4 text-sm text-[var(--text-muted)]">Database not connected.</p>
      ) : events.length === 0 ? (
        <p className="mt-4 text-sm text-[var(--text-muted)]">No events in this range.</p>
      ) : (
        <div className="mt-4 overflow-hidden rounded-xl border border-[var(--panel-border)]">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[var(--panel-bg)] text-left text-xs text-[var(--text-muted)]">
                <th className="px-3 py-2 font-medium">When</th>
                <th className="px-3 py-2 font-medium">Type</th>
                <th className="px-3 py-2 font-medium">Actor</th>
                <th className="px-3 py-2 font-medium">Entity</th>
              </tr>
            </thead>
            <tbody>
              {events.map((e) => (
                <tr key={e.id} className="border-t border-[var(--panel-border)] align-top">
                  <td className="whitespace-nowrap px-3 py-2 text-xs text-[var(--text-muted)]">
                    {new Date(e.ts).toLocaleString(undefined, {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </td>
                  <td className="px-3 py-2 font-mono text-xs">{e.type}</td>
                  <td className="px-3 py-2 text-xs">{e.actor ?? "—"}</td>
                  <td className="px-3 py-2 text-xs text-[var(--text-muted)]">
                    {e.entity_type ? `${e.entity_type} · ${e.entity_id ?? ""}` : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {dbReady && events.length === 500 && (
        <p className="mt-2 text-xs text-[var(--text-muted)]">
          Showing the first 500 — narrow the date range or type for more.
        </p>
      )}
    </AppShell>
  );
}
