"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Flask } from "@phosphor-icons/react";

// Header switch for Test mode. When on, a strip under the header says so, so
// nobody enters real stock while it is on by mistake.
export default function TestModeToggle({ initial }: { initial: boolean }) {
  const router = useRouter();
  const [on, setOn] = useState(initial);
  const [busy, setBusy] = useState(false);

  async function flip() {
    if (busy) return;
    setBusy(true);
    const next = !on;
    try {
      const res = await fetch("/api/test-mode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ on: next }),
      });
      if (res.ok) {
        setOn(next);
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={flip}
      disabled={busy}
      aria-pressed={on}
      title={on ? "Test mode is on. New entries are marked as test data." : "Turn on Test mode to mark new entries as test data"}
      className={`flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-colors ${
        on
          ? "bg-[var(--warn-soft-bg)] text-[var(--warn)] ring-1 ring-[var(--warn)]"
          : "text-[var(--text-muted)] hover:bg-[var(--app-bg-tint)] hover:text-[var(--text-primary)]"
      }`}
    >
      <Flask size={15} weight={on ? "fill" : "duotone"} />
      <span className="hidden sm:inline">{on ? "Test mode on" : "Test mode"}</span>
    </button>
  );
}
