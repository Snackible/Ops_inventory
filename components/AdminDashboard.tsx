"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import {
  Package,
  CheckCircle,
  Cube,
  Gift,
  SealCheck,
  Truck,
  Trash,
  WarningCircle,
  Stack,
  MagnifyingGlass,
  Flag,
  ChartLine,
  PencilSimple,
  ArrowRight,
  ArrowUUpLeft,
  Images,
} from "@phosphor-icons/react";
import type { Icon } from "@phosphor-icons/react";
import type {
  AnalyticsSummary,
  ItemBreakdownRow,
  VendorBreakdownRow,
  WastageSummary,
  LiveInventoryItemRow,
  PackedStockRow,
  DailySeriesPoint,
} from "@/lib/admin";
import { toneBar, toneSoftBg, toneText, type Tone } from "@/lib/tone";
import { useCountUp } from "@/lib/useCountUp";
import OverviewPanel from "./OverviewPanel";

// The admin dashboard, rendered client-side so the numbers count up and the
// cards settle in on load. All data is fetched on the server (admin/page.tsx)
// and passed in; this file is presentation + motion only.

interface Props {
  from: string;
  to: string;
  dbReady: boolean;
  summary: AnalyticsSummary | null;
  byItem: ItemBreakdownRow[];
  byVendor: VendorBreakdownRow[];
  wastage: WastageSummary | null;
  live: { byItem: LiveInventoryItemRow[]; bySku: PackedStockRow[] };
  series: DailySeriesPoint[];
}

function money(n: number): string {
  return `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}

function Stat({
  label,
  value,
  decimals = 0,
  suffix = "",
  unit,
  text,
  tone = "accent",
  Icon,
  delay = 0,
}: {
  label: string;
  value: number;
  decimals?: number;
  suffix?: string;
  unit?: string;
  text?: string; // overrides the counted value (e.g. "—")
  tone?: Tone;
  Icon: Icon;
  delay?: number;
}) {
  const counted = useCountUp(value, decimals);
  return (
    <div
      className="card reveal p-3.5"
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className="flex items-center justify-between">
        <span className="eyebrow">{label}</span>
        <span className={`flex h-7 w-7 items-center justify-center rounded-[9px] ${toneSoftBg[tone]}`}>
          <Icon size={15} weight="duotone" />
        </span>
      </div>
      <div className="mt-2 text-2xl font-semibold tracking-tight tabular-nums">
        {text ?? counted}
        {!text && suffix}
      </div>
      {unit && <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">{unit}</div>}
    </div>
  );
}

function lossTone(pct: number): Tone {
  if (pct >= 2.5) return "danger";
  if (pct >= 1) return "warn";
  return "ok";
}

function Section({
  title,
  right,
  delay = 0,
  children,
}: {
  title: string;
  right?: ReactNode;
  delay?: number;
  children: ReactNode;
}) {
  return (
    <section className="reveal mt-7" style={{ animationDelay: `${delay}ms` }}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="eyebrow">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

type DashboardLayout = "overview" | "classic";
const LAYOUT_KEY = "admin-dashboard-layout";
const LAYOUT_EVENT = "admin-dashboard-layout-change";

function subscribeLayout(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(LAYOUT_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(LAYOUT_EVENT, onChange);
  };
}
function getLayoutSnapshot(): DashboardLayout {
  try {
    const saved = localStorage.getItem(LAYOUT_KEY);
    if (saved === "classic" || saved === "overview") return saved;
  } catch {
    /* no-op: localStorage unavailable, stay on default */
  }
  return "overview";
}
function getLayoutServerSnapshot(): DashboardLayout {
  return "overview";
}

// Both layouts stay available side by side — this just remembers which one
// the admin last picked, per browser (same external-store pattern as
// usePrefersReducedMotion above, so no setState-in-effect cascade).
function useDashboardLayout(): [DashboardLayout, (l: DashboardLayout) => void] {
  const layout = useSyncExternalStore(subscribeLayout, getLayoutSnapshot, getLayoutServerSnapshot);
  const update = (l: DashboardLayout) => {
    try {
      localStorage.setItem(LAYOUT_KEY, l);
    } catch {
      /* no-op */
    }
    window.dispatchEvent(new Event(LAYOUT_EVENT));
  };
  return [layout, update];
}

function LayoutSwitch({ layout, onChange }: { layout: DashboardLayout; onChange: (l: DashboardLayout) => void }) {
  const opt = (value: DashboardLayout, label: string) => (
    <button
      type="button"
      onClick={() => onChange(value)}
      aria-pressed={layout === value}
      className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
        layout === value
          ? "bg-[var(--panel-bg)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]"
          : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
      }`}
    >
      {label}
    </button>
  );
  return (
    <div className="inline-flex items-center gap-0.5 rounded-full bg-[var(--app-bg-tint)] p-0.5">
      {opt("overview", "Overview")}
      {opt("classic", "Classic")}
    </div>
  );
}

export default function AdminDashboard({
  from,
  to,
  dbReady,
  summary,
  byItem,
  byVendor,
  wastage,
  live,
  series,
}: Props) {
  const [layout, setLayout] = useDashboardLayout();
  const field = "field px-2.5 py-1.5 text-xs";

  const ranges = [
    { label: "Today", from: todayStr(), to: todayStr() },
    { label: "7 days", from: daysAgoStr(7), to: todayStr() },
    { label: "30 days", from: daysAgoStr(30), to: todayStr() },
    { label: "90 days", from: daysAgoStr(90), to: todayStr() },
  ];

  const maxItemKg = Math.max(1, ...byItem.map((r) => r.kgReceived));
  const maxVendorKg = Math.max(1, ...byVendor.map((r) => r.kgReceived));
  const maxLiveTotal = Math.max(1, ...live.byItem.map((r) => r.rawKg + r.wipKg));
  const maxSku = Math.max(1, ...live.bySku.map((r) => r.remaining));
  const wasteScale = Math.max(2, ...(wastage?.byItem.map((r) => r.lossPct) ?? [0]));

  return (
    <>
      <header className="reveal flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[1.75rem] font-semibold leading-tight tracking-tight">Dashboard</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            The whole floor at a glance — inflow, output, stock on hand, and where it leaks.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/photos" className="btn btn-ghost px-3 py-2 text-xs">
            <Images size={15} weight="duotone" />
            Photos
          </Link>
          <Link href="/admin/logs" className="btn btn-ghost px-3 py-2 text-xs">
            <ChartLine size={15} weight="duotone" />
            Activity log
          </Link>
        </div>
      </header>

      {/* Date range */}
      <form
        method="get"
        className="reveal mt-5 flex flex-wrap items-end gap-2"
        style={{ animationDelay: "40ms" }}
      >
        <div className="flex flex-wrap gap-1.5">
          {ranges.map((p) => {
            const on = from === p.from && to === p.to;
            return (
              <Link
                key={p.label}
                href={`/admin?from=${p.from}&to=${p.to}`}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                  on
                    ? "bg-[var(--accent)] text-[var(--accent-fg)] shadow-[var(--shadow-xs)]"
                    : "bg-[var(--panel-border)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                {p.label}
              </Link>
            );
          })}
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-medium text-[var(--text-muted)]">From</span>
          <input type="date" name="from" defaultValue={from} max={to} className={field} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-medium text-[var(--text-muted)]">To</span>
          <input type="date" name="to" defaultValue={to} max={todayStr()} className={field} />
        </label>
        <button className="btn btn-primary px-3 py-1.5 text-xs">Apply</button>
      </form>

      {!dbReady ? (
        <div className="reveal mt-6 flex gap-3 rounded-[14px] border border-[var(--warn)] bg-[var(--warn-soft-bg)] p-4">
          <WarningCircle size={20} weight="fill" className="mt-0.5 shrink-0 text-[var(--warn)]" />
          <p className="text-sm text-[var(--text-secondary)]">
            <span className="font-semibold text-[var(--warn)]">Database not connected.</span> Numbers
            will appear once it&apos;s reachable.
          </p>
        </div>
      ) : (
        <>
          {/* KPI row — two interchangeable layouts, remembered per browser */}
          {summary && (
            <>
              <div className="reveal mt-5 flex justify-end" style={{ animationDelay: "40ms" }}>
                <LayoutSwitch layout={layout} onChange={setLayout} />
              </div>

              {layout === "overview" ? (
                <div className="mt-2.5">
                <OverviewPanel
                  iconName="ChartLine"
                  tone="accent"
                  title="Overview"
                  subtitle={`${from} → ${to}`}
                  hero={{
                    label: "Kg received",
                    value: summary.inward.kgReceived,
                    decimals: 1,
                    unit: `${summary.inward.registered} lots registered`,
                  }}
                  stats={[
                    {
                      label: "Accepted",
                      value: summary.inward.accepted,
                      unit: `${summary.inward.held} held · ${summary.inward.rejected} rejected`,
                      tone: "ok",
                    },
                    {
                      label: "Packing runs",
                      value: summary.packing.runs,
                      unit: `${summary.packing.bagsFilled.toLocaleString()} bags filled`,
                      tone: "violet",
                    },
                    {
                      label: "Hampers → QC",
                      value: summary.hampers.submitted,
                      unit: `${summary.hampers.approved} approved`,
                      tone: "rose",
                    },
                    {
                      label: "QC pass rate",
                      value: summary.hampers.qcPassRate ?? 0,
                      suffix: "%",
                      text: summary.hampers.qcPassRate === null ? "—" : undefined,
                      unit: `${summary.hampers.rejected} rejected`,
                      tone:
                        summary.hampers.qcPassRate !== null && summary.hampers.qcPassRate < 90 ? "warn" : "ok",
                    },
                    {
                      label: "Dispatches",
                      value: summary.dispatch.count,
                      unit: "logged",
                      tone: "teal",
                    },
                    {
                      label: "RTO cases",
                      value: summary.rto.cases,
                      unit: `${money(summary.rto.netLoss)} net loss`,
                      tone: summary.rto.netLoss > 0 ? "warn" : "ok",
                    },
                  ]}
                  series={series.map((p) => ({ day: p.day, value: p.kgReceived }))}
                  seriesLabel="Kg received per day"
                  seriesTotal={`${series.reduce((s, p) => s + p.kgReceived, 0).toFixed(0)} kg total`}
                  emptyLabel="No inward activity in this range yet."
                  delay={60}
                />
                </div>
              ) : (
                <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  <Stat
                    label="Lots registered"
                    value={summary.inward.registered}
                    unit={`${summary.inward.kgReceived.toFixed(0)} kg received`}
                    Icon={Package}
                    tone="blue"
                    delay={60}
                  />
                  <Stat
                    label="Accepted"
                    value={summary.inward.accepted}
                    unit={`${summary.inward.held} held · ${summary.inward.rejected} rejected`}
                    Icon={CheckCircle}
                    tone="ok"
                    delay={110}
                  />
                  <Stat
                    label="Packing runs"
                    value={summary.packing.runs}
                    unit={`${summary.packing.bagsFilled.toLocaleString()} bags filled`}
                    Icon={Cube}
                    tone="violet"
                    delay={160}
                  />
                  <Stat
                    label="Hampers → QC"
                    value={summary.hampers.submitted}
                    unit={`${summary.hampers.approved} approved`}
                    Icon={Gift}
                    tone="rose"
                    delay={210}
                  />
                  <Stat
                    label="QC pass rate"
                    value={summary.hampers.qcPassRate ?? 0}
                    decimals={0}
                    suffix="%"
                    text={summary.hampers.qcPassRate === null ? "—" : undefined}
                    unit={`${summary.hampers.rejected} rejected`}
                    Icon={SealCheck}
                    tone={
                      summary.hampers.qcPassRate !== null && summary.hampers.qcPassRate < 90
                        ? "warn"
                        : "ok"
                    }
                    delay={260}
                  />
                  <Stat
                    label="Dispatches"
                    value={summary.dispatch.count}
                    unit="logged"
                    Icon={Truck}
                    tone="teal"
                    delay={310}
                  />
                  <Stat
                    label="RTO cases"
                    value={summary.rto.cases}
                    unit={`${money(summary.rto.netLoss)} net loss · ${summary.rto.pendingUnits} pending`}
                    Icon={ArrowUUpLeft}
                    tone={summary.rto.netLoss > 0 ? "warn" : "ok"}
                    delay={360}
                  />
                </div>
              )}
            </>
          )}

          {/* Wastage analysis */}
          {wastage && (
            <Section title="Wastage analysis" delay={120}>
              <div className="mt-2 grid gap-2.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
                {/* Headline */}
                <div className="card relative overflow-hidden p-4">
                  <div className="flex items-start justify-between">
                    <span className="eyebrow">Total packing loss</span>
                    <span className={`flex h-8 w-8 items-center justify-center rounded-[10px] ${toneSoftBg[lossTone(wastage.avgLossPct)]}`}>
                      <Trash size={17} weight="duotone" />
                    </span>
                  </div>
                  <div className="mt-2 flex items-baseline gap-2">
                    <WasteBig kg={wastage.totalLossKg} />
                    <span className="text-sm text-[var(--text-muted)]">kg</span>
                  </div>
                  <div className="mt-1 text-xs text-[var(--text-muted)]">
                    <span className={`font-semibold ${toneText[lossTone(wastage.avgLossPct)]}`}>
                      <WastePct pct={wastage.avgLossPct} />% avg loss
                    </span>{" "}
                    · {wastage.runs} run{wastage.runs === 1 ? "" : "s"}
                    {wastage.flaggedRuns > 0 && (
                      <>
                        {" "}
                        · <span className="font-semibold text-[var(--danger)]">{wastage.flaggedRuns} over 1%</span>
                      </>
                    )}
                    {wastage.rtoPackagingScrapped > 0 && (
                      <>
                        {" "}
                        ·{" "}
                        <span className="font-semibold text-[var(--warn)]">
                          {wastage.rtoPackagingScrapped} packaging scrapped (RTO)
                        </span>
                      </>
                    )}
                  </div>
                  {/* loss-rate meter vs the 1% target */}
                  <div className="mt-3">
                    <div className="relative h-2 overflow-hidden rounded-full bg-[var(--app-bg-tint)]">
                      <div
                        className={`bar-fill h-full rounded-full ${toneBar[lossTone(wastage.avgLossPct)]}`}
                        style={{
                          width: `${Math.min(100, (wastage.avgLossPct / 5) * 100)}%`,
                          animationDelay: "280ms",
                        }}
                      />
                      {/* 1% target marker */}
                      <span
                        className="absolute top-0 h-full w-px bg-[var(--text-faint)]"
                        style={{ left: `${(1 / 5) * 100}%` }}
                        aria-hidden
                      />
                    </div>
                    <div className="mt-1 flex justify-between text-[10px] text-[var(--text-faint)]">
                      <span>0%</span>
                      <span>1% target</span>
                      <span>5%+</span>
                    </div>
                  </div>
                </div>

                {/* Worst offenders */}
                <div className="card p-4">
                  <span className="eyebrow">Loss by item</span>
                  {wastage.byItem.length === 0 ? (
                    <p className="mt-3 text-sm text-[var(--text-muted)]">
                      No completed runs in this range — nothing lost yet.
                    </p>
                  ) : (
                    <ul className="mt-2.5 space-y-2.5">
                      {wastage.byItem.slice(0, 6).map((r, i) => {
                        const tone = lossTone(r.lossPct);
                        return (
                          <li key={r.flavourCode}>
                            <div className="flex items-baseline justify-between gap-2 text-sm">
                              <span className="min-w-0 truncate">
                                <span className="font-mono text-xs text-[var(--accent-soft-fg)]">
                                  {r.flavourCode}
                                </span>
                                <span className="ml-2 text-[var(--text-secondary)]">{r.productName}</span>
                              </span>
                              <span className="shrink-0 tabular-nums">
                                <span className={`font-semibold ${toneText[tone]}`}>{r.lossPct.toFixed(1)}%</span>
                                <span className="ml-1.5 text-xs text-[var(--text-muted)]">
                                  {r.lossKg.toFixed(1)} kg
                                </span>
                              </span>
                            </div>
                            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--app-bg-tint)]">
                              <div
                                className={`bar-fill h-full rounded-full ${toneBar[tone]}`}
                                style={{
                                  width: `${Math.max(3, Math.min(100, (r.lossPct / wasteScale) * 100))}%`,
                                  animationDelay: `${300 + i * 70}ms`,
                                }}
                              />
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>
            </Section>
          )}

          {/* Live inventory */}
          {(live.byItem.length > 0 || live.bySku.length > 0) && (
            <Section title="Live inventory — right now" delay={160}>
              <div className="mt-2 grid gap-2.5 sm:grid-cols-2">
                <div className="card p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[var(--text-secondary)]">Bulk on hand</span>
                    <Stack size={16} weight="duotone" className="text-[var(--text-muted)]" />
                  </div>
                  {live.byItem.length === 0 ? (
                    <p className="mt-3 text-sm text-[var(--text-muted)]">No raw or in-process stock.</p>
                  ) : (
                    <ul className="mt-2.5 space-y-2">
                      {live.byItem.slice(0, 8).map((r, i) => {
                        const total = r.rawKg + r.wipKg;
                        return (
                          <li key={r.flavourCode}>
                            <div className="flex items-baseline justify-between gap-2 text-sm">
                              <span className="min-w-0 truncate">
                                <span className="font-mono text-xs text-[var(--accent-soft-fg)]">
                                  {r.flavourCode}
                                </span>
                                <span className="ml-2 text-[var(--text-secondary)]">{r.productName}</span>
                              </span>
                              <span className="shrink-0 tabular-nums text-xs">
                                {r.rawKg.toFixed(1)} kg
                                {r.wipKg > 0 && (
                                  <span className="ml-1.5 font-medium text-[var(--warn)]">
                                    +{r.wipKg.toFixed(1)} wip
                                  </span>
                                )}
                              </span>
                            </div>
                            <div className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-[var(--app-bg-tint)]">
                              <div
                                className="bar-fill h-full bg-[var(--accent)]"
                                style={{
                                  width: `${(r.rawKg / maxLiveTotal) * 100}%`,
                                  animationDelay: `${200 + i * 50}ms`,
                                }}
                              />
                              <div
                                className="bar-fill h-full bg-[var(--warn)]"
                                style={{
                                  width: `${(r.wipKg / maxLiveTotal) * 100}%`,
                                  animationDelay: `${200 + i * 50}ms`,
                                }}
                              />
                            </div>
                            <span className="sr-only">{total.toFixed(1)} kg total</span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
                <div className="card p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[var(--text-secondary)]">Packed stock</span>
                    <Cube size={16} weight="duotone" className="text-[var(--text-muted)]" />
                  </div>
                  {live.bySku.length === 0 ? (
                    <p className="mt-3 text-sm text-[var(--text-muted)]">No packed stock.</p>
                  ) : (
                    <ul className="mt-2.5 space-y-2">
                      {live.bySku.slice(0, 8).map((p, i) => (
                        <li key={p.sku}>
                          <div className="flex items-baseline justify-between gap-2 text-sm">
                            <span className="font-mono text-xs text-[var(--accent-soft-fg)]">{p.sku}</span>
                            <span className="shrink-0 font-medium tabular-nums">
                              {p.remaining.toLocaleString()}
                            </span>
                          </div>
                          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--app-bg-tint)]">
                            <div
                              className="bar-fill h-full bg-[var(--c-violet)]"
                              style={{
                                width: `${(p.remaining / maxSku) * 100}%`,
                                animationDelay: `${200 + i * 50}ms`,
                              }}
                            />
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
              <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
                &quot;wip&quot; is bulk checked out for packing that hasn&apos;t been returned yet — on the
                floor, not lost.
              </p>
            </Section>
          )}

          {/* By item */}
          <Section title="By item" delay={200}>
            {byItem.length === 0 ? (
              <p className="mt-2 text-sm text-[var(--text-muted)]">No activity in this range.</p>
            ) : (
              <div className="mt-2 overflow-x-auto rounded-[14px] border border-[var(--panel-border)] bg-[var(--panel-bg)] shadow-[var(--shadow-sm)]">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[var(--panel-border)] text-left text-xs text-[var(--text-muted)]">
                      <th className="px-3 py-2.5 font-medium">Item</th>
                      <th className="px-3 py-2.5 text-right font-medium">Lots</th>
                      <th className="px-3 py-2.5 font-medium">Kg received</th>
                      <th className="px-3 py-2.5 text-right font-medium">Accepted</th>
                      <th className="px-3 py-2.5 text-right font-medium">Runs</th>
                      <th className="px-3 py-2.5 text-right font-medium">Bags</th>
                    </tr>
                  </thead>
                  <tbody>
                    {byItem.map((r) => (
                      <tr
                        key={r.flavourCode}
                        className="border-t border-[var(--panel-border)] transition-colors hover:bg-[var(--app-bg-tint)]"
                      >
                        <td className="px-3 py-2.5">
                          <span className="font-mono text-xs text-[var(--accent-soft-fg)]">{r.flavourCode}</span>
                          <span className="ml-2 text-[var(--text-secondary)]">{r.productName}</span>
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{r.lotsRegistered}</td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <span className="w-10 shrink-0 text-right tabular-nums">
                              {r.kgReceived.toFixed(0)}
                            </span>
                            <span className="h-1.5 min-w-16 flex-1 overflow-hidden rounded-full bg-[var(--app-bg-tint)]">
                              <span
                                className="bar-fill block h-full rounded-full bg-[var(--c-blue)]"
                                style={{ width: `${(r.kgReceived / maxItemKg) * 100}%` }}
                              />
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{r.lotsAccepted}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{r.packingRuns || "—"}</td>
                        <td className="px-3 py-2.5 text-right font-medium tabular-nums">
                          {r.bagsFilled || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Section>

          {/* By vendor */}
          <Section title="By vendor" delay={240}>
            {byVendor.length === 0 ? (
              <p className="mt-2 text-sm text-[var(--text-muted)]">No activity in this range.</p>
            ) : (
              <div className="mt-2 overflow-x-auto rounded-[14px] border border-[var(--panel-border)] bg-[var(--panel-bg)] shadow-[var(--shadow-sm)]">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[var(--panel-border)] text-left text-xs text-[var(--text-muted)]">
                      <th className="px-3 py-2.5 font-medium">Vendor</th>
                      <th className="px-3 py-2.5 text-right font-medium">Lots</th>
                      <th className="px-3 py-2.5 font-medium">Kg received</th>
                      <th className="px-3 py-2.5 text-right font-medium">Accepted</th>
                      <th className="px-3 py-2.5 text-right font-medium">Held</th>
                      <th className="px-3 py-2.5 text-right font-medium">Rejected</th>
                    </tr>
                  </thead>
                  <tbody>
                    {byVendor.map((r) => (
                      <tr
                        key={r.vendorCode}
                        className="border-t border-[var(--panel-border)] transition-colors hover:bg-[var(--app-bg-tint)]"
                      >
                        <td className="px-3 py-2.5 font-mono text-xs text-[var(--accent-soft-fg)]">
                          {r.vendorCode}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{r.lotsRegistered}</td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <span className="w-10 shrink-0 text-right tabular-nums">
                              {r.kgReceived.toFixed(0)}
                            </span>
                            <span className="h-1.5 min-w-16 flex-1 overflow-hidden rounded-full bg-[var(--app-bg-tint)]">
                              <span
                                className="bar-fill block h-full rounded-full bg-[var(--c-teal)]"
                                style={{ width: `${(r.kgReceived / maxVendorKg) * 100}%` }}
                              />
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{r.lotsAccepted}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{r.lotsHeld || "—"}</td>
                        <td
                          className={`px-3 py-2.5 text-right tabular-nums ${
                            r.lotsRejected > 0 ? "font-medium text-[var(--danger)]" : ""
                          }`}
                        >
                          {r.lotsRejected || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Section>
        </>
      )}

      {/* Deeper views */}
      <Section title="Deeper views" delay={280}>
        <div className="mt-2 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {[
            { href: "/admin/stock", label: "Stock & batch age", Icon: Stack, tone: "blue" as Tone },
            { href: "/admin/trace", label: "Trace search", Icon: MagnifyingGlass, tone: "violet" as Tone },
            { href: "/admin/alerts", label: "Alerts & flags", Icon: Flag, tone: "warn" as Tone },
            { href: "/admin/output", label: "Daily output", Icon: ChartLine, tone: "teal" as Tone },
            { href: "/admin/edit", label: "Edit past entries", Icon: PencilSimple, tone: "rose" as Tone },
          ].map((l) => (
            <Link key={l.href} href={l.href} className="block">
              <div className="card-link flex items-center gap-2.5 p-3">
                <span className={`flex h-8 w-8 items-center justify-center rounded-[9px] ${toneSoftBg[l.tone]}`}>
                  <l.Icon size={16} weight="duotone" />
                </span>
                <span className="min-w-0 flex-1 text-sm font-medium leading-snug">{l.label}</span>
                <ArrowRight size={13} weight="bold" className="shrink-0 text-[var(--text-faint)]" />
              </div>
            </Link>
          ))}
        </div>
      </Section>
    </>
  );
}

function WasteBig({ kg }: { kg: number }) {
  const v = useCountUp(kg, 1);
  return <span className="text-3xl font-semibold tracking-tight tabular-nums">{v}</span>;
}
function WastePct({ pct }: { pct: number }) {
  const v = useCountUp(pct, 2);
  return <>{v}</>;
}

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}
function daysAgoStr(n: number) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}
