"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowsClockwise } from "@phosphor-icons/react";

// Pages reuse a recently-rendered view for a short window on tab switches (so
// switching tabs doesn't blank to a loading skeleton every time) — this is the
// manual way to pull the latest data on demand instead of waiting it out.
export default function RefreshButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <button
      onClick={() => startTransition(() => router.refresh())}
      disabled={pending}
      aria-label="Refresh this page"
      title="Refresh"
      className="relative flex h-7 w-7 items-center justify-center text-[var(--text-muted)] hover:text-[var(--accent)] disabled:opacity-60"
    >
      <ArrowsClockwise size={17} className={pending ? "animate-spin" : undefined} />
    </button>
  );
}
