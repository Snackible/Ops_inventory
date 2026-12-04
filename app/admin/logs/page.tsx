import Link from "next/link";
import AppShell from "@/components/AppShell";
import ActivityLog from "@/components/ActivityLog";
import { getCurrentUser } from "@/lib/session";
import { EVENT_TYPES } from "@/lib/events";

export const dynamic = "force-dynamic";

// The end-to-end activity log: every event any module has appended, filterable
// by date and type, with the full payload per row — not just the home page's
// 8-row glance. Fetches client-side (ActivityLog) so a flaky connection can
// retry and refresh in place instead of failing the whole page.

const ALL_TYPES = Object.values(EVENT_TYPES).sort();

export default async function LogsPage() {
  const user = await getCurrentUser();
  if (user.role !== "admin") {
    return (
      <AppShell user={user}>
        <h1 className="text-2xl font-semibold tracking-tight">Activity log</h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">Admin only.</p>
      </AppShell>
    );
  }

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
        Every event logged across the app, end to end — who did what, and when. Click a
        row for the full detail.
      </p>

      <div className="mt-4">
        <ActivityLog allTypes={ALL_TYPES} />
      </div>
    </AppShell>
  );
}
