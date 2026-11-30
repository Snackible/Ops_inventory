import Link from "next/link";
import {
  Package,
  Cube,
  Gift,
  SealCheck,
  Truck,
  Database,
  ChartBar,
  WarningCircle,
  ArrowRight,
} from "@phosphor-icons/react/dist/ssr";
import type { Icon } from "@phosphor-icons/react";
import AppShell from "@/components/AppShell";
import { getCurrentUser, type Role } from "@/lib/session";
import { listEvents, type EventRow } from "@/lib/events";
import { getOpenBatches } from "@/lib/batches";
import { listHampers } from "@/lib/hampers";
import { getDispatchableHampers } from "@/lib/dispatch";
import { getAlerts } from "@/lib/admin";

export const dynamic = "force-dynamic";

// Home is the floor at a glance: what this person can do, what's waiting on
// them, and what just happened. Role-aware — operators, QC and admins each see
// only the work that is theirs. No build-scaffolding, no module codes.

type Counts = {
  pendingArrivals: number;
  openBatches: number;
  qcQueue: number;
  dispatchable: number;
  flags: number;
};

type Tone = "accent" | "warn";

type Action = {
  href: string;
  label: string;
  desc: string;
  Icon: Icon;
  roles: Role[];
  count?: number;
  unit?: string; // noun shown after the count, e.g. "waiting"
  tone?: Tone; // colour + ring when count > 0
};

const EVENT_LABELS: Record<string, string> = {
  "inward.registered": "Lot registered",
  "inward.accepted": "Lot accepted",
  "inward.held": "Lot held",
  "inward.rejected": "Lot rejected",
  "arrival.pending": "Arrival logged",
  "packing.completed": "Packing run done",
  "packing.loss_flagged": "Loss flagged",
  "packing.fifo_skipped": "FIFO skipped",
  "hamper.submitted": "Hamper submitted",
  "qc.approved": "QC approved",
  "qc.rejected": "QC rejected",
  "dispatch.logged": "Dispatch logged",
};

const WARN_EVENTS = new Set([
  "packing.loss_flagged",
  "packing.fifo_skipped",
  "inward.rejected",
  "qc.rejected",
]);

async function loadDashboard(): Promise<{ counts: Counts; events: EventRow[]; dbReady: boolean }> {
  try {
    const [alerts, open, submitted, dispatchable, events] = await Promise.all([
      getAlerts(50),
      getOpenBatches(),
      listHampers("submitted"),
      getDispatchableHampers(),
      listEvents({ limit: 8 }),
    ]);
    return {
      counts: {
        pendingArrivals: alerts.pendingArrivals,
        openBatches: open.length,
        qcQueue: submitted.length,
        dispatchable: dispatchable.length,
        flags: alerts.flags.length,
      },
      events,
      dbReady: true,
    };
  } catch {
    return {
      counts: { pendingArrivals: 0, openBatches: 0, qcQueue: 0, dispatchable: 0, flags: 0 },
      events: [],
      dbReady: false,
    };
  }
}

export default async function Home() {
  const user = await getCurrentUser();
  const { counts, events, dbReady } = await loadDashboard();
  const first = user.displayName.split(" ")[0];

  const actions: Action[] = [
    {
      href: "/inward",
      label: "Inward",
      desc: "Register arrivals, accept or hold lots",
      Icon: Package,
      roles: ["operator", "admin"],
      count: counts.pendingArrivals,
      unit: "to decide",
      tone: "warn",
    },
    {
      href: "/pack",
      label: "Pack",
      desc: "Run packing from open batches (FIFO)",
      Icon: Cube,
      roles: ["operator", "admin"],
      count: counts.openBatches,
      unit: "open",
      tone: "accent",
    },
    {
      href: "/hampers",
      label: "Hampers",
      desc: "Build hamper batches for QC",
      Icon: Gift,
      roles: ["operator", "admin"],
    },
    {
      href: "/qc",
      label: "QC",
      desc: "Review submitted hampers",
      Icon: SealCheck,
      roles: ["qc", "admin"],
      count: counts.qcQueue,
      unit: "to review",
      tone: "warn",
    },
    {
      href: "/dispatch",
      label: "Dispatch",
      desc: "Log dispatches of approved hampers",
      Icon: Truck,
      roles: ["operator", "admin"],
      count: counts.dispatchable,
      unit: "ready",
      tone: "accent",
    },
    {
      href: "/master",
      label: "Master data",
      desc: "Flavour codes and vendors",
      Icon: Database,
      roles: ["operator", "qc", "admin"],
    },
    {
      href: "/admin",
      label: "Admin",
      desc: "Stock, output and flags",
      Icon: ChartBar,
      roles: ["admin"],
      count: counts.flags,
      unit: "flags",
      tone: "warn",
    },
  ];

  const mine = actions.filter((a) => a.roles.includes(user.role));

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
        <h2 className="eyebrow">What you can do</h2>
        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {mine.map((a) => {
            const live = dbReady && a.count !== undefined;
            const urgent = live && (a.count as number) > 0;
            const tone = a.tone ?? "accent";
            const ring = urgent
              ? tone === "warn"
                ? "ring-1 ring-[var(--warn)]"
                : "ring-1 ring-[var(--accent)]"
              : "";
            return (
              <Link key={a.href} href={a.href} className="block">
                <div className={`card-link flex h-full flex-col gap-3 p-4 ${ring}`}>
                  <div className="flex items-start justify-between">
                    <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[var(--accent-soft-bg)] text-[var(--accent-soft-fg)]">
                      <a.Icon size={19} weight="duotone" />
                    </span>
                    {live && (
                      <span
                        className={`badge ${
                          urgent ? (tone === "warn" ? "badge-warn" : "badge-accent") : "badge-muted"
                        }`}
                      >
                        {a.count} {a.unit}
                      </span>
                    )}
                  </div>
                  <div>
                    <div className="text-sm font-medium leading-snug">{a.label}</div>
                    <div className="mt-0.5 text-[12px] leading-snug text-[var(--text-muted)]">
                      {a.desc}
                    </div>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="mt-7">
        <div className="flex items-center justify-between">
          <h2 className="eyebrow">Recent activity</h2>
          {dbReady && events.length > 0 && user.role === "admin" && (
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
        {events.length > 0 && (
          <ul className="mt-3 overflow-hidden rounded-[14px] border border-[var(--panel-border)] bg-[var(--panel-bg)] shadow-[var(--shadow-sm)]">
            {events.map((e, i) => {
              const warn = WARN_EVENTS.has(e.type);
              return (
                <li
                  key={e.id}
                  className={`flex items-center justify-between px-3.5 py-2.5 text-sm ${
                    i > 0 ? "border-t border-[var(--panel-border)]" : ""
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        warn ? "bg-[var(--warn)]" : "bg-[var(--accent)]"
                      }`}
                    />
                    <span className="font-medium text-[var(--text-secondary)]">
                      {EVENT_LABELS[e.type] ?? e.type}
                    </span>
                    {e.entity_id && (
                      <span className="truncate font-mono text-xs text-[var(--text-muted)]">
                        {e.entity_id}
                      </span>
                    )}
                  </span>
                  <time className="shrink-0 text-xs text-[var(--text-muted)]">
                    {new Date(e.ts).toLocaleString(undefined, {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </time>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </AppShell>
  );
}
