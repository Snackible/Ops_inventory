"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, X } from "@phosphor-icons/react";

// Step 1 of packing: check bulk kg out of an accepted batch. Batches come from
// the server (M3 accepted + open stock, oldest-arrival first). Soft FIFO: if you
// pick a batch that isn't the oldest for its flavour, a reason is required.
// Two-part products (dips) use a second batch; the dip is primary, so its code
// forms the run code. Pack size, bags filled and the leftover are recorded later,
// at return (PackReturns) — this step only takes the bulk out.
//
// Batches are labelled with a QR code at Inward (components/BatchLabel.tsx).
// Scanning it here is just typing: a USB/Bluetooth barcode-scanner gun is a
// keyboard, so the plain text input below is the primary path and needs no
// library. The camera option (html5-qrcode) is for when there's no scanner
// gun, only a phone/tablet.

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

const field = "field";
const label = "field-label";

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

  const [scanInput, setScanInput] = useState("");
  const [scanMsg, setScanMsg] = useState<{ tone: "ok" | "warn" | "err"; text: string } | null>(null);
  const [cameraOn, setCameraOn] = useState(false);
  const scannerRef = useRef<import("html5-qrcode").Html5Qrcode | null>(null);

  // Oldest open batch per flavour (batches arrive oldest-first from the server).
  const oldestByFlavour = useMemo(() => {
    const m: Record<string, string> = {};
    for (const b of batches) if (!(b.flavourCode in m)) m[b.flavourCode] = b.batchCode;
    return m;
  }, [batches]);

  const primaryBatch = batches.find((b) => b.batchCode === primary);
  const skippingFifo =
    primaryBatch && oldestByFlavour[primaryBatch.flavourCode] !== primaryBatch.batchCode;

  // Is this batch not the oldest open one for its flavour? Scanning it is allowed
  // (soft FIFO), but the reason block below becomes required — same rule the server
  // enforces at checkout, so a scan can never quietly skip ahead of older stock.
  function fifoNote(b: OpenBatchOption): string {
    const oldest = oldestByFlavour[b.flavourCode];
    return oldest && oldest !== b.batchCode
      ? ` — not the oldest ${b.flavourCode} batch (oldest ${oldest}); give a reason below to skip FIFO`
      : "";
  }

  function resolveScan(raw: string) {
    const code = raw.trim().toUpperCase();
    setScanInput("");
    if (!code) return;
    const batch = batches.find((b) => b.batchCode.toUpperCase() === code);
    if (!batch) {
      setScanMsg({ tone: "err", text: `${code} isn't an open batch with stock` });
      return;
    }
    const full = String(batch.remainingKg);
    // A scan always sets the amount to the batch's full remaining shipment — the
    // common case is packing the whole thing; correct it down by hand if not.
    // Only true when the scan actually matches what's already picked — a scan
    // reaching neither open slot used to fall through to this same message
    // even for a different batch, which just lied to whoever was scanning.
    if (batch.batchCode === primary) {
      setInput1(full);
      setScanMsg({
        tone: fifoNote(batch) ? "warn" : "ok",
        text: `${batch.batchCode} already selected — amount reset to ${batch.remainingKg} kg${fifoNote(batch)}`,
      });
      return;
    }
    if (batch.batchCode === secondary) {
      setInput2(full);
      setScanMsg({
        tone: "ok",
        text: `${batch.batchCode} already selected as the chips/sticks batch — amount reset to ${batch.remainingKg} kg`,
      });
      return;
    }
    if (!primary) {
      setPrimary(batch.batchCode);
      setInput1(full);
      setScanMsg({
        tone: fifoNote(batch) ? "warn" : "ok",
        text: `Batch set: ${batch.batchCode} · ${batch.productName} · ${batch.remainingKg} kg${fifoNote(batch)}`,
      });
    } else if (twoPart && !secondary) {
      setSecondary(batch.batchCode);
      setInput2(full);
      setScanMsg({
        tone: "ok",
        text: `Chips/sticks batch set: ${batch.batchCode} · ${batch.productName} · ${batch.remainingKg} kg`,
      });
    } else if (!twoPart) {
      // Single-batch mode with a different batch already picked — rescanning
      // corrects the selection rather than being silently ignored.
      setPrimary(batch.batchCode);
      setInput1(full);
      setScanMsg({
        tone: fifoNote(batch) ? "warn" : "ok",
        text: `Batch set: ${batch.batchCode} · ${batch.productName} · ${batch.remainingKg} kg${fifoNote(batch)}`,
      });
    } else {
      setScanMsg({ tone: "err", text: "Both batch slots are already filled — clear one first" });
    }
  }

  // The scanner's decode callback is bound once per camera toggle, but which
  // batch a scan should fill (primary vs secondary) depends on state that
  // changes between scans — route through a ref so it always calls the
  // latest resolveScan, not the one closed over when the camera started.
  const resolveScanRef = useRef(resolveScan);
  useEffect(() => {
    resolveScanRef.current = resolveScan;
  });

  // Camera scanner (html5-qrcode): only mounted while toggled on, since it
  // needs a camera permission grant and keeps the stream open while running.
  useEffect(() => {
    if (!cameraOn) return;
    let cancelled = false;
    import("html5-qrcode").then(({ Html5Qrcode }) => {
      if (cancelled) return;
      const scanner = new Html5Qrcode("pack-qr-reader");
      scannerRef.current = scanner;
      scanner
        .start(
          { facingMode: "environment" },
          { fps: 10, qrbox: 220 },
          (decoded) => resolveScanRef.current(decoded),
          () => {}, // per-frame "nothing decoded yet" — not an error
        )
        .catch((err) => setScanMsg({ tone: "err", text: `Camera error: ${err}` }));
    });
    return () => {
      cancelled = true;
      scannerRef.current
        ?.stop()
        .catch(() => {})
        .then(() => scannerRef.current?.clear());
      scannerRef.current = null;
    };
  }, [cameraOn]);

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

      <div className="rounded-lg border border-[var(--panel-border)] bg-[var(--app-bg-tint)] p-3">
        <div className="flex items-end gap-2">
          <label className="flex flex-1 flex-col gap-1">
            <span className={label}>Scan batch label (or type the code)</span>
            <input
              className={field}
              value={scanInput}
              onChange={(e) => setScanInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  resolveScan(scanInput);
                }
              }}
              placeholder="e.g. RF-01"
              autoComplete="off"
            />
          </label>
          <button
            type="button"
            onClick={() => setCameraOn((v) => !v)}
            title={cameraOn ? "Stop camera scan" : "Scan with camera instead"}
            className={`btn flex items-center gap-1.5 px-3 py-2 ${
              cameraOn
                ? "bg-[var(--danger-soft-bg)] text-[var(--danger)]"
                : "bg-[var(--panel-border)] text-[var(--text-secondary)]"
            }`}
          >
            {cameraOn ? <X size={16} /> : <Camera size={16} />}
            {cameraOn ? "Stop" : "Camera"}
          </button>
        </div>
        {cameraOn && <div id="pack-qr-reader" className="mt-2 w-full overflow-hidden rounded-lg" />}
        {scanMsg && (
          <p
            className={`mt-2 text-xs ${
              scanMsg.tone === "ok"
                ? "text-[var(--ok)]"
                : scanMsg.tone === "warn"
                  ? "text-[var(--warn)]"
                  : "text-[var(--danger)]"
            }`}
          >
            {scanMsg.text}
          </p>
        )}
      </div>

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
        className="btn btn-primary w-full px-4 py-2.5"
      >
        {busy ? "Checking out…" : "Check out bulk"}
      </button>
    </form>
  );
}
