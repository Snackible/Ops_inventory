"use client";

import { useId } from "react";
import { Package, Cube, Gift, SealCheck, Truck, ChartLine } from "@phosphor-icons/react";
import { toneBar, toneSoftBg, toneVarName, type Tone } from "@/lib/tone";
import { useCountUp, usePrefersReducedMotion } from "@/lib/useCountUp";

// Server page components (inward/pack/hampers/qc/dispatch) fetch the numbers
// and render this panel, but can't hand it a component reference across the
// server/client boundary — a function prop isn't serializable in the RSC
// payload. A string key sidesteps that; the actual icon components only ever
// live on this, the client side.
const ICONS = { Package, Cube, Gift, SealCheck, Truck, ChartLine } as const;
export type OverviewIconName = keyof typeof ICONS;

// The bold "Overview" device established on the Admin dashboard: one unified
// panel — icon-chip header, a hero number, a row of inline (card-less) stats,
// and a real trend line — instead of a grid of same-size stat cards. Shared
// so every module (inward, pack, hampers, qc, dispatch, admin) gets the same
// device in its own tone rather than a bespoke rebuild per page.

export interface OverviewStat {
  label: string;
  value: number;
  decimals?: number;
  suffix?: string;
  unit?: string;
  text?: string; // overrides the counted value (e.g. "—")
  tone: Tone;
}

export interface OverviewPoint {
  day: string; // YYYY-MM-DD
  value: number;
}

function InlineStat({ label, value, decimals = 0, suffix = "", unit, text, tone, delay = 0 }: OverviewStat & { delay?: number }) {
  const counted = useCountUp(value, decimals);
  return (
    <div className="reveal" style={{ animationDelay: `${delay}ms` }}>
      <div className="flex items-center gap-1.5">
        <span className={`h-1.5 w-1.5 rounded-full ${toneBar[tone]}`} aria-hidden />
        <span className="text-xs text-[var(--text-muted)]">{label}</span>
      </div>
      <div className="mt-0.5 text-xl font-semibold leading-none tracking-tight tabular-nums">
        {text ?? counted}
        {!text && suffix}
      </div>
      {unit && <div className="mt-1 text-[11px] text-[var(--text-muted)]">{unit}</div>}
    </div>
  );
}

function HeroNumber({ value, decimals = 0, color }: { value: number; decimals?: number; color: string }) {
  const counted = useCountUp(value, decimals);
  return (
    <div className="mt-1 text-4xl font-semibold tracking-tight tabular-nums" style={{ color }}>
      {counted}
    </div>
  );
}

function formatDay(d: string) {
  return new Date(`${d}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function TrendChart({ points, tone, gradientId }: { points: OverviewPoint[]; tone: Tone; gradientId: string }) {
  const reduced = usePrefersReducedMotion();
  const color = `var(${toneVarName[tone]})`;
  const W = 600;
  const H = 128;
  const PAD = 6;
  const max = Math.max(1, ...points.map((p) => p.value));
  const stepX = points.length > 1 ? (W - PAD * 2) / (points.length - 1) : 0;
  const xy = points.map((p, i) => {
    const x = PAD + i * stepX;
    const y = H - PAD - (p.value / max) * (H - PAD * 2);
    return [x, y] as const;
  });
  const linePath = xy.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const last = xy[xy.length - 1];
  const first = xy[0];
  const areaPath = `${linePath} L${last[0].toFixed(1)},${H - PAD} L${first[0].toFixed(1)},${H - PAD} Z`;

  return (
    <div className="relative mt-3">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-32 w-full" aria-hidden>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.32" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((f) => (
          <line
            key={f}
            x1={PAD}
            x2={W - PAD}
            y1={H - PAD - (H - PAD * 2) * f}
            y2={H - PAD - (H - PAD * 2) * f}
            stroke="var(--panel-border)"
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        <path
          d={areaPath}
          fill={`url(#${gradientId})`}
          className={reduced ? undefined : "reveal-fade"}
          style={{ animationDelay: "180ms" }}
        />
        <path
          d={linePath}
          fill="none"
          stroke={color}
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
        <circle cx={last[0]} cy={last[1]} r={4} fill={color} stroke="var(--panel-bg)" strokeWidth={2} />
      </svg>
      <div className="mt-1.5 flex justify-between text-[10px] text-[var(--text-faint)]">
        <span>{formatDay(points[0].day)}</span>
        <span>{formatDay(points[points.length - 1].day)}</span>
      </div>
    </div>
  );
}

export default function OverviewPanel({
  iconName,
  tone,
  title,
  subtitle,
  hero,
  stats,
  series,
  seriesLabel,
  seriesTotal,
  emptyLabel,
  delay = 0,
}: {
  iconName: OverviewIconName;
  tone: Tone;
  title: string;
  subtitle: string;
  hero: { label: string; value: number; decimals?: number; unit?: string };
  stats: OverviewStat[];
  // The trend chart is opt-in: admin-only analysis, not every module page.
  series?: OverviewPoint[];
  seriesLabel?: string;
  seriesTotal?: string;
  emptyLabel?: string;
  delay?: number;
}) {
  const gradientId = useId();
  const IconCmp = ICONS[iconName];
  const withData = (series ?? []).some((p) => p.value > 0);

  return (
    <section className="card reveal overflow-hidden" style={{ animationDelay: `${delay}ms` }}>
      <div className="flex items-center justify-between gap-3 border-b border-[var(--panel-border)] p-4">
        <div className="flex items-center gap-2.5">
          <span className={`flex h-9 w-9 items-center justify-center rounded-[10px] ${toneSoftBg[tone]}`}>
            <IconCmp size={18} weight="duotone" />
          </span>
          <div>
            <h2 className="text-base font-semibold tracking-tight">{title}</h2>
            <p className="text-xs text-[var(--text-muted)]">{subtitle}</p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-stretch gap-x-6 gap-y-4 p-4">
        <div className="border-[var(--panel-border)] pr-6 sm:border-r">
          <span className="eyebrow">{hero.label}</span>
          <HeroNumber value={hero.value} decimals={hero.decimals} color={`var(${toneVarName[tone]})`} />
          {hero.unit && <div className="mt-1 text-xs text-[var(--text-muted)]">{hero.unit}</div>}
        </div>
        <div className="flex flex-1 flex-wrap items-start gap-x-7 gap-y-3">
          {stats.map((s, i) => (
            <InlineStat key={s.label} {...s} delay={100 + i * 40} />
          ))}
        </div>
      </div>

      {series && (
        <div className="border-t border-[var(--panel-border)] p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>{seriesLabel}</span>
            {seriesTotal && <span>{seriesTotal}</span>}
          </div>
          {withData ? (
            <TrendChart points={series} tone={tone} gradientId={gradientId} />
          ) : (
            <p className="mt-3 text-sm text-[var(--text-muted)]">{emptyLabel}</p>
          )}
        </div>
      )}
    </section>
  );
}
