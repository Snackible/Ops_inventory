"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { House, Package, Cube, Gift, SealCheck, ClipboardText, ChartBar, Truck, ArrowUUpLeft } from "@phosphor-icons/react";
import type { Role } from "@/lib/session";
import type { Icon } from "@phosphor-icons/react";

// Floating pill nav, role-aware, with a clear active state. Works on phone and
// desktop. Active tab fills its icon and tints the chip in the brand accent.

// Each tab carries a hue so the nav reads in colour, not one flat orange — the
// active chip tints to its area's colour and inactive icons warm to it on hover.
export const TABS: { href: string; label: string; Icon: Icon; roles: Role[]; hue: string }[] = [
  { href: "/", label: "Home", Icon: House, roles: ["operator", "qc"], hue: "accent" },
  { href: "/inventory", label: "Inventory", Icon: Cube, roles: ["admin"], hue: "accent" },
  { href: "/inward", label: "Inward", Icon: Package, roles: ["operator", "admin"], hue: "c-blue" },
  { href: "/inward/pending", label: "Checks", Icon: ClipboardText, roles: ["qc", "admin"], hue: "c-amber" },
  { href: "/pack", label: "Pack", Icon: Cube, roles: ["operator", "admin"], hue: "c-violet" },
  { href: "/hampers", label: "Hampers", Icon: Gift, roles: ["operator", "admin"], hue: "c-rose" },
  { href: "/qc", label: "QC", Icon: SealCheck, roles: ["qc", "admin"], hue: "c-green" },
  { href: "/dispatch", label: "Dispatch", Icon: Truck, roles: ["operator", "admin"], hue: "c-indigo" },
  { href: "/rto", label: "RTO", Icon: ArrowUUpLeft, roles: ["operator", "qc", "admin"], hue: "warn" },
  { href: "/admin", label: "Admin", Icon: ChartBar, roles: ["admin"], hue: "c-teal" },
];

// Map a hue token to its foreground + soft-background CSS variables.
function hueVars(hue: string): { fg: string; soft: string } {
  if (hue === "accent") return { fg: "var(--accent-soft-fg)", soft: "var(--accent-soft-bg)" };
  return { fg: `var(--${hue})`, soft: `var(--${hue}-soft)` };
}

export default function BottomNav({ role }: { role: Role }) {
  const path = usePathname();
  const tabs = TABS.filter((t) => t.roles.includes(role));
  // Longest matching href wins, so "/inward/pending" doesn't also light up "/inward".
  const current = tabs
    .filter((t) => (t.href === "/" ? path === "/" : path === t.href || path.startsWith(`${t.href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0];
  const active = (href: string) => current?.href === href;

  const scrollerRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLAnchorElement>(null);

  // On a narrow screen the strip scrolls horizontally — without this the
  // active tab (e.g. landing straight on /admin) can be scrolled off-screen
  // with nothing visibly highlighted.
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [current?.href]);

  return (
    <nav className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex justify-center pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div
        ref={scrollerRef}
        className="pointer-events-auto flex max-w-[calc(100vw_-_1.5rem)] items-center gap-0.5 overflow-x-auto rounded-2xl border border-[var(--panel-border)] bg-[color-mix(in_srgb,var(--panel-raised)_90%,transparent)] p-1.5 shadow-[var(--shadow-lg)] backdrop-blur-md [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {tabs.map((t) => {
          const a = active(t.href);
          const { fg, soft } = hueVars(t.hue);
          return (
            <Link
              key={t.href}
              ref={a ? activeRef : undefined}
              href={t.href}
              aria-current={a ? "page" : undefined}
              style={
                a
                  ? { background: soft, color: fg }
                  : ({ "--hover-fg": fg } as CSSProperties)
              }
              className={`nav-tab flex min-w-[2.9rem] shrink-0 flex-col items-center gap-0.5 rounded-xl px-2 py-1.5 text-[10.5px] font-medium transition-colors sm:min-w-[3.25rem] sm:px-2.5 sm:text-[11px] ${
                a ? "" : "text-[var(--text-muted)]"
              }`}
            >
              <t.Icon size={21} weight={a ? "fill" : "regular"} />
              {t.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
