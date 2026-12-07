"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowsClockwise, CheckCircle, WarningCircle } from "@phosphor-icons/react";
import { fetchJSON } from "@/lib/clientFetch";
import type { SyncState } from "@/lib/syncState";

// Admin control on the Master page: shows when a mirrored source (vendors, catalog,
// purchase orders) was last refreshed from its upstream and lets an admin pull it now,
// instead of waiting for the automatic stale-refresh. One component per source.

function ago(iso: string | null): string {
  if (!iso) return "never synced";
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  return `${Math.round(h / 24)} d ago`;
}

export default function SourceSync({
  source,
  label,
  unit,
  initial,
}: {
  /** The source key the /api/sync endpoint knows: "vendors" | "ratecard" | "pocards". */
  source: string;
  /** What's mirrored, for the line of copy, e.g. "Vendors". */
  label: string;
  /** Plural noun for the row count, e.g. "vendors" / "catalog items" / "purchase orders". */
  unit: string;
  initial: SyncState | null;
}) {
  const router = useRouter();
  const [state, setState] = useState<SyncState | null>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function resync() {
    setBusy(true);
    setError(null);
    try {
      const data = await fetchJSON<{ state: SyncState | null }>("/api/sync", {
        method: "POST",
        body: JSON.stringify({ source }),
        headers: { "Content-Type": "application/json" },
        timeoutMs: 15000,
        retries: 0,
      });
      setState(data.state);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Resync failed");
    } finally {
      setBusy(false);
    }
  }

  const failed = state && !state.ok;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--panel-border)] bg-[var(--panel-bg)] px-3.5 py-2.5">
      <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
        {failed ? (
          <WarningCircle size={15} weight="fill" className="text-[var(--danger)]" />
        ) : (
          <CheckCircle size={15} weight="duotone" className="text-[var(--ok)]" />
        )}
        <span>
          {label} mirrored to the database ·{" "}
          <span className="font-medium text-[var(--text-secondary)]">{ago(state?.syncedAt ?? null)}</span>
          {typeof state?.rowCount === "number" && !failed ? ` · ${state.rowCount} ${unit}` : ""}
        </span>
      </div>
      <button onClick={resync} disabled={busy} className="btn btn-ghost px-3 py-1.5 text-xs">
        <ArrowsClockwise size={14} weight="bold" className={busy ? "animate-spin" : ""} />
        {busy ? "Syncing…" : "Resync now"}
      </button>
      {error && <p className="w-full text-xs text-[var(--danger)]">{error}</p>}
    </div>
  );
}
