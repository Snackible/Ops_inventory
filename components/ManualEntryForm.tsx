"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { CatalogItem } from "@/lib/ratecard";
import type { FlavourCode } from "@/lib/flavourCodes";
import KgInput from "./KgInput";
import { postJson, QueuedError } from "@/pwa/offline/mutate";
import QueuedNote from "@/pwa/components/QueuedNote";

const field = "field";

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

type Line = {
  kind: "packed" | "raw";
  sku: string;
  flavourCode: string;
  productName: string;
  qty: string;
};

function emptyLine(): Line {
  return { kind: "packed", sku: "", flavourCode: "", productName: "", qty: "" };
}


// Manual stock entry — batch-style like RTO's batch lines: one date + one
// reason for the whole submission, any number of packed/not-packed lines.
// Deliberately asks for both so this can't become a quiet way to fudge
// numbers — every line is traceable back to who, when and why.
export default function ManualEntryForm({ catalog, flavours }: { catalog: CatalogItem[]; flavours: FlavourCode[] }) {
  const router = useRouter();
  const [entryDate, setEntryDate] = useState(todayStr());
  const [reason, setReason] = useState("");
  const [lines, setLines] = useState<Line[]>([emptyLine()]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [queued, setQueued] = useState(false);

  function updateLine(i: number, patch: Partial<Line>) {
    setLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  }
  function addLine() {
    setLines((ls) => [...ls, emptyLine()]);
  }
  function removeLine(i: number) {
    setLines((ls) => (ls.length > 1 ? ls.filter((_, idx) => idx !== i) : ls));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setDone(null);
    setQueued(false);
    try {
      const data = await postJson<{ entries: unknown[] }>("/api/inventory/manual", {
        entryDate,
        reason,
        lines: lines.map((l) => ({
          kind: l.kind,
          sku: l.kind === "packed" ? l.sku : null,
          flavourCode: l.kind === "raw" ? l.flavourCode : null,
          productName: l.kind === "raw" ? l.productName : null,
          qty: Number(l.qty),
        })),
      });
      setDone(`Added ${data.entries.length} line(s) to inventory.`);
      setReason("");
      setLines([emptyLine()]);
      router.refresh();
    } catch (err) {
      if (err instanceof QueuedError) {
        setQueued(true);
        setReason("");
        setLines([emptyLine()]);
        return;
      }
      setError(err instanceof Error ? err.message : "Could not add this entry");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card space-y-3 p-4">
      <QueuedNote show={queued} />
      {error && (
        <div className="rounded-lg border border-[var(--danger)] bg-[var(--danger-soft-bg)] px-3 py-2 text-sm text-[var(--danger)]">
          {error}
        </div>
      )}
      {done && (
        <div className="rounded-lg border border-[var(--ok)] bg-[var(--ok-soft-bg)] px-3 py-2 text-sm text-[var(--ok)]">
          {done}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1">
          <span className="field-label">Date</span>
          <input className={field} type="date" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} required />
        </label>
        <label className="flex flex-col gap-1">
          <span className="field-label">Reason — required</span>
          <input
            className={field}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Physical count correction"
            required
          />
        </label>
      </div>

      <div className="space-y-2.5">
        {lines.map((l, i) => (
          <div key={i} className="rounded-[10px] border border-[var(--panel-border)] p-2.5">
            <div className="flex items-center justify-between">
              <div className="inline-flex items-center gap-0.5 rounded-full bg-[var(--app-bg-tint)] p-0.5">
                {(["packed", "raw"] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => updateLine(i, { kind: k })}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      l.kind === k
                        ? "bg-[var(--panel-bg)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]"
                        : "text-[var(--text-muted)]"
                    }`}
                  >
                    {k === "packed" ? "Packed" : "Not packed (raw)"}
                  </button>
                ))}
              </div>
              {lines.length > 1 && (
                <button type="button" onClick={() => removeLine(i)} className="text-xs text-[var(--danger)]">
                  Remove
                </button>
              )}
            </div>

            <div className="mt-2 grid grid-cols-2 gap-2.5">
              {l.kind === "packed" ? (
                <label className="flex flex-col gap-1">
                  <span className="field-label">SKU</span>
                  <input
                    className={field}
                    list="manual-entry-catalog"
                    value={l.sku}
                    onChange={(e) => updateLine(i, { sku: e.target.value })}
                    required
                  />
                  <datalist id="manual-entry-catalog">
                    {catalog.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </datalist>
                </label>
              ) : (
                <>
                  <label className="flex flex-col gap-1">
                    <span className="field-label">Flavour code</span>
                    <input
                      className={field}
                      list="manual-entry-flavours"
                      value={l.flavourCode}
                      onChange={(e) => updateLine(i, { flavourCode: e.target.value.toUpperCase() })}
                      required
                    />
                    <datalist id="manual-entry-flavours">
                      {flavours.map((f) => (
                        <option key={f.code} value={f.code}>
                          {f.name}
                        </option>
                      ))}
                    </datalist>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="field-label">Product name</span>
                    <input className={field} value={l.productName} onChange={(e) => updateLine(i, { productName: e.target.value })} />
                  </label>
                </>
              )}
              <label className="flex flex-col gap-1">
                <span className="field-label">{l.kind === "packed" ? "Qty (bags)" : "Qty (kg)"}</span>
                {l.kind === "packed" ? (
                  <input
                    className={field}
                    type="number"
                    min="0"
                    step="1"
                    value={l.qty}
                    onChange={(e) => updateLine(i, { qty: e.target.value })}
                    required
                  />
                ) : (
                  <KgInput className={field} value={l.qty} onChange={(qty) => updateLine(i, { qty })} required />
                )}
              </label>
            </div>
          </div>
        ))}
        <button type="button" onClick={addLine} className="btn btn-ghost w-full px-3 py-1.5 text-xs">
          + Add another line
        </button>
      </div>

      <button type="submit" disabled={busy} className="btn btn-primary w-full px-4 py-2.5">
        {busy ? "Adding…" : "Add to inventory"}
      </button>
    </form>
  );
}
