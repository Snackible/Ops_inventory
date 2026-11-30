import Link from "next/link";
import AppShell from "@/components/AppShell";
import { getCurrentUser } from "@/lib/session";
import { listEvents, type EventRow } from "@/lib/events";

export const dynamic = "force-dynamic";

// Module map shown on the home screen, so the team can see at a glance what is
// built and what is still a placeholder. Flip `ready` as each module lands.
const MODULES = [
  { id: "M0", name: "Foundation", track: "A", ready: true, href: null },
  { id: "M1", name: "Login & roles", track: "B", ready: true, href: null },
  { id: "M2", name: "Master data", track: "A", ready: true, href: "/master" },
  { id: "M3", name: "Inward", track: "A", ready: true, href: "/inward" },
  { id: "M4", name: "Packing", track: "A", ready: true, href: "/pack" },
  { id: "M5", name: "Hampers & QC", track: "B", ready: true, href: "/hampers" },
  { id: "M6", name: "Dispatch", track: "B", ready: true, href: "/dispatch" },
  { id: "M7", name: "Notifications & photos", track: "B", ready: true, href: null },
  { id: "M8", name: "Admin views", track: "A", ready: true, href: "/admin" },
];

async function loadEvents(): Promise<{ events: EventRow[]; dbReady: boolean }> {
  try {
    const events = await listEvents({ limit: 8 });
    return { events, dbReady: true };
  } catch {
    return { events: [], dbReady: false };
  }
}

export default async function Home() {
  const user = await getCurrentUser();
  const { events, dbReady } = await loadEvents();

  return (
    <AppShell user={user}>
      <h1 className="text-2xl font-semibold tracking-tight">Operations</h1>
      <p className="mt-1 text-sm text-[var(--text-muted)]">
        Foundation is live. Modules below fill in as the team builds them.
      </p>

      {!dbReady && (
        <div className="mt-5 rounded-xl border border-[var(--warn)] bg-[var(--warn-soft-bg)] p-4 text-sm text-[var(--text-secondary)]">
          <strong className="text-[var(--warn)]">Database not connected.</strong>{" "}
          Copy <code>.env.example</code> to <code>.env.local</code>, set{" "}
          <code>DATABASE_URL</code>, then run <code>npm run db:migrate</code> and{" "}
          <code>npm run db:seed</code>.
        </div>
      )}

      <section className="mt-6">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
          Modules
        </h2>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {MODULES.map((m) => {
            const body = (
              <div className="card h-full p-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs text-[var(--text-muted)]">{m.id}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                      m.ready
                        ? "bg-[var(--ok-soft-bg)] text-[var(--ok)]"
                        : "bg-[var(--panel-border)] text-[var(--text-muted)]"
                    }`}
                  >
                    {m.ready ? "ready" : "todo"}
                  </span>
                </div>
                <div className="mt-1 text-sm font-medium">{m.name}</div>
                <div className="text-xs text-[var(--text-muted)]">Track {m.track}</div>
              </div>
            );
            return m.href ? (
              <Link key={m.id} href={m.href} className="block">
                {body}
              </Link>
            ) : (
              <div key={m.id}>{body}</div>
            );
          })}
        </div>
      </section>

      <section className="mt-6">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
          Recent activity
        </h2>
        {dbReady && events.length === 0 && (
          <p className="mt-2 text-sm text-[var(--text-muted)]">
            No events yet. Run <code>npm run db:seed</code> for demo data.
          </p>
        )}
        <ul className="mt-2 space-y-1.5">
          {events.map((e) => (
            <li key={e.id} className="card flex items-center justify-between px-3 py-2 text-sm">
              <span>
                <span className="font-mono text-xs text-[var(--accent-soft-fg)]">{e.type}</span>
                {e.entity_id && (
                  <span className="ml-2 text-[var(--text-muted)]">{e.entity_id}</span>
                )}
              </span>
              <time className="text-xs text-[var(--text-muted)]">
                {new Date(e.ts).toLocaleString()}
              </time>
            </li>
          ))}
        </ul>
      </section>
    </AppShell>
  );
}
