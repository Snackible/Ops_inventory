"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { House, Package, Cube, Gift, SealCheck, ClipboardText, ChartBar } from "@phosphor-icons/react";
import type { Role } from "@/lib/session";
import type { Icon } from "@phosphor-icons/react";

// Floating pill nav, role-aware, with a clear active state. Works on phone and
// desktop. Active tab fills its icon and tints the chip in the brand accent.

const TABS: { href: string; label: string; Icon: Icon; roles: Role[] }[] = [
  { href: "/", label: "Home", Icon: House, roles: ["operator", "qc", "admin"] },
  { href: "/inward", label: "Inward", Icon: Package, roles: ["operator", "admin"] },
  { href: "/inward/pending", label: "Checks", Icon: ClipboardText, roles: ["qc", "admin"] },
  { href: "/pack", label: "Pack", Icon: Cube, roles: ["operator", "admin"] },
  { href: "/hampers", label: "Hampers", Icon: Gift, roles: ["operator", "admin"] },
  { href: "/qc", label: "QC", Icon: SealCheck, roles: ["qc", "admin"] },
  { href: "/admin", label: "Admin", Icon: ChartBar, roles: ["admin"] },
];

export default function BottomNav({ role }: { role: Role }) {
  const path = usePathname();
  const tabs = TABS.filter((t) => t.roles.includes(role));
  // Longest matching href wins, so "/inward/pending" doesn't also light up "/inward".
  const current = tabs
    .filter((t) => (t.href === "/" ? path === "/" : path === t.href || path.startsWith(`${t.href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0];
  const active = (href: string) => current?.href === href;

  return (
    <nav className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex justify-center pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="pointer-events-auto flex items-center gap-0.5 rounded-2xl border border-[var(--panel-border)] bg-[color-mix(in_srgb,var(--panel-raised)_90%,transparent)] p-1.5 shadow-[var(--shadow-lg)] backdrop-blur-md">
        {tabs.map((t) => {
          const a = active(t.href);
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={a ? "page" : undefined}
              className={`flex min-w-[3.25rem] flex-col items-center gap-0.5 rounded-xl px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                a
                  ? "bg-[var(--accent-soft-bg)] text-[var(--accent-soft-fg)]"
                  : "text-[var(--text-muted)] hover:text-[var(--accent)]"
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
