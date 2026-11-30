import Link from "next/link";
import {
  Stack,
  UserCircle,
  Database,
  Package,
  Cube,
  Gift,
  Truck,
  BellSimple,
  ChartBar,
  WarningCircle,
  ArrowRight,
} from "@phosphor-icons/react/dist/ssr";
import type { Icon } from "@phosphor-icons/react";
import AppShell from "@/components/AppShell";
import { getCurrentUser } from "@/lib/session";
import { listEvents, type EventRow } from "@/lib/events";

export const dynamic = "force-dynamic";

const MODULES: { id: string; name: string; track: "A" | "B"; ready: boolean; href: string | null; Icon: Icon }[] = [
  { id: "M0", name: "Foundation", track: "A", ready: true, href: null, Icon: Stack },
  { id: "M1", name: "Login & roles", track: "B", ready: true, href: null, Icon: UserCircle },
  { id: "M2", name: "Master data", track: "A", ready: true, href: "/master", Icon: Database },
  { id: "M3", name: "Inward", track: "A", ready: true, href: "/inward", Icon: Package },
  { id: "M4", name: "Packing", track: "A", ready: true, href: "/pack", Icon: Cube },
  { id: "M5", name: "Hampers & QC", track: "B", ready: true, href: "/hampers", Icon: Gift },
  { id: "M6", name: "Dispatch", track: "B", ready: true, href: "/dispatch", Icon: Truck },
  { id: "M7", name: "Notifications & photos", track: "B", ready: true, href: null, Icon: BellSimple },
  { id: "M8", name: "Admin views", track: "A", ready: true, href: "/admin", Icon: ChartBar },
];

async function loadEvents(): Promise<{ events: EventRow[]; dbReady: boolean }> {
  try {
    return { events: await listEvents({ limit: 8 }), dbReady: true };
  } catch {
    return { events: [], dbReady: false };
  }
}

export default async function Home() {
  const user = await getCurrentUser();
  const { events, dbReady } = await loadEvents();
  const first = user.displayName.split(" ")[0];

  return (
    <AppShell user={user}>
      <header>
        <p className="eyebrow">Operations</p>
        <h1 className="mt-1 text-[1.75rem] font-semibold leading-tight tracking-tight">
          Welcome back, {first}
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          The floor, from bulk lot to dispatch, in one place.
        </p>
      </header>

      {!dbReady && (
        <div className="mt-5 flex gap-3 rounded-[14px] border border-[var(--warn)] bg-[var(--warn-soft-bg)] p-4">
          <WarningCircle size={20} weight="fill" className="mt-0.5 shrink-0 text-[var(--warn)]" />
          <p className="text-sm text-[var(--text-secondary)]">
            <span className="font-semibold text-[var(--warn)]">Database not connected.</span> Set{" "}
            <code className="rounded bg-[var(--app-bg-tint)] px-1 py-0.5 text-xs">DATABASE_URL</code>, then run{" "}
            <code className="rounded bg-[var(--app-bg-tint)] px-1 py-0.5 text-xs">npm run db:migrate</code>.
          </p>
        </div>
      )}

      <section className="mt-7">
        <h2 className="eyebrow">Modules</h2>
        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {MODULES.map((m) => {
            const body = (
              <div className={`${m.href ? "card-link" : "card"} flex h-full flex-col gap-3 p-3.5`}>
                <div className="flex items-start justify-between">
                  <span
                    className={`flex h-9 w-9 items-center justify-center rounded-[10px] ${
                      m.href ? "bg-[var(--accent-soft-bg)] text-[var(--accent-soft-fg)]" : "bg-[var(--app-bg-tint)] text-[var(--text-muted)]"
                    }`}
                  >
                    <m.Icon size={19} weight="duotone" />
                  </span>
                  <span className={`badge ${m.ready ? "badge-ok" : "badge-muted"}`}>
                    {m.ready ? "ready" : "todo"}
                  </span>
                </div>
                <div>
                  <div className="text-sm font-medium leading-snug">{m.name}</div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                    <span className="font-mono">{m.id}</span>
                    <span className="h-0.5 w-0.5 rounded-full bg-[var(--text-faint)]" />
                    Track {m.track}
                  </div>
                </div>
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

      <section className="mt-7">
        <div className="flex items-center justify-between">
          <h2 className="eyebrow">Recent activity</h2>
          {dbReady && events.length > 0 && (
            <Link
              href="/admin/alerts"
              className="flex items-center gap-1 text-xs text-[var(--text-muted)] hover:text-[var(--accent)]"
            >
              Alerts <ArrowRight size={12} weight="bold" />
            </Link>
          )}
        </div>
        {dbReady && events.length === 0 && (
          <p className="mt-2 text-sm text-[var(--text-muted)]">
            No activity yet. Register a lot in Inward to begin.
          </p>
        )}
        <ul className="mt-3 overflow-hidden rounded-[14px] border border-[var(--panel-border)] bg-[var(--panel-bg)] shadow-[var(--shadow-sm)]">
          {events.map((e, i) => (
            <li
              key={e.id}
              className={`flex items-center justify-between px-3.5 py-2.5 text-sm ${
                i > 0 ? "border-t border-[var(--panel-border)]" : ""
              }`}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
                <span className="font-mono text-xs text-[var(--accent-soft-fg)]">{e.type}</span>
                {e.entity_id && <span className="truncate text-[var(--text-secondary)]">{e.entity_id}</span>}
              </span>
              <time className="shrink-0 text-xs text-[var(--text-muted)]">
                {new Date(e.ts).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
              </time>
            </li>
          ))}
        </ul>
      </section>
    </AppShell>
  );
}
