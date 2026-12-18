import Link from "next/link";
import type { ReactNode } from "react";
import type { Role } from "@/lib/session";
import { APP_VERSION, APP_COMMIT } from "@/lib/version";
import NotificationBell from "./NotificationBell";
import LogoutButton from "./LogoutButton";
import ThemeToggle from "./ThemeToggle";
import RefreshButton from "./RefreshButton";
import BottomNav from "./BottomNav";
import PrecacheRoutes from "@/pwa/components/PrecacheRoutes";
import TestModeToggle from "./TestModeToggle";
import { isTestMode } from "@/lib/testMode";

// App frame: a quiet sticky header with the brand, notifications and account,
// and a floating role-aware nav. Content sits in a comfortable reading column.

export default async function AppShell({
  user,
  children,
}: {
  user: { displayName: string; role: Role };
  children: ReactNode;
}) {
  const testMode = await isTestMode();
  return (
    <div className="flex min-h-dvh flex-col">
      <PrecacheRoutes role={user.role} />
      <header className="sticky top-0 z-20 border-b border-[var(--panel-border)] bg-[color-mix(in_srgb,var(--app-bg)_82%,transparent)] backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-[760px] items-center justify-between px-4 py-2.5">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-[9px] bg-[var(--accent)] shadow-[var(--shadow-xs)]">
              <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="var(--accent-fg)" strokeWidth="1.9" strokeLinejoin="round" strokeLinecap="round">
                <path d="M4 8 12 4l8 4v8l-8 4-8-4z" />
                <path d="M4 8l8 4 8-4M12 12v8" />
              </svg>
            </span>
            <span className="text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">
              Ops Inventory
            </span>
          </Link>
          <div className="flex items-center gap-2.5">
            <TestModeToggle initial={testMode} />
            <RefreshButton />
            <ThemeToggle />
            <NotificationBell />
            <span className="hidden text-sm text-[var(--text-muted)] sm:inline">
              {user.displayName}
            </span>
            <span className="badge badge-accent capitalize">{user.role}</span>
            <span className="h-4 w-px bg-[var(--panel-border-strong)]" aria-hidden />
            <LogoutButton />
          </div>
        </div>
      </header>
      {testMode && (
        <div className="border-b border-[var(--warn)] bg-[var(--warn-soft-bg)] px-4 py-1.5 text-center text-xs text-[var(--warn)]">
          Test mode is on. What you add now is marked as test data and left out of the dashboard.
        </div>
      )}

      <main id="main" className="mx-auto flex w-full max-w-[760px] flex-1 flex-col px-4 pt-6 pb-28">
        <div className="flex-1">{children}</div>
        <p className="mt-12 pt-6 text-center text-[11px] text-[var(--text-faint)]">
          v{APP_VERSION} · {APP_COMMIT}
        </p>
      </main>

      <BottomNav role={user.role} />
    </div>
  );
}
