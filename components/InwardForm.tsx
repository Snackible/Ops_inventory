"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

// Register a bulk lot. Flavours and vendors are passed in from the server (M2
// master data). On submit the server generates the batch code; we just show it.

export interface FlavourOption {
  code: string;
  name: string;
  category: string | null;
}
export interface VendorOption {
  code: string;
  name: string;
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

const today = () => new Date().toISOString().slice(0, 10);

export default function InwardForm({
  flavours,
  vendors,
}: {
  flavours: FlavourOption[];
  vendors: VendorOption[];
}) {
  const router = useRouter();
  const [flavourCode, setFlavourCode] = useState("");
  const [vendorCode, setVendorCode] = useState("");
  const [quantityKg, setQuantityKg] = useState("");
  const [mfgDate, setMfgDate] = useState("");
  const [arrivalDate, setArrivalDate] = useState(today());
  const [bestBefore, setBestBefore] = useState("");
  const [poRef, setPoRef] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);

  const noMasters = flavours.length === 0 || vendors.length === 0;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setCreated(null);
    try {
      const flavour = flavours.find((f) => f.code === flavourCode);
      const data = await post("/api/inward/batches", {
        flavourCode,
        vendorCode,
        productName: flavour?.name ?? flavourCode,
        quantityKg: Number(quantityKg),
        arrivalDate,
        mfgDate: mfgDate || null,
        bestBefore: bestBefore || null,
        poRef: poRef.trim() || null,
      });
      setCreated(data.batch.batch_code);
      setQuantityKg("");
      setMfgDate("");
      setBestBefore("");
      setPoRef("");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  const field = "rounded-lg border border-[var(--input-border)] bg-[var(--input-bg)] px-3 py-2 text-sm";
  const label = "text-xs font-medium text-[var(--text-muted)]";

  return (
    <form onSubmit={submit} className="card space-y-3 p-4">
      {noMasters && (
        <div className="rounded-lg border border-[var(--warn)] bg-[var(--warn-soft-bg)] px-3 py-2 text-xs text-[var(--text-secondary)]">
          {flavours.length === 0
            ? "No flavour codes yet — run the migration to load them."
            : "No vendors — set the vendor sheet env vars to pick a supplier."}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-[var(--danger)] bg-[var(--danger-soft-bg)] px-3 py-2 text-sm text-[var(--danger)]">
          {error}
        </div>
      )}
      {created && (
        <div className="rounded-lg border border-[var(--ok)] bg-[var(--ok-soft-bg)] px-3 py-2 text-sm text-[var(--ok)]">
          Registered <span className="font-mono font-semibold">{created}</span> — now
          pending the admin arrival check.
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className={label}>Flavour</span>
          <select
            className={field}
            value={flavourCode}
            onChange={(e) => setFlavourCode(e.target.value)}
            required
          >
            <option value="">Select flavour…</option>
            {flavours.map((f) => (
              <option key={f.code} value={f.code}>
                {f.code} · {f.name}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className={label}>Vendor</span>
          <select
            className={field}
            value={vendorCode}
            onChange={(e) => setVendorCode(e.target.value)}
            required
          >
            <option value="">Select vendor…</option>
            {vendors.map((v) => (
              <option key={v.code} value={v.code}>
                {v.code} · {v.name}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className={label}>Quantity (kg)</span>
          <input
            className={field}
            type="number"
            min="0"
            step="0.01"
            value={quantityKg}
            onChange={(e) => setQuantityKg(e.target.value)}
            required
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className={label}>PO reference (optional)</span>
          <input
            className={field}
            placeholder="PO/07/Nov/26-27"
            value={poRef}
            onChange={(e) => setPoRef(e.target.value)}
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className={label}>Manufacture date</span>
          <input className={field} type="date" value={mfgDate} onChange={(e) => setMfgDate(e.target.value)} />
        </label>

        <label className="flex flex-col gap-1">
          <span className={label}>Arrival date</span>
          <input
            className={field}
            type="date"
            value={arrivalDate}
            onChange={(e) => setArrivalDate(e.target.value)}
            required
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className={label}>Vendor best-before</span>
          <input
            className={field}
            type="date"
            value={bestBefore}
            onChange={(e) => setBestBefore(e.target.value)}
          />
        </label>
      </div>

      <p className="text-xs text-[var(--text-muted)]">
        Label photo upload comes with M7 (Notifications &amp; photos).
      </p>

      <button
        type="submit"
        disabled={busy || noMasters}
        className="w-full rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-[var(--accent-fg)] disabled:opacity-50"
      >
        {busy ? "Registering…" : "Register bulk lot"}
      </button>
    </form>
  );
}
