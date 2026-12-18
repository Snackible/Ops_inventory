"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import {
  ChartLine,
  ArrowRight,
  Images,
  WarningCircle,
  CheckCircle,
  Clock,
  CalendarX,
  Cube,
  Stack,
  Trash,
  MagnifyingGlass,
  Flag,
  PencilSimple,
  ArrowUUpLeft,
  PauseCircle,
} from "@phosphor-icons/react";
import type { Icon } from "@phosphor-icons/react";
import type {
  AnalyticsSummary,
  AttentionSummary,
  ItemBreakdownRow,
  VendorBreakdownRow,
  WastageSummary,
  StockHealthRow,
  PcsLotRow,
  DailySeriesPoint,
} from "@/lib/admin";
import { toneBar, toneSoftBg, toneText, type Tone } from "@/lib/tone";
import { useCountUp } from "@/lib/useCountUp";

// The admin dashboard. Three questions, in the order an admin asks them:
//   1. What is waiting on me?            (Needs attention — not date-bound)
//   2. What do we have right now?        (Stock — not date-bound)
//   3. How is the selected period going? (Inflow, packing, by item, by vendor)
// Data is fetched on the server (admin/page.tsx); this file is presentation.

export interface StockHealth {
  items: StockHealthRow[];
  totalRawKg: number;
  totalWipKg: number;
  packedUnits: number;
  pcsLots: PcsLotRow[];
}

interface Props {
  from: string;
  to: string;
  dbReady: boolean;
  summary: AnalyticsSummary | null;
  attention: AttentionSummary | null;
  stock: StockHealth | null;
  byItem: ItemBreakdownRow[];
  byVendor: VendorBreakdownRow[];
  wastage: WastageSummary | null;
  series: DailySeriesPoint[];
}

const n0 = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 0 });
const n1 = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 1 });
const money = (n: number) => `₹${n0(n)}`;

function age(hours: number | null): string {
  if (hours == null) return "";
  if (hours < 1) return "under an hour";
  if (hours < 48) return `${Math.round(hours)}h`;
  return `${Math.round(hours / 24)} days`;
}

function shortDate(d: string): string {
  return new Date(`${d}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function lossTone(pct: number): Tone {
  if (pct >= 2.5) return "danger";
  if (pct >= 1) return "warn";
  return "ok";
}

function Section({
  title,
  hint,
  delay = 0,
  children,
}: {
  title: string;
  hint?: string;
  delay?: number;
  children: ReactNode;
}) {
  return (
    <section className="reveal mt-8" style={{ animationDelay: `${delay}ms` }}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="eyebrow">{title}</h2>
        {hint && <span className="text-[11px] text-[var(--text-muted)]">{hint}</span>}
      </div>
      {children}
    </section>
  );
}

function Count({ value, decimals = 0 }: { value: number; decimals?: number }) {
  const v = useCountUp(value, decimals);
  return <>{v}</>;
}

// ── 1. Needs attention ──────────────────────────────────────────────────────

interface AttentionItem {
  key: string;
  tone: Tone;
  Icon: Icon;
  title: string;
  detail: string;
  href: string;
  cta: string;
}

function buildAttention(a: AttentionSummary, flaggedRuns: number): AttentionItem[] {
  const out: AttentionItem[] = [];
  if (a.pending.count > 0) {
    const stale = (a.pending.oldestHours ?? 0) > 48;
    out.push({
      key: "pending",
      tone: stale ? "danger" : "warn",
      Icon: Clock,
      title: `${a.pending.count} ${a.pending.count === 1 ? "lot is" : "lots are"} waiting for an arrival check`,
      detail: `Oldest has waited ${age(a.pending.oldestHours)}. Nothing in it can be packed until it is checked.`,
      href: "/inward",
      cta: "Check arrivals",
    });
  }
  if (a.held > 0) {
    out.push({
      key: "held",
      tone: "warn",
      Icon: PauseCircle,
      title: `${a.held} ${a.held === 1 ? "lot is" : "lots are"} on hold`,
      detail: "Decide whether to accept or reject, so the stock is not stuck.",
      href: "/inward",
      cta: "Review holds",
    });
  }
  if (a.openRuns.count > 0) {
    const stale = (a.openRuns.oldestHours ?? 0) > 72;
    out.push({
      key: "runs",
      tone: stale ? "danger" : "warn",
      Icon: Cube,
      title: `${a.openRuns.count} packing ${a.openRuns.count === 1 ? "run is" : "runs are"} still out on the floor`,
      detail: `${a.openRuns.oldestRun ?? "Oldest"} has been out ${age(a.openRuns.oldestHours)}. Bulk checked out is not counted as stock until it is returned.`,
      href: "/pack",
      cta: "Open packing",
    });
  }
  const past = a.expiring.filter((l) => l.daysLeft < 0);
  const soon = a.expiring.filter((l) => l.daysLeft >= 0);
  if (past.length > 0) {
    out.push({
      key: "expired",
      tone: "danger",
      Icon: CalendarX,
      title: `${past.length} ${past.length === 1 ? "lot is" : "lots are"} past best-before with stock left`,
      detail: past
        .slice(0, 3)
        .map((l) => `${l.batchCode} (${n1(l.remainingKg)} kg, ${Math.abs(l.daysLeft)}d over)`)
        .join(" · "),
      href: "/admin/stock",
      cta: "See stock age",
    });
  }
  if (soon.length > 0) {
    out.push({
      key: "soon",
      tone: "warn",
      Icon: CalendarX,
      title: `${soon.length} ${soon.length === 1 ? "lot reaches" : "lots reach"} best-before within 30 days`,
      detail: soon
        .slice(0, 3)
        .map((l) => `${l.batchCode} (${n1(l.remainingKg)} kg, ${l.daysLeft}d left)`)
        .join(" · "),
      href: "/admin/stock",
      cta: "See stock age",
    });
  }
  if (flaggedRuns > 0) {
    out.push({
      key: "loss",
      tone: "danger",
      Icon: Trash,
      title: `${flaggedRuns} packing ${flaggedRuns === 1 ? "run" : "runs"} lost more than 1% in this period`,
      detail: "Weight in, minus bags packed and leftover, was higher than the target.",
      href: "/admin/alerts",
      cta: "See flags",
    });
  }
  if (a.rtoOpen > 0) {
    out.push({
      key: "rto",
      tone: "warn",
      Icon: ArrowUUpLeft,
      title: `${a.rtoOpen} RTO ${a.rtoOpen === 1 ? "case is" : "cases are"} still open`,
      detail: "Returned orders that have not been closed out yet.",
      href: "/rto",
      cta: "Open RTO",
    });
  }
  return out;
}

function AttentionList({ items }: { items: AttentionItem[] }) {
  if (items.length === 0) {
    return (
      <div className="card mt-2 flex items-center gap-3 p-4">
        <span className={`flex h-9 w-9 items-center justify-center rounded-[10px] ${toneSoftBg.ok}`}>
          <CheckCircle size={18} weight="duotone" />
        </span>
        <div>
          <div className="text-sm font-medium">Nothing is waiting on you</div>
          <div className="text-xs text-[var(--text-muted)]">
            Every lot is checked, no packing run is out, and no stock is near its best-before date.
          </div>
        </div>
      </div>
    );
  }
  return (
    <ul className="mt-2 grid gap-2 lg:grid-cols-2">
      {items.map((it, i) => (
        <li key={it.key} className="reveal" style={{ animationDelay: `${60 + i * 40}ms` }}>
          <Link href={it.href} className="card-link flex h-full items-start gap-3 p-3.5">
            <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] ${toneSoftBg[it.tone]}`}>
              <it.Icon size={16} weight="duotone" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium leading-snug">{it.title}</span>
              <span className="mt-0.5 block text-xs leading-relaxed text-[var(--text-muted)]">{it.detail}</span>
            </span>
            <span className={`mt-1 hidden shrink-0 items-center gap-1 text-xs font-medium sm:flex ${toneText[it.tone]}`}>
              {it.cta}
              <ArrowRight size={12} weight="bold" />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

// ── 2. Stock right now ──────────────────────────────────────────────────────

function BigStat({ label, value, unit, tone, delay }: { label: string; value: number; unit: string; tone: Tone; delay: number }) {
  return (
    <div className="card reveal p-3.5" style={{ animationDelay: `${delay}ms` }}>
      <div className="flex items-center gap-1.5">
        <span className={`h-1.5 w-1.5 rounded-full ${toneBar[tone]}`} aria-hidden />
        <span className="text-xs text-[var(--text-muted)]">{label}</span>
      </div>
      <div className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums">
        <Count value={value} />
      </div>
      <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">{unit}</div>
    </div>
  );
}

function bbTone(days: number | null): Tone | null {
  if (days == null) return null;
  if (days < 0) return "danger";
  if (days <= 30) return "warn";
  return null;
}

function StockSection({ stock }: { stock: StockHealth }) {
  const max = Math.max(1, ...stock.items.map((r) => r.rawKg + r.wipKg));
  const pcsTotal = stock.pcsLots.reduce((s, l) => s + l.pcs, 0);
  return (
    <Section title="Stock right now" hint="As of this moment, whatever dates are selected" delay={100}>
      <div className="mt-2 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <BigStat label="Bulk in the store" value={Math.round(stock.totalRawKg)} unit="kg, accepted lots" tone="blue" delay={120} />
        <BigStat label="Out on the floor" value={Math.round(stock.totalWipKg)} unit="kg checked out for packing" tone="warn" delay={150} />
        <BigStat label="Packed" value={stock.packedUnits} unit="bags ready" tone="violet" delay={180} />
        <BigStat label="Counted in pieces" value={pcsTotal} unit={`pcs in ${stock.pcsLots.length} accepted ${stock.pcsLots.length === 1 ? "lot" : "lots"}`} tone="teal" delay={210} />
      </div>

      {stock.items.length === 0 ? (
        <p className="mt-3 text-sm text-[var(--text-muted)]">No bulk stock in the store or on the floor.</p>
      ) : (
        <div className="card mt-2.5 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--panel-border)] text-left text-xs text-[var(--text-muted)]">
                <th className="px-3 py-2.5 font-medium">Item</th>
                <th className="px-3 py-2.5 font-medium">Bulk kg</th>
                <th className="px-3 py-2.5 text-right font-medium">Lots</th>
                <th className="px-3 py-2.5 text-right font-medium">Oldest</th>
                <th className="px-3 py-2.5 font-medium">Earliest best-before</th>
              </tr>
            </thead>
            <tbody>
              {stock.items.map((r) => {
                const tone = bbTone(r.daysToBestBefore);
                return (
                  <tr key={r.flavourCode} className="border-t border-[var(--panel-border)] transition-colors hover:bg-[var(--app-bg-tint)]">
                    <td className="px-3 py-2.5">
                      <span className="font-mono text-xs text-[var(--accent-soft-fg)]">{r.flavourCode}</span>
                      <span className="ml-2 text-[var(--text-secondary)]">{r.productName}</span>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className="w-14 shrink-0 text-right tabular-nums">{n1(r.rawKg)}</span>
                        <span className="flex h-1.5 min-w-16 flex-1 overflow-hidden rounded-full bg-[var(--app-bg-tint)]">
                          <span className="bar-fill block h-full bg-[var(--c-blue)]" style={{ width: `${(r.rawKg / max) * 100}%` }} />
                          <span className="bar-fill block h-full bg-[var(--warn)]" style={{ width: `${(r.wipKg / max) * 100}%` }} />
                        </span>
                        {r.wipKg > 0 && (
                          <span className="shrink-0 text-xs font-medium text-[var(--warn)]">+{n1(r.wipKg)} out</span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{r.lots || "—"}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{r.lots ? `${r.oldestDays}d` : "—"}</td>
                    <td className="px-3 py-2.5">
                      {r.nextBestBefore ? (
                        <span className={tone ? `font-medium ${toneText[tone]}` : "text-[var(--text-secondary)]"}>
                          {shortDate(r.nextBestBefore)}
                          <span className="ml-1.5 text-xs font-normal text-[var(--text-muted)]">
                            {r.daysToBestBefore! < 0 ? `${Math.abs(r.daysToBestBefore!)}d past` : `${r.daysToBestBefore}d left`}
                          </span>
                        </span>
                      ) : (
                        <span className="text-[var(--text-faint)]">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {stock.pcsLots.length > 0 && (
        <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
          Pieces lots ({stock.pcsLots.map((l) => `${l.batchCode} · ${n0(l.pcs)} pcs`).join(", ")}) are counted, not weighed, so
          they are not in the kg table.
        </p>
      )}
    </Section>
  );
}

// ── 3. Selected period ──────────────────────────────────────────────────────

function StatusBar({ lots }: { lots: AnalyticsSummary["inward"]["lots"] }) {
  const total = lots.accepted + lots.pending + lots.held;
  const parts: { key: string; label: string; n: number; tone: Tone }[] = [
    { key: "a", label: "Accepted", n: lots.accepted, tone: "ok" },
    { key: "p", label: "Waiting for check", n: lots.pending, tone: "blue" },
    { key: "h", label: "On hold", n: lots.held, tone: "warn" },
  ];
  return (
    <div className="mt-3">
      <div className="flex h-2.5 overflow-hidden rounded-full bg-[var(--app-bg-tint)]">
        {parts.map((p) =>
          p.n > 0 ? (
            <span key={p.key} className={`bar-fill block h-full ${toneBar[p.tone]}`} style={{ width: `${(p.n / total) * 100}%` }} title={`${p.label}: ${p.n}`} />
          ) : null,
        )}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--text-muted)]">
        {parts.map((p) => (
          <li key={p.key} className="flex items-center gap-1.5">
            <span className={`h-1.5 w-1.5 rounded-full ${toneBar[p.tone]}`} aria-hidden />
            {p.label} <span className="font-medium tabular-nums text-[var(--text-primary)]">{p.n}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function InflowCard({ summary }: { summary: AnalyticsSummary }) {
  const { inward } = summary;
  return (
    <div className="card p-4">
      <span className="eyebrow">Inward</span>
      {inward.registered === 0 ? (
        <p className="mt-3 text-sm text-[var(--text-muted)]">No lots were registered in this period.</p>
      ) : (
        <>
          <div className="mt-2 flex flex-wrap items-baseline gap-x-5 gap-y-1">
            <div>
              <span className="text-3xl font-semibold tracking-tight tabular-nums">
                <Count value={inward.kgReceived} decimals={inward.kgReceived < 100 ? 1 : 0} />
              </span>
              <span className="ml-1 text-sm text-[var(--text-muted)]">kg</span>
            </div>
            {inward.pcsReceived > 0 && (
              <div>
                <span className="text-xl font-semibold tabular-nums">
                  <Count value={inward.pcsReceived} />
                </span>
                <span className="ml-1 text-sm text-[var(--text-muted)]">pcs</span>
              </div>
            )}
          </div>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            across {inward.registered} {inward.registered === 1 ? "lot" : "lots"}
            {inward.lots.rejected > 0 && <span className="text-[var(--text-faint)]"> · {inward.lots.rejected} rejected, not counted</span>}
          </p>
          <StatusBar lots={inward.lots} />
        </>
      )}
    </div>
  );
}

function PackingCard({ summary, wastage }: { summary: AnalyticsSummary; wastage: WastageSummary | null }) {
  const runs = summary.packing.runs;
  const pct = wastage?.avgLossPct ?? 0;
  const tone = lossTone(pct);
  return (
    <div className="card p-4">
      <div className="flex items-start justify-between">
        <span className="eyebrow">Packing</span>
        {runs > 0 && wastage && (
          <span className={`flex h-7 w-7 items-center justify-center rounded-[9px] ${toneSoftBg[tone]}`}>
            <Trash size={15} weight="duotone" />
          </span>
        )}
      </div>
      {runs === 0 ? (
        <p className="mt-3 text-sm text-[var(--text-muted)]">No packing runs were completed in this period.</p>
      ) : (
        <>
          <div className="mt-2 flex flex-wrap items-baseline gap-x-5 gap-y-1">
            <div>
              <span className="text-3xl font-semibold tracking-tight tabular-nums">
                <Count value={summary.packing.bagsFilled} />
              </span>
              <span className="ml-1 text-sm text-[var(--text-muted)]">bags</span>
            </div>
            <span className="text-sm text-[var(--text-muted)]">
              from {runs} {runs === 1 ? "run" : "runs"}
            </span>
          </div>
          {wastage && (
            <>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                <span className={`font-semibold ${toneText[tone]}`}>{pct.toFixed(1)}% lost</span> ({n1(wastage.totalLossKg)} kg of{" "}
                {n1(wastage.totalConsumedKg)} kg used)
                {wastage.flaggedRuns > 0 && (
                  <>
                    {" "}
                    · <span className="font-semibold text-[var(--danger)]">{wastage.flaggedRuns} over 1%</span>
                  </>
                )}
                {wastage.rtoPackagingScrapped > 0 && <> · {wastage.rtoPackagingScrapped} packaging scrapped (RTO)</>}
              </p>
              <div className="mt-3">
                <div className="relative h-2 overflow-hidden rounded-full bg-[var(--app-bg-tint)]">
                  <div className={`bar-fill h-full rounded-full ${toneBar[tone]}`} style={{ width: `${Math.max(2, Math.min(100, (pct / 5) * 100))}%` }} />
                  <span className="absolute top-0 h-full w-px bg-[var(--text-faint)]" style={{ left: "20%" }} aria-hidden />
                </div>
                <div className="mt-1 flex justify-between text-[10px] text-[var(--text-faint)]">
                  <span>0%</span>
                  <span>1% target</span>
                  <span>5%+</span>
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

function DailyBars({
  points,
  pick,
  tone,
  label,
  unit,
}: {
  points: DailySeriesPoint[];
  pick: (p: DailySeriesPoint) => number;
  tone: Tone;
  label: string;
  unit: string;
}) {
  const max = Math.max(...points.map(pick), 0);
  const total = points.reduce((s, p) => s + pick(p), 0);
  const active = points.filter((p) => pick(p) > 0).length;
  return (
    <div>
      <div className="flex items-baseline justify-between text-xs">
        <span className="font-medium text-[var(--text-secondary)]">{label}</span>
        <span className="text-[var(--text-muted)]">
          {n0(total)} {unit} · {active} active {active === 1 ? "day" : "days"}
        </span>
      </div>
      {max === 0 ? (
        <p className="mt-2 text-xs text-[var(--text-muted)]">Nothing in this period.</p>
      ) : (
        <div
          className="mt-2 flex h-20 items-end gap-px"
          role="img"
          aria-label={`${label}: ${n0(total)} ${unit} over ${points.length} days, busiest day ${n0(max)}`}
        >
          {points.map((p) => {
            const v = pick(p);
            return (
              <span
                key={p.day}
                className="group relative flex h-full flex-1 items-end"
                title={`${shortDate(p.day)}: ${n0(v)} ${unit}`}
              >
                <span
                  className={`block w-full rounded-t-[2px] ${v > 0 ? toneBar[tone] : "bg-[var(--panel-border)]"}`}
                  style={{ height: v > 0 ? `${Math.max(6, (v / max) * 100)}%` : "2px" }}
                />
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}

function PeriodSection({
  from,
  to,
  summary,
  wastage,
  series,
}: {
  from: string;
  to: string;
  summary: AnalyticsSummary;
  wastage: WastageSummary | null;
  series: DailySeriesPoint[];
}) {
  const s = series;
  return (
    <Section title="This period" hint={`${shortDate(from)} to ${shortDate(to)}`} delay={160}>
      <div className="mt-2 grid gap-2.5 lg:grid-cols-2">
        <InflowCard summary={summary} />
        <PackingCard summary={summary} wastage={wastage} />
      </div>
      {s.length > 1 && (
        <div className="card mt-2.5 grid gap-5 p-4 sm:grid-cols-2">
          <DailyBars points={s} pick={(p) => p.kgReceived} tone="blue" label="Kg received per day" unit="kg" />
          <DailyBars points={s} pick={(p) => p.bagsFilled} tone="violet" label="Bags packed per day" unit="bags" />
        </div>
      )}
    </Section>
  );
}

// ── By item / by vendor ─────────────────────────────────────────────────────

function Amount({ kg, pcs }: { kg: number; pcs: number }) {
  if (kg === 0 && pcs === 0) return <span className="text-[var(--text-faint)]">—</span>;
  return (
    <span className="tabular-nums">
      {kg > 0 && <>{n1(kg)} kg</>}
      {kg > 0 && pcs > 0 && <span className="text-[var(--text-faint)]"> + </span>}
      {pcs > 0 && <>{n0(pcs)} pcs</>}
    </span>
  );
}

function ByItemSection({ byItem, wastage }: { byItem: ItemBreakdownRow[]; wastage: WastageSummary | null }) {
  const loss = new Map(wastage?.byItem.map((w) => [w.flavourCode, w]) ?? []);
  return (
    <Section title="By item" hint="Lots registered in this period" delay={200}>
      {byItem.length === 0 ? (
        <p className="mt-2 text-sm text-[var(--text-muted)]">No activity in this period.</p>
      ) : (
        <div className="card mt-2 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--panel-border)] text-left text-xs text-[var(--text-muted)]">
                <th className="px-3 py-2.5 font-medium">Item</th>
                <th className="px-3 py-2.5 font-medium">Received</th>
                <th className="px-3 py-2.5 text-right font-medium">Lots</th>
                <th className="px-3 py-2.5 text-right font-medium">Bags packed</th>
                <th className="px-3 py-2.5 text-right font-medium">Loss</th>
              </tr>
            </thead>
            <tbody>
              {byItem.map((r) => {
                const w = loss.get(r.flavourCode);
                return (
                  <tr key={r.flavourCode} className="border-t border-[var(--panel-border)] transition-colors hover:bg-[var(--app-bg-tint)]">
                    <td className="px-3 py-2.5">
                      <span className="font-mono text-xs text-[var(--accent-soft-fg)]">{r.flavourCode}</span>
                      <span className="ml-2 text-[var(--text-secondary)]">{r.productName}</span>
                    </td>
                    <td className="px-3 py-2.5">
                      <Amount kg={r.kgReceived} pcs={r.pcsReceived} />
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {r.lotsRegistered}
                    </td>
                    <td className="px-3 py-2.5 text-right font-medium tabular-nums">{r.bagsFilled ? n0(r.bagsFilled) : "—"}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {w && w.consumedKg > 0 ? (
                        <span className={`font-medium ${toneText[lossTone(w.lossPct)]}`}>
                          {w.lossPct.toFixed(1)}%<span className="ml-1 text-xs font-normal text-[var(--text-muted)]">{n1(w.lossKg)} kg</span>
                        </span>
                      ) : (
                        <span className="text-[var(--text-faint)]">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

function ByVendorSection({ byVendor }: { byVendor: VendorBreakdownRow[] }) {
  return (
    <Section title="By vendor" hint="Lots registered in this period" delay={240}>
      {byVendor.length === 0 ? (
        <p className="mt-2 text-sm text-[var(--text-muted)]">No activity in this period.</p>
      ) : (
        <div className="card mt-2 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--panel-border)] text-left text-xs text-[var(--text-muted)]">
                <th className="px-3 py-2.5 font-medium">Vendor</th>
                <th className="px-3 py-2.5 font-medium">Received</th>
                <th className="px-3 py-2.5 text-right font-medium">Lots</th>
                <th className="px-3 py-2.5 text-right font-medium">On hold</th>
              </tr>
            </thead>
            <tbody>
              {byVendor.map((r) => (
                <tr key={r.vendorCode} className="border-t border-[var(--panel-border)] transition-colors hover:bg-[var(--app-bg-tint)]">
                  <td className="px-3 py-2.5">
                    <span className="font-mono text-xs text-[var(--accent-soft-fg)]">{r.vendorCode}</span>
                    {r.vendorName && <span className="ml-2 text-[var(--text-secondary)]">{r.vendorName}</span>}
                  </td>
                  <td className="px-3 py-2.5">
                    <Amount kg={r.kgReceived} pcs={r.pcsReceived} />
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{r.lotsRegistered}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{r.lotsHeld || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

// Hampers, QC, dispatch and RTO are downstream of the floor. They only get a
// line when something happened in the period, so an unused module does not
// fill the page with zeros.
function DownstreamLine({ summary }: { summary: AnalyticsSummary }) {
  const { hampers, dispatch, rto } = summary;
  const bits: string[] = [];
  if (hampers.submitted > 0)
    bits.push(
      `${hampers.submitted} ${hampers.submitted === 1 ? "hamper batch" : "hamper batches"} sent to QC` +
        (hampers.qcPassRate !== null ? ` (${Math.round(hampers.qcPassRate)}% passed)` : ""),
    );
  if (dispatch.count > 0) bits.push(`${dispatch.count} ${dispatch.count === 1 ? "dispatch" : "dispatches"} logged`);
  if (rto.cases > 0) bits.push(`${rto.cases} RTO ${rto.cases === 1 ? "case" : "cases"}${rto.netLoss > 0 ? `, ${money(rto.netLoss)} net loss` : ""}`);
  if (bits.length === 0) return null;
  return <p className="mt-3 text-xs text-[var(--text-muted)]">Also in this period: {bits.join(" · ")}.</p>;
}

// ── Page ────────────────────────────────────────────────────────────────────

export default function AdminDashboard({
  from,
  to,
  dbReady,
  summary,
  attention,
  stock,
  byItem,
  byVendor,
  wastage,
  series,
}: Props) {
  const field = "field px-2.5 py-1.5 text-xs";
  const ranges = [
    { label: "Today", from: todayStr(), to: todayStr() },
    { label: "7 days", from: daysAgoStr(7), to: todayStr() },
    { label: "30 days", from: daysAgoStr(30), to: todayStr() },
    { label: "90 days", from: daysAgoStr(90), to: todayStr() },
  ];
  const attentionItems = attention ? buildAttention(attention, wastage?.flaggedRuns ?? 0) : [];

  return (
    <>
      <header className="reveal flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[1.75rem] font-semibold leading-tight tracking-tight">Dashboard</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">What needs you, what is in stock, and how the period is going.</p>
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

      {!dbReady ? (
        <div className="reveal mt-6 flex gap-3 rounded-[14px] border border-[var(--warn)] bg-[var(--warn-soft-bg)] p-4">
          <WarningCircle size={20} weight="fill" className="mt-0.5 shrink-0 text-[var(--warn)]" />
          <p className="text-sm text-[var(--text-secondary)]">
            <span className="font-semibold text-[var(--warn)]">Database not connected.</span> Numbers will appear once it&apos;s reachable.
          </p>
        </div>
      ) : (
        <>
          {attention && (
            <Section title="Needs attention" hint="Right now" delay={40}>
              <AttentionList items={attentionItems} />
            </Section>
          )}

          {stock && <StockSection stock={stock} />}

          {/* Date range controls the period sections below */}
          <form method="get" className="reveal mt-8 flex flex-wrap items-end gap-2" style={{ animationDelay: "140ms" }}>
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

          {summary && (
            <>
              <PeriodSection from={from} to={to} summary={summary} wastage={wastage} series={series} />
              <DownstreamLine summary={summary} />
            </>
          )}
          <ByItemSection byItem={byItem} wastage={wastage} />
          <ByVendorSection byVendor={byVendor} />
        </>
      )}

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

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}
function daysAgoStr(n: number) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}
