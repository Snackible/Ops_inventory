import Link from "next/link";
import AppShell from "@/components/AppShell";
import { getCurrentUser } from "@/lib/session";
import { getDailyOutput } from "@/lib/admin";

export const dynamic = "force-dynamic";

export default async function OutputPage() {
  const user = await getCurrentUser();
  if (user.role !== "admin") {
    return (
      <AppShell user={user}>
        <p className="text-sm text-[var(--text-muted)]">Admin only.</p>
      </AppShell>
    );
  }

  let rows: Awaited<ReturnType<typeof getDailyOutput>> = [];
  let dbReady = true;
  try {
    rows = await getDailyOutput(14);
  } catch {
    dbReady = false;
  }

  return (
    <AppShell user={user}>
      <div className="text-sm text-[var(--text-muted)]">
        <Link href="/admin" className="hover:text-[var(--accent)]">
          Admin
        </Link>{" "}
        / Daily output
      </div>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">Daily output</h1>
      <p className="mt-1 text-sm text-[var(--text-muted)]">Last 14 days.</p>

      {!dbReady ? (
        <p className="mt-4 text-sm text-[var(--text-muted)]">Database not connected.</p>
      ) : rows.length === 0 ? (
        <p className="mt-4 text-sm text-[var(--text-muted)]">No activity yet.</p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-xl border border-[var(--panel-border)]">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[var(--panel-bg)] text-left text-xs text-[var(--text-muted)]">
                <th className="px-3 py-2 font-medium">Day</th>
                <th className="px-3 py-2 text-right font-medium">Registered</th>
                <th className="px-3 py-2 text-right font-medium">Accepted</th>
                <th className="px-3 py-2 text-right font-medium">Runs</th>
                <th className="px-3 py-2 text-right font-medium">Bags</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.day} className="border-t border-[var(--panel-border)]">
                  <td className="px-3 py-2 font-mono text-xs">{r.day}</td>
                  <td className="px-3 py-2 text-right">{r.registered || "—"}</td>
                  <td className="px-3 py-2 text-right">{r.accepted || "—"}</td>
                  <td className="px-3 py-2 text-right">{r.runs || "—"}</td>
                  <td className="px-3 py-2 text-right font-medium">{r.bags || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AppShell>
  );
}
