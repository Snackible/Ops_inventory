"use client";

import { useState } from "react";

export default function LogoutButton() {
  const [busy, setBusy] = useState(false);
  return (
    <button
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
        window.location.href = "/login";
      }}
      className="text-xs text-[var(--text-muted)] hover:text-[var(--accent)] disabled:opacity-50"
      aria-label="Sign out"
    >
      Sign out
    </button>
  );
}
