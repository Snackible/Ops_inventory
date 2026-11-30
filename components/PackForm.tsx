"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

// Record a packing run. Batches come from the server (M3 accepted + open stock,
// oldest-arrival first). Soft FIFO: if you pick a batch that isn't the oldest for
// its flavour, a reason is required. Two-part products (dips) use a second batch;
// the dip is primary, so its code forms the run code.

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
  const [leftover1, setLeftover1] = useState("");
  const [input2, setInput2] = useState("");
  const [leftover2, setLeftover2] = useState("");
  const [packSizeG, setPackSizeG] = useState("");
  const [bagsFilled, setBagsFilled] = useState("");
  const [fifoReason, setFifoReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ code: string; loss: string; flagged: boolean } | null>(null);

  // Oldest open batch per flavour (batches arrive oldest-first from the server).
  const oldestByFlavour = useMemo(() => {
    const m: Record<string, string> = {};
    for (const b of batches) if (!(b.flavourCode in m)) m[b.flavourCode] = b.batchCode;
    return m;
  }, [batches]);

  const primaryBatch = batches.find((b) => b.batchCode === primary);
  const skippingFifo =
    primaryBatch && oldestByFlavour[primaryBatch.flavourCode] !== primaryBatch.batchCode;

  const preview = useMemo(() => {
    const consumed =
      (Number(input1) || 0) - (Number(leftover1) || 0) +
      (twoPart ? (Number(input2) || 0) - (Number(leftover2) || 0) : 0);
    const packed = ((Number(bagsFilled) || 0) * (Number(packSizeG) || 0)) / 1000;
    if (consumed <= 0 || packed <= 0) return null;
    const lossPct = ((consumed - packed) / consumed) * 100;
    return { consumed, packed, lossPct };
  }, [input1, leftover1, input2, leftover2, bagsFilled, packSizeG, twoPart]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const sources = [
        { batchCode: primary, role: "primary", inputKg: Number(input1), leftoverKg: Number(leftover1) || 0 },
      ];
      if (twoPart && secondary) {
        sources.push({
          batchCode: secondary,
          role: "chips",
          inputKg: Number(input2),
          leftoverKg: Number(leftover2) || 0,
        });
      }
      const data = await post("/api/packing/runs", {
        sources,
        packSizeG: Number(packSizeG),
        bagsFilled: Number(bagsFilled),
        fifoReason: skippingFifo ? fifoReason : null,
      });
      setResult({
        code: data.run.run_code,
        loss: data.run.loss_pct,
        flagged: data.run.loss_flagged,
      });
      setInput1("");
      setLeftover1("");
      setInput2("");
      setLeftover2("");
      setBagsFilled("");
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
          Packed <span className="font-mono font-semibold">{result.code}</span> ·{" "}
          {result.loss}% loss{result.flagged ? " ⚠️ over 1%" : ""}.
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

      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1">
          <span className={label}>Bulk taken (kg)</span>
          <input className={field} type="number" min="0" step="0.001" value={input1} onChange={(e) => setInput1(e.target.value)} required />
        </label>
        <label className="flex flex-col gap-1">
          <span className={label}>Leftover returned (kg)</span>
          <input className={field} type="number" min="0" step="0.001" value={leftover1} onChange={(e) => setLeftover1(e.target.value)} />
        </label>
      </div>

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
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className={label}>Chips taken (kg)</span>
              <input className={field} type="number" min="0" step="0.001" value={input2} onChange={(e) => setInput2(e.target.value)} required />
            </label>
            <label className="flex flex-col gap-1">
              <span className={label}>Chips leftover (kg)</span>
              <input className={field} type="number" min="0" step="0.001" value={leftover2} onChange={(e) => setLeftover2(e.target.value)} />
            </label>
          </div>
        </>
      )}

      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1">
          <span className={label}>Pack size (g / bag)</span>
          <input className={field} type="number" min="0" step="0.1" value={packSizeG} onChange={(e) => setPackSizeG(e.target.value)} required />
        </label>
        <label className="flex flex-col gap-1">
          <span className={label}>Bags filled</span>
          <input className={field} type="number" min="1" step="1" value={bagsFilled} onChange={(e) => setBagsFilled(e.target.value)} required />
        </label>
      </div>

      {preview && (
        <p className="text-xs text-[var(--text-muted)]">
          Consumed {preview.consumed.toFixed(2)} kg · packed {preview.packed.toFixed(2)} kg ·{" "}
          <span className={preview.lossPct > 1 ? "font-semibold text-[var(--warn)]" : ""}>
            {preview.lossPct.toFixed(2)}% loss{preview.lossPct > 1 ? " (over 1%)" : ""}
          </span>
        </p>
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
        {busy ? "Saving…" : "Record packing run"}
      </button>
    </form>
  );
}
