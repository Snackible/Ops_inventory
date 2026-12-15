"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { Role } from "@/lib/session";
import { TABS } from "@/components/BottomNav";

const DONE_KEY = "pwa-precached-at";
const TTL_MS = 10 * 60 * 1000; // re-run once per app session, not on every remount

// On app open, quietly load every tab this role can see — not just the one the
// person happens to tap into — so the whole app (not just whatever's been
// clicked) is cached for offline use and ready for an instant tab switch.
// Plain fetch() calls (not router.prefetch) so the service worker sees a normal
// page request and caches the real HTML, the same as an actual visit would.
export default function PrecacheRoutes({ role }: { role: Role }) {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    let lastRun = 0;
    try {
      lastRun = Number(sessionStorage.getItem(DONE_KEY) ?? 0);
    } catch {
      // sessionStorage blocked — just run every time, harmless.
    }
    if (Date.now() - lastRun < TTL_MS) return;

    const targets = Array.from(
      new Set(TABS.filter((t) => t.roles.includes(role)).map((t) => t.href)),
    ).filter((href) => href !== pathname);

    let cancelled = false;
    (async () => {
      for (const href of targets) {
        if (cancelled) return;
        router.prefetch(href); // warms Next's own client cache for instant nav
        await fetch(href, { credentials: "include" }).catch(() => {}); // warms the SW's offline cache
        await new Promise((r) => setTimeout(r, 120)); // don't hammer the server all at once
      }
    })();

    try {
      sessionStorage.setItem(DONE_KEY, String(Date.now()));
    } catch {
      // ignore
    }
    return () => {
      cancelled = true;
    };
    // Deliberately runs once per mount (app open), not on every pathname change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}
