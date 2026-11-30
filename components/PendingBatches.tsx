"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Batch } from "@/lib/batches";

// The admin arrival check: accept (stock becomes packable), hold, or reject with
// an optional note. Reject alerts the packer + admin via the event log (M7).

async function patch(code: string, body: unknown) {
  const res = await fetch(`/api/inward/batches/${code}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.ok === false) throw new Error(json.error ?? `Request failed (${res.status})`);
  return json.data;
}

export default function PendingBatches({ batches }: { batches: Batch[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  async function decide(code: string, decision: "accept" | "hold" | "reject") {
    setBusy(code);
    setError(null);
    try {
      await patch(code, { decision, note: notes[code] || null });
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  }

  if (batches.length === 0) {
    return <p className="text-sm text-[var(--text-muted)]">Nothing awaiting a check.</p>;
  }

  return (
    <div className="space-y-3">
      {error && (
        <div className="rounded-lg border border-[var(--danger)] bg-[var(--danger-soft-bg)] px-3 py-2 text-sm text-[var(--danger)]">
          {error}
        </div>
      )}
      {batches.map((b) => (
        <div key={b.batch_code} className="card p-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-sm font-semibold text-[var(--accent-soft-fg)]">
              {b.batch_code}
            </span>
            <span className="text-xs text-[var(--text-muted)]">
              {Number(b.quantity_kg)} kg · arrived {b.arrival_date}
            </span>
          </div>
          <div className="mt-1 text-sm">{b.product_name}</div>
          <div className="text-xs text-[var(--text-muted)]">
            Vendor {b.vendor_code}
            {b.best_before && ` · best before ${b.best_before}`}
            {b.po_ref && ` · ${b.po_ref}`}
            {b.registered_by && ` · by ${b.registered_by}`}
          </div>

          <input
            className="mt-3 w-full rounded-lg border border-[var(--input-border)] bg-[var(--input-bg)] px-3 py-2 text-sm"
            placeholder="Note (reason for hold/reject)…"
            value={notes[b.batch_code] ?? ""}
            onChange={(e) => setNotes((n) => ({ ...n, [b.batch_code]: e.target.value }))}
          />

          <div className="mt-2 flex gap-2">
            <button
              disabled={busy === b.batch_code}
              onClick={() => decide(b.batch_code, "accept")}
              className="flex-1 rounded-lg bg-[var(--ok)] px-3 py-2 text-xs font-medium text-white disabled:opacity-50"
            >
              Accept
            </button>
            <button
              disabled={busy === b.batch_code}
              onClick={() => decide(b.batch_code, "hold")}
              className="flex-1 rounded-lg bg-[var(--warn)] px-3 py-2 text-xs font-medium text-white disabled:opacity-50"
            >
              Hold
            </button>
            <button
              disabled={busy === b.batch_code}
              onClick={() => decide(b.batch_code, "reject")}
              className="flex-1 rounded-lg border border-[var(--danger)] px-3 py-2 text-xs font-medium text-[var(--danger)] disabled:opacity-50"
            >
              Reject
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
