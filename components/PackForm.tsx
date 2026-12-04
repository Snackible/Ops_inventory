"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

// Step 1 of packing: check bulk kg out of an accepted batch. Batches come from
// the server (M3 accepted + open stock, oldest-arrival first). Soft FIFO: if you
// pick a batch that isn't the oldest for its flavour, a reason is required.
// Two-part products (dips) use a second batch; the dip is primary, so its code
// forms the run code. Pack size, bags filled and the leftover are recorded later,
// at return (PackReturns) — this step only takes the bulk out.

export interface OpenBatchOption {
  batchCode: string;
  flavourCode: string;
  productName: string;
  vendorCode: string;
  arrivalDate: string;
  remainingKg: number;
}

async function post(url: string, body: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.ok === false) throw new Error(json.error ?? `Request failed (${res.status})`);
  return json.data;
}

const field = "rounded-lg border border-[var(--input-border)] bg-[var(--input-bg)] px-3 py-2 text-sm";
const label = "text-xs font-medium text-[var(--text-muted)]";

export default function PackForm({ batches }: { batches: OpenBatchOption[] }) {
  const router = useRouter();
  const [twoPart, setTwoPart] = useState(false);
  const [primary, setPrimary] = useState("");
  const [secondary, setSecondary] = useState("");
  const [input1, setInput1] = useState("");
  const [input2, setInput2] = useState("");
  const [fifoReason, setFifoReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);

  // Oldest open batch per flavour (batches arrive oldest-first from the server).
  const oldestByFlavour = useMemo(() => {
    const m: Record<string, string> = {};
    for (const b of batches) if (!(b.flavourCode in m)) m[b.flavourCode] = b.batchCode;
    return m;
  }, [batches]);

  const primaryBatch = batches.find((b) => b.batchCode === primary);
  const skippingFifo =
    primaryBatch && oldestByFlavour[primaryBatch.flavourCode] !== primaryBatch.batchCode;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const sources = [{ batchCode: primary, role: "primary", inputKg: Number(input1) }];
      if (twoPart && secondary) {
        sources.push({ batchCode: secondary, role: "chips", inputKg: Number(input2) });
      }
      const data = await post("/api/packing/runs", {
        sources,
        fifoReason: skippingFifo ? fifoReason : null,
      });
      setResult(data.run.run_code);
      setInput1("");
      setInput2("");
      setFifoReason("");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  if (batches.length === 0) {
    return (
      <div className="card p-4 text-sm text-[var(--text-muted)]">
        No accepted batches with stock to pack. Register and accept a lot in Inward
        first.
      </div>
    );
  }

  const batchOption = (b: OpenBatchOption) =>
    `${b.batchCode} · ${b.productName} · ${b.remainingKg} kg · arr ${b.arrivalDate}`;

  return (
    <form onSubmit={submit} className="card space-y-3 p-4">
      {error && (
        <div className="rounded-lg border border-[var(--danger)] bg-[var(--danger-soft-bg)] px-3 py-2 text-sm text-[var(--danger)]">
          {error}
        </div>
      )}
      {result && (
        <div className="rounded-lg border border-[var(--ok)] bg-[var(--ok-soft-bg)] px-3 py-2 text-sm text-[var(--ok)]">
          Checked out <span className="font-mono font-semibold">{result}</span> — return it
          below once it&apos;s packed.
        </div>
      )}

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={twoPart} onChange={(e) => setTwoPart(e.target.checked)} />
        Two-part product (dip + chips / sticks)
      </label>

      <label className="flex flex-col gap-1">
        <span className={label}>{twoPart ? "Dip batch (its code goes on the carton)" : "Batch"}</span>
        <select className={field} value={primary} onChange={(e) => setPrimary(e.target.value)} required>
          <option value="">Select batch…</option>
          {batches.map((b) => (
            <option key={b.batchCode} value={b.batchCode}>
              {batchOption(b)}
            </option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-1">
        <span className={label}>Bulk taken (kg)</span>
        <input
          className={field}
          type="number"
          min="0"
          step="0.001"
          value={input1}
          onChange={(e) => setInput1(e.target.value)}
          required
        />
      </label>

      {twoPart && (
        <>
          <label className="flex flex-col gap-1">
            <span className={label}>Chips / sticks batch</span>
            <select className={field} value={secondary} onChange={(e) => setSecondary(e.target.value)} required>
              <option value="">Select batch…</option>
              {batches
                .filter((b) => b.batchCode !== primary)
                .map((b) => (
                  <option key={b.batchCode} value={b.batchCode}>
                    {batchOption(b)}
                  </option>
                ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className={label}>Chips taken (kg)</span>
            <input
              className={field}
              type="number"
              min="0"
              step="0.001"
              value={input2}
              onChange={(e) => setInput2(e.target.value)}
              required
            />
          </label>
        </>
      )}

      {skippingFifo && (
        <div className="rounded-lg border border-[var(--warn)] bg-[var(--warn-soft-bg)] p-3">
          <p className="text-xs text-[var(--warn)]">
            Not the oldest {primaryBatch!.flavourCode} batch (oldest is{" "}
            {oldestByFlavour[primaryBatch!.flavourCode]}). Give a reason to skip FIFO.
          </p>
          <input
            className={`mt-2 w-full ${field}`}
            placeholder="Reason for skipping FIFO…"
            value={fifoReason}
            onChange={(e) => setFifoReason(e.target.value)}
            required
          />
        </div>
      )}

      <button
        type="submit"
        disabled={busy}
        className="w-full rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-[var(--accent-fg)] disabled:opacity-50"
      >
        {busy ? "Checking out…" : "Check out bulk"}
      </button>
    </form>
  );
}
