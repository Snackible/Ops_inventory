"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ManualInventoryEntry } from "@/lib/manualInventory";

export default function ManualEntryLog({ entries }: { entries: ManualInventoryEntry[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function voidEntry(id: number) {
    setBusy(id);
    setError(null);
    try {
      const res = await fetch(`/api/inventory/manual/${id}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) throw new Error(json.error ?? `Failed (${res.status})`);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not void this entry");
    } finally {
      setBusy(null);
    }
  }

  if (entries.length === 0) {
    return <p className="text-sm text-[var(--text-muted)]">None yet.</p>;
  }

  return (
    <div className="space-y-1.5">
      {error && (
        <div className="rounded-lg border border-[var(--danger)] bg-[var(--danger-soft-bg)] px-3 py-2 text-sm text-[var(--danger)]">
          {error}
        </div>
      )}
      {entries.map((e) => (
        <div
          key={e.id}
          className={`card flex items-center gap-2.5 px-3 py-2 text-sm ${e.voided_at ? "opacity-50" : ""}`}
        >
          <span className="min-w-0 flex-1">
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                e.kind === "packed" ? "bg-[var(--c-violet-soft)] text-[var(--c-violet)]" : "bg-[var(--c-amber-soft)] text-[var(--c-amber)]"
              }`}
            >
              {e.kind === "packed" ? "Packed" : "Raw"}
            </span>
            <span className="ml-2 text-[var(--text-secondary)]">{e.sku ?? e.product_name ?? e.flavour_code}</span>
            <span className="ml-2 text-xs text-[var(--text-muted)]">
              {e.qty} · {e.entry_date} · {e.reason}
              {e.actor && ` · ${e.actor}`}
            </span>
            {e.voided_at && <span className="ml-2 text-xs text-[var(--danger)]">Voided</span>}
          </span>
          {!e.voided_at && (
            <button
              type="button"
              disabled={busy === e.id}
              onClick={() => voidEntry(e.id)}
              className="btn btn-ghost shrink-0 px-2.5 py-1 text-xs text-[var(--danger)]"
            >
              Void
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
