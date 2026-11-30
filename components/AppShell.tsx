import Link from "next/link";
import type { ReactNode } from "react";
import LogoutButton from "./LogoutButton";
import type { Role } from "@/lib/session";
import NotificationBell from "./NotificationBell";

// Phone-first shell: a top bar with the signed-in user and a bottom tab bar.
// Tabs are role-aware — once M1 provides the real role, operators, QC and admin
// each see only what they need. Each module owns the screens behind its tab.

interface Tab {
  href: string;
  label: string;
  icon: string;
  roles: Role[];
}

const TABS: Tab[] = [
  { href: "/", label: "Home", icon: "home", roles: ["operator", "qc", "admin"] },
  { href: "/inward", label: "Inward", icon: "inbox", roles: ["operator", "admin"] },
  { href: "/pack", label: "Pack", icon: "box", roles: ["operator", "admin"] },
  { href: "/hampers", label: "Hampers", icon: "gift", roles: ["operator", "admin"] },
  { href: "/qc", label: "QC", icon: "check", roles: ["qc", "admin"] },
  { href: "/admin", label: "Admin", icon: "chart", roles: ["admin"] },
];

const ICONS: Record<string, ReactNode> = {
  home: <path d="M4 11.5 12 5l8 6.5V20a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z" />,
  inbox: <path d="M4 13h4l1.5 3h5L16 13h4M5 13 7 5h10l2 8v6H5z" />,
  box: <path d="M4 8 12 4l8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8" />,
  gift: <path d="M4 11h16v9H4zM4 7h16v4H4zM12 7v13M12 7S9 3 7 5s2 2 5 2 7 0 5-2-5 2-5 2" />,
  check: <path d="M4 12.5 9 18l11-12" />,
  chart: <path d="M4 20V4m0 16h16M8 20v-6m4 6v-9m4 9v-4" />,
};

export default function AppShell({
  user,
  children,
}: {
  user: { displayName: string; role: Role };
  children: ReactNode;
}) {
  const tabs = TABS.filter((t) => t.roles.includes(user.role));
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-10 border-b border-[var(--panel-border)] bg-[var(--app-bg)]/90 backdrop-blur">
        <div className="mx-auto flex w-full max-w-[720px] items-center justify-between px-4 py-3">
          <Link href="/" className="font-semibold tracking-tight text-[var(--text-primary)]">
            Ops Inventory
          </Link>
          <span className="flex items-center gap-2 text-sm text-[var(--text-muted)]">
            <NotificationBell />
            {user.displayName}
            <span className="rounded-full bg-[var(--accent-soft-bg)] px-2 py-0.5 text-xs font-medium capitalize text-[var(--accent-soft-fg)]">
              {user.role}
            </span>
            <LogoutButton />
          </span>
        </div>
      </header>

      <main id="main" className="mx-auto w-full max-w-[720px] flex-1 px-4 pt-5 pb-28">
        {children}
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-10 border-t border-[var(--panel-border)] bg-[var(--panel-bg)]">
        <div className="mx-auto flex w-full max-w-[720px] items-stretch justify-around">
          {tabs.map((t) => (
            <Link
              key={t.href}
              href={t.href}
              className="flex flex-1 flex-col items-center gap-1 py-2.5 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--accent)]"
            >
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                {ICONS[t.icon]}
              </svg>
              {t.label}
            </Link>
          ))}
        </div>
      </nav>
    </div>
  );
}
