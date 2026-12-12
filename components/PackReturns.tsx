"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Warning } from "@phosphor-icons/react";
import KgInput from "./KgInput";
import { patchJson, QueuedError } from "@/pwa/offline/mutate";
import QueuedNote from "@/pwa/components/QueuedNote";

// Step 2 of packing: a run that's been checked out (bulk taken, nothing packed
// yet) shows up here until it's returned — leftover weighed back in, pack size
// and bags filled recorded. That's what completes the run and writes packed
// stock (lib/packing.ts returnPacking). One card per outstanding checkout.

export interface CheckedOutSource {
  batch_code: string;
  role: string;
  input_kg: string;
}
export interface CheckedOutRun {
  run_code: string;
  flavour_code: string;
  fifo_skipped: boolean;
  fifo_reason: string | null;
  packed_by: string | null;
  created_at: string;
  sources: CheckedOutSource[];
  /** Pack sizes (g) the QC tool's product sheet lists for this flavour — quick-select, not a restriction. */
  presets?: number[];
}

const field = "field";
const label = "field-label";

export default function PackReturns({ runs }: { runs: CheckedOutRun[] }) {
  const router = useRouter();
  const [leftovers, setLeftovers] = useState<Record<string, Record<string, string>>>({});
  const [packSize, setPackSize] = useState<Record<string, string>>({});
  const [bags, setBags] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [queuedRuns, setQueuedRuns] = useState<Set<string>>(new Set());
  const [error, setError] = useState<Record<string, string>>({});
  const [result, setResult] = useState<Record<string, { pct: number; flagged: boolean }>>({});

  if (runs.length === 0) return null;

  async function submitReturn(run: CheckedOutRun) {
    if (queuedRuns.has(run.run_code)) return; // already saved offline
    setBusy(run.run_code);
    setError((e) => ({ ...e, [run.run_code]: "" }));
    try {
      const leftoverMap: Record<string, number> = {};
      for (const s of run.sources) {
        leftoverMap[s.batch_code] = Number(leftovers[run.run_code]?.[s.batch_code] || 0);
      }
      const data = await patchJson<{ run: { loss_pct: number; loss_flagged: boolean } }>(`/api/packing/runs/${run.run_code}`, {
        packSizeG: Number(packSize[run.run_code]),
        bagsFilled: Number(bags[run.run_code]),
        leftovers: leftoverMap,
      });
      setResult((r) => ({
        ...r,
        [run.run_code]: { pct: data.run.loss_pct, flagged: data.run.loss_flagged },
      }));
      router.refresh();
    } catch (e) {
      if (e instanceof QueuedError) {
        setQueuedRuns((q) => new Set(q).add(run.run_code));
        return;
      }
      setError((err) => ({ ...err, [run.run_code]: e instanceof Error ? e.message : "Something went wrong" }));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      {runs.map((run) => {
        const totalInput = run.sources.reduce((a, s) => a + Number(s.input_kg), 0);
        const done = Boolean(result[run.run_code]);
        return (
          <div key={run.run_code} className="card p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-sm font-semibold text-[var(--accent-soft-fg)]">{run.run_code}</span>
              <span className="text-xs text-[var(--text-muted)]">{totalInput.toFixed(3)} kg taken</span>
            </div>
            <div className="mt-1 text-xs text-[var(--text-muted)]">
              {run.sources.map((s) => `${s.role}: ${s.batch_code} (${Number(s.input_kg).toFixed(3)} kg)`).join(" · ")}
              {run.packed_by && ` · checked out by ${run.packed_by}`}
            </div>
            <div className="mt-2">
              <QueuedNote show={queuedRuns.has(run.run_code)}>
                Return saved — the loss % will show once it syncs.
              </QueuedNote>
            </div>
            {run.fifo_skipped && run.fifo_reason && (
              <div className="mt-1 text-xs text-[var(--warn)]">FIFO skipped: {run.fifo_reason}</div>
            )}

            {done ? (
              <div
                className={`mt-2 flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs ${
                  result[run.run_code].flagged
                    ? "border-[var(--warn)] bg-[var(--warn-soft-bg)] text-[var(--warn)]"
                    : "border-[var(--ok)] bg-[var(--ok-soft-bg)] text-[var(--ok)]"
                }`}
              >
                {result[run.run_code].flagged && <Warning size={14} weight="fill" />}
                Packed · {result[run.run_code].pct}% loss
                {result[run.run_code].flagged && " (over 1%)"}
              </div>
            ) : (
              <>
                {error[run.run_code] && (
                  <div className="mt-2 rounded-lg border border-[var(--danger)] bg-[var(--danger-soft-bg)] px-3 py-1.5 text-xs text-[var(--danger)]">
                    {error[run.run_code]}
                  </div>
                )}
                <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {run.sources.map((s) => (
                    <label key={s.batch_code} className="flex flex-col gap-1">
                      <span className={label}>Leftover from {s.batch_code} (kg)</span>
                      <KgInput
                        className={field}
                        max={s.input_kg}
                        value={leftovers[run.run_code]?.[s.batch_code] ?? ""}
                        onChange={(v) =>
                          setLeftovers((cur) => ({
                            ...cur,
                            [run.run_code]: { ...cur[run.run_code], [s.batch_code]: v },
                          }))
                        }
                      />
                    </label>
                  ))}
                  <label className="flex flex-col gap-1">
                    <span className={label}>Pack size (g / bag)</span>
                    <input
                      className={field}
                      type="number"
                      min="0"
                      step="0.1"
                      value={packSize[run.run_code] ?? ""}
                      onChange={(e) => setPackSize((cur) => ({ ...cur, [run.run_code]: e.target.value }))}
                      required
                    />
                    {run.presets && run.presets.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {run.presets.map((g) => (
                          <button
                            key={g}
                            type="button"
                            onClick={() => setPackSize((cur) => ({ ...cur, [run.run_code]: String(g) }))}
                            className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
                              packSize[run.run_code] === String(g)
                                ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                                : "bg-[var(--panel-border)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                            }`}
                          >
                            {g} g
                          </button>
                        ))}
                      </div>
                    )}
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className={label}>Bags filled</span>
                    <input
                      className={field}
                      type="number"
                      min="1"
                      step="1"
                      value={bags[run.run_code] ?? ""}
                      onChange={(e) => setBags((cur) => ({ ...cur, [run.run_code]: e.target.value }))}
                      required
                    />
                  </label>
                </div>
                <button
                  type="button"
                  disabled={busy === run.run_code || !packSize[run.run_code] || !bags[run.run_code]}
                  onClick={() => submitReturn(run)}
                  className="btn btn-primary mt-3 w-full px-4 py-2.5"
                >
                  {busy === run.run_code ? "Returning…" : "Return & complete"}
                </button>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
