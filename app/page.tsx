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
import { getAlerts, getAnalytics, type AnalyticsSummary } from "@/lib/admin";
import { listCheckedOutRuns } from "@/lib/packing";

export const dynamic = "force-dynamic";

// Home is the floor at a glance: what this person can do, what's waiting on
// them, and what just happened. Role-aware — operators, QC and admins each see
// only the work that is theirs. No build-scaffolding, no module codes.

type Counts = {
  pendingArrivals: number;
  openBatches: number;
  awaitingReturn: number;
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
  "packing.checked_out": "Bulk checked out for packing",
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
    const [alerts, open, checkedOut, submitted, dispatchable, events] = await Promise.all([
      getAlerts(50),
      getOpenBatches(),
      listCheckedOutRuns(),
      listHampers("submitted"),
      getDispatchableHampers(),
      listEvents({ limit: 8 }),
    ]);
    return {
      counts: {
        pendingArrivals: alerts.pendingArrivals,
        openBatches: open.length,
        awaitingReturn: checkedOut.length,
        qcQueue: submitted.length,
        dispatchable: dispatchable.length,
        flags: alerts.flags.length,
      },
      events,
      dbReady: true,
    };
  } catch {
    return {
      counts: { pendingArrivals: 0, openBatches: 0, awaitingReturn: 0, qcQueue: 0, dispatchable: 0, flags: 0 },
      events: [],
      dbReady: false,
    };
  }
}

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}
function daysAgoStr(n: number) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const user = await getCurrentUser();
  const { counts, events, dbReady } = await loadDashboard();
  const first = user.displayName.split(" ")[0];

  const sp = await searchParams;
  const from = sp.from || daysAgoStr(7);
  const to = sp.to || todayStr();
  let analytics: AnalyticsSummary | null = null;
  if (dbReady && user.role === "admin") {
    try {
      analytics = await getAnalytics(from, to);
    } catch {
      analytics = null;
    }
  }

  const actions: Action[] = [
    {
      href: "/inward",
      label: "Inward",
      desc: "Register arrivals, accept or hold lots",
      Icon: Package,
      roles: ["operator", "qc", "admin"],
      count: counts.pendingArrivals,
      unit: "to decide",
      tone: "warn",
    },
    {
      href: "/pack",
      label: "Pack",
      desc: counts.awaitingReturn > 0 ? "Return checked-out bulk, or check out more" : "Run packing from open batches (FIFO)",
      Icon: Cube,
      roles: ["operator", "admin"],
      count: counts.awaitingReturn > 0 ? counts.awaitingReturn : counts.openBatches,
      unit: counts.awaitingReturn > 0 ? "to return" : "open",
      tone: counts.awaitingReturn > 0 ? "warn" : "accent",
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

  if (user.role !== "admin") {
    return (
      <AppShell user={user}>
        <header>
          <h1 className="text-[1.75rem] font-semibold leading-tight tracking-tight">
            Welcome back, {first}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Use the bar below to get to your work.
          </p>
        </header>
      </AppShell>
    );
  }

  return (
    <AppShell user={user}>
      <header>
        <h1 className="text-[1.75rem] font-semibold leading-tight tracking-tight">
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

      {user.role === "admin" && (
      <section className="mt-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="eyebrow">Analytics</h2>
          <div className="flex gap-1.5 text-xs">
            {[
              { label: "Today", from: todayStr(), to: todayStr() },
              { label: "7 days", from: daysAgoStr(7), to: todayStr() },
              { label: "30 days", from: daysAgoStr(30), to: todayStr() },
            ].map((p) => (
              <Link
                key={p.label}
                href={`/?from=${p.from}&to=${p.to}`}
                className={`rounded-full px-2.5 py-1 ${
                  from === p.from && to === p.to
                    ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                    : "bg-[var(--panel-border)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                {p.label}
              </Link>
            ))}
          </div>
        </div>

        <form method="get" className="mt-2.5 flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-medium text-[var(--text-muted)]">From</span>
            <input
              type="date"
              name="from"
              defaultValue={from}
              max={to}
              className="field px-2.5 py-1.5 text-xs"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-medium text-[var(--text-muted)]">To</span>
            <input
              type="date"
              name="to"
              defaultValue={to}
              max={todayStr()}
              className="field px-2.5 py-1.5 text-xs"
            />
          </label>
          <button className="btn btn-primary px-3 py-1.5 text-xs">
            Apply
          </button>
        </form>

        {!dbReady ? (
          <p className="mt-3 text-sm text-[var(--text-muted)]">Database not connected.</p>
        ) : !analytics ? (
          <p className="mt-3 text-sm text-[var(--text-muted)]">Couldn&apos;t load analytics for this range.</p>
        ) : (
          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {[
              { label: "Lots registered", value: analytics.inward.registered, unit: `${analytics.inward.kgReceived.toFixed(0)} kg` },
              { label: "Lots accepted", value: analytics.inward.accepted, unit: `${analytics.inward.held} held · ${analytics.inward.rejected} rejected` },
              { label: "Packing runs", value: analytics.packing.runs, unit: `${analytics.packing.bagsFilled} bags filled` },
              { label: "Avg. pack loss", value: `${analytics.packing.avgLossPct.toFixed(2)}%`, unit: `${analytics.packing.lossFlagged} flagged` },
              { label: "Hampers submitted", value: analytics.hampers.submitted, unit: "to QC" },
              {
                label: "QC pass rate",
                value: analytics.hampers.qcPassRate === null ? "—" : `${analytics.hampers.qcPassRate.toFixed(0)}%`,
                unit: `${analytics.hampers.approved} approved · ${analytics.hampers.rejected} rejected`,
              },
              { label: "Dispatches", value: analytics.dispatch.count, unit: "logged" },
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
      </section>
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
