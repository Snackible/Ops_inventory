"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { X } from "@phosphor-icons/react";
import SearchableSelect from "./SearchableSelect";
import { postJson, QueuedError } from "@/pwa/offline/mutate";
import QueuedNote from "@/pwa/components/QueuedNote";

const CHANNELS: { value: string; label: string }[] = [
  { value: "b2b", label: "B2B" },
  { value: "ecom", label: "Ecom" },
  { value: "gtmt", label: "GT/MT" },
  { value: "other", label: "Other" },
];

export interface HamperOption {
  hamper_code: string;
  box_name: string;
  quantity: number;
}
export interface SkuOption {
  sku: string;
  remaining: number;
}
export interface DeliveryOrderOption {
  ref: string;
  client: string;
  kind: string;
  products: string;
  status: string;
}

interface Carton {
  sku: string;
  qty: number;
}

const field = "field";

export default function DispatchForm({
  hampers,
  skus,
  orders,
}: {
  hampers: HamperOption[];
  skus: SkuOption[];
  orders: DeliveryOrderOption[];
}) {
  const router = useRouter();
  const [channel, setChannel] = useState("b2b");
  const [chosen, setChosen] = useState<Record<string, boolean>>({});
  const [cartons, setCartons] = useState<Carton[]>([]);
  const [orderRef, setOrderRef] = useState("");
  const [customerRef, setCustomerRef] = useState("");
  const [courier, setCourier] = useState("");
  const [trackingNo, setTrackingNo] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queued, setQueued] = useState(false);
  const [created, setCreated] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setCreated(null);
    setQueued(false);
    try {
      const hamperCodes = hampers.filter((h) => chosen[h.hamper_code]).map((h) => h.hamper_code);
      const data = await postJson<{ dispatch: { dispatch_code: string } }>("/api/dispatch", {
        channel,
        orderRef: channel === "b2b" ? orderRef || null : null,
        customerRef: customerRef || null,
        courier: courier || null,
        trackingNo: trackingNo || null,
        invoiceNo: invoiceNo || null,
        hamperCodes,
        cartons: cartons.filter((c) => c.sku && c.qty > 0),
      });
      setCreated(data.dispatch.dispatch_code);
      setChosen({});
      setCartons([]);
      setOrderRef("");
      setCustomerRef("");
      setCourier("");
      setTrackingNo("");
      setInvoiceNo("");
      router.refresh();
    } catch (e) {
      if (e instanceof QueuedError) {
        setQueued(true);
        setChosen({});
        setCartons([]);
        setOrderRef("");
        setCustomerRef("");
        setCourier("");
        setTrackingNo("");
        setInvoiceNo("");
        return;
      }
      setError(e instanceof Error ? e.message : "Something went wrong");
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
      {created && (
        <div className="rounded-lg border border-[var(--ok)] bg-[var(--ok-soft-bg)] px-3 py-2 text-sm text-[var(--ok)]">
          Logged <span className="font-mono font-semibold">{created}</span>.
        </div>
      )}

      <label className="flex flex-col gap-1">
        <span className="field-label">Channel</span>
        <select
          className={field}
          value={channel}
          onChange={(e) => {
            setChannel(e.target.value);
            if (e.target.value !== "b2b") setOrderRef("");
          }}
        >
          {CHANNELS.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      </label>

      <div>
        <span className="field-label">Approved hampers</span>
        {hampers.length === 0 ? (
          <p className="mt-1 text-sm text-[var(--text-muted)]">None waiting to ship.</p>
        ) : (
          <div className="mt-1 space-y-1">
            {hampers.map((h) => (
              <label key={h.hamper_code} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={Boolean(chosen[h.hamper_code])}
                  onChange={(e) => setChosen((c) => ({ ...c, [h.hamper_code]: e.target.checked }))}
                />
                <span className="font-mono text-xs text-[var(--accent-soft-fg)]">{h.hamper_code}</span>
                <span className="text-[var(--text-muted)]">
                  {h.quantity} × {h.box_name}
                </span>
              </label>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-2">
        <span className="field-label">Loose cartons (optional)</span>
        {cartons.map((c, idx) => (
          <div key={idx} className="flex gap-2">
            <select
              className={`flex-1 ${field}`}
              value={c.sku}
              onChange={(e) => setCartons((cs) => cs.map((x, i) => (i === idx ? { ...x, sku: e.target.value } : x)))}
            >
              <option value="">Select SKU…</option>
              {skus.map((s) => (
                <option key={s.sku} value={s.sku}>
                  {s.sku} ({s.remaining} left)
                </option>
              ))}
            </select>
            <input
              className={`w-20 ${field}`}
              type="number"
              min="1"
              value={c.qty}
              onChange={(e) => setCartons((cs) => cs.map((x, i) => (i === idx ? { ...x, qty: Number(e.target.value) } : x)))}
            />
            <button
              type="button"
              onClick={() => setCartons((cs) => cs.filter((_, i) => i !== idx))}
              aria-label="Remove this carton line"
              className="btn btn-ghost px-2 py-0"
            >
              <X size={13} />
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => setCartons((cs) => [...cs, { sku: "", qty: 1 }])}
          className="text-xs text-[var(--accent)] hover:underline"
        >
          + Add cartons
        </button>
      </div>

      {channel === "b2b" && orders.length > 0 && (
        <label className="flex flex-col gap-1">
          <span className="field-label">B2B order (optional)</span>
          <SearchableSelect
            value={orderRef}
            options={orders.map((o) => ({
              value: o.ref,
              label: `${o.ref} · ${o.client}${o.status ? ` · ${o.status}` : ""}`,
              searchText: `${o.ref} ${o.client} ${o.products} ${o.kind}`,
            }))}
            extra={orderRef ? [{ value: "", label: "Clear selection" }] : []}
            placeholder="Search Delivery Tracker order (ref, client or item)…"
            onSelect={(v) => {
              setOrderRef(v);
              const picked = orders.find((o) => o.ref === v);
              if (picked && !customerRef) setCustomerRef(picked.client);
            }}
          />
          <span className="text-[11px] text-[var(--text-muted)]">
            From the Delivery Tracker&apos;s order sheet, for reference only — this doesn&apos;t
            update that order&apos;s status.
          </span>
        </label>
      )}

      <div className="grid grid-cols-2 gap-3">
        <input className={field} placeholder="Customer ref" value={customerRef} onChange={(e) => setCustomerRef(e.target.value)} />
        <input className={field} placeholder="Courier" value={courier} onChange={(e) => setCourier(e.target.value)} />
        <input className={field} placeholder="Tracking no." value={trackingNo} onChange={(e) => setTrackingNo(e.target.value)} />
        <input className={field} placeholder="Invoice no." value={invoiceNo} onChange={(e) => setInvoiceNo(e.target.value)} />
      </div>

      <button
        type="submit"
        disabled={busy}
        className="btn btn-primary w-full px-4 py-2.5"
      >
        {busy ? "Logging…" : "Log dispatch"}
      </button>
    </form>
  );
}
