"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Gift } from "@phosphor-icons/react";
import type { Hamper } from "@/lib/hampers";
import { postJson, QueuedError } from "@/pwa/offline/mutate";
import QueuedNote from "@/pwa/components/QueuedNote";

const field = "field";

export default function QcQueue({ hampers }: { hampers: Hamper[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [queuedCodes, setQueuedCodes] = useState<Set<string>>(new Set());
  const [state, setState] = useState<Record<string, { sample: string; match: boolean; note: string }>>({});

  const get = (code: string) => state[code] ?? { sample: "", match: true, note: "" };
  const set = (code: string, patch: Partial<{ sample: string; match: boolean; note: string }>) =>
    setState((s) => ({ ...s, [code]: { ...get(code), ...patch } }));

  async function decide(code: string, decision: "approve" | "reject") {
    if (queuedCodes.has(code)) return; // already saved offline — don't queue a second decision
    setBusy(code);
    setError(null);
    const s = get(code);
    try {
      await postJson(`/api/hampers/${code}/qc`, {
        decision,
        sampleSize: s.sample ? Number(s.sample) : null,
        contentsMatch: s.match,
        note: s.note || null,
        rejectScope: decision === "reject" ? "all" : null,
      });
      router.refresh();
    } catch (e) {
      if (e instanceof QueuedError) {
        setQueuedCodes((q) => new Set(q).add(code));
        return;
      }
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  }

  if (hampers.length === 0) {
    return <p className="text-sm text-[var(--text-muted)]">Nothing waiting for QC.</p>;
  }

  return (
    <div className="space-y-3">
      <QueuedNote show={queuedCodes.size > 0}>
        Decision saved for {[...queuedCodes].join(", ")} — it will sync when you&apos;re back online.
      </QueuedNote>
      {error && (
        <div className="rounded-lg border border-[var(--danger)] bg-[var(--danger-soft-bg)] px-3 py-2 text-sm text-[var(--danger)]">
          {error}
        </div>
      )}
      {hampers.map((h) => {
        const s = get(h.hamper_code);
        return (
          <div key={h.hamper_code} className="card p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] bg-[var(--c-rose-soft)] text-[var(--c-rose)]">
                  <Gift size={14} weight="duotone" />
                </span>
                <span className="font-mono text-sm font-semibold text-[var(--accent-soft-fg)]">{h.hamper_code}</span>
              </span>
              <span className="text-xs text-[var(--text-muted)]">
                {h.quantity} × {h.box_name}
                {h.over_limit && " · over limit"}
              </span>
            </div>
            <div className="text-xs text-[var(--text-muted)]">
              {h.items_per_hamper} items each{h.packed_by && ` · packed by ${h.packed_by}`}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-1.5 text-xs">
                Sample
                <input
                  className={`w-16 ${field}`}
                  type="number"
                  min="0"
                  value={s.sample}
                  onChange={(e) => set(h.hamper_code, { sample: e.target.value })}
                />
              </label>
              <label className="flex items-center gap-1.5 text-xs">
                <input
                  type="checkbox"
                  checked={s.match}
                  onChange={(e) => set(h.hamper_code, { match: e.target.checked })}
                />
                Contents match
              </label>
            </div>
            <input
              className={`mt-2 w-full ${field}`}
              placeholder="Note (optional)…"
              value={s.note}
              onChange={(e) => set(h.hamper_code, { note: e.target.value })}
            />

            <div className="mt-2 flex gap-2">
              <button
                disabled={busy === h.hamper_code}
                onClick={() => decide(h.hamper_code, "approve")}
                className="btn flex-1 bg-[var(--ok)] px-3 py-2 text-xs text-white"
              >
                Approve
              </button>
              <button
                disabled={busy === h.hamper_code}
                onClick={() => decide(h.hamper_code, "reject")}
                className="btn flex-1 border border-[var(--danger)] px-3 py-2 text-xs text-[var(--danger)]"
              >
                Reject to packer
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
