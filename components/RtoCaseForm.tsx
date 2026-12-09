"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { CatalogItem } from "@/lib/ratecard";

async function post(url: string, body: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.ok === false) throw new Error(json.error ?? `Failed (${res.status})`);
  return json.data;
}

const field = "field";

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

const COMMON_REASONS = [
  "Delivery slot missed",
  "Transit damage",
  "Wrong address",
  "Customer refused delivery",
  "Vendor return",
  "Order cancelled",
];

// Register a truck return or a bounced-back dispatch as a new RTO case — the
// Return_Cases step of the ported spreadsheet. It's "active" (awaiting
// delivery) until someone marks it delivered from the case page, where its
// batch lines get decided Reuse or Trash. SKU/batch/qty here (all optional)
// create the case's first batch line in the same step, for the common
// single-batch case — more lines are added from the case's own detail page.
export default function RtoCaseForm({
  catalog,
  vendors,
  owners,
}: {
  catalog: CatalogItem[];
  vendors: string[];
  owners: string[];
}) {
  const router = useRouter();
  const [vendor, setVendor] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [sku, setSku] = useState("");
  const [batchNo, setBatchNo] = useState("");
  const [qtyReturned, setQtyReturned] = useState("");
  const [dispatchDate, setDispatchDate] = useState("");
  const [cancelDate, setCancelDate] = useState("");
  const [expectedDelivery, setExpectedDelivery] = useState(todayStr());
  const [reason, setReason] = useState("");
  const [forwardFreight, setForwardFreight] = useState("");
  const [returnFreight, setReturnFreight] = useState("");
  const [owner, setOwner] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setCreated(null);
    try {
      const data = await post("/api/rto", {
        vendor: vendor || null,
        invoiceNo: invoiceNo || null,
        sku: sku || null,
        batchNo: batchNo || null,
        qtyReturned: qtyReturned ? Number(qtyReturned) : 0,
        dispatchDate: dispatchDate || null,
        cancelDate: cancelDate || null,
        expectedDelivery,
        reason: reason || null,
        forwardFreight: forwardFreight ? Number(forwardFreight) : 0,
        returnFreight: returnFreight ? Number(returnFreight) : 0,
        owner: owner || null,
      });
      setCreated(data.case.case_code);
      setVendor("");
      setInvoiceNo("");
      setSku("");
      setBatchNo("");
      setQtyReturned("");
      setDispatchDate("");
      setCancelDate("");
      setExpectedDelivery(todayStr());
      setReason("");
      setForwardFreight("");
      setReturnFreight("");
      setOwner("");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card space-y-3 p-4">
      {error && (
        <div className="rounded-lg border border-[var(--danger)] bg-[var(--danger-soft-bg)] px-3 py-2 text-sm text-[var(--danger)]">
          {error}
        </div>
      )}
      {created && (
        <div className="rounded-lg border border-[var(--ok)] bg-[var(--ok-soft-bg)] px-3 py-2 text-sm text-[var(--ok)]">
          Registered <span className="font-mono font-semibold">{created}</span> — it&apos;s in Active RTOs until
          marked delivered. Add more batch lines from the case page.
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1">
          <span className="field-label">Vendor / source</span>
          <input className={field} list="rto-vendors" value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder="Who shipped it" />
          <datalist id="rto-vendors">
            {vendors.map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
        </label>
        <label className="flex flex-col gap-1">
          <span className="field-label">Invoice no.</span>
          <input className={field} value={invoiceNo} onChange={(e) => setInvoiceNo(e.target.value)} />
        </label>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <label className="flex flex-col gap-1">
          <span className="field-label">SKU</span>
          <input
            className={field}
            list="rto-case-catalog"
            value={sku}
            onChange={(e) => setSku(e.target.value)}
            placeholder="What's coming back"
          />
          <datalist id="rto-case-catalog">
            {catalog.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </datalist>
          {sku && (
            <span className="text-xs text-[var(--text-muted)]">
              {catalog.find((c) => c.id === sku)?.name ?? "Not in the catalog — will still be saved as typed"}
            </span>
          )}
        </label>
        <label className="flex flex-col gap-1">
          <span className="field-label">Batch no.</span>
          <input className={field} value={batchNo} onChange={(e) => setBatchNo(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="field-label">Qty returned</span>
          <input className={field} type="number" min="0" value={qtyReturned} onChange={(e) => setQtyReturned(e.target.value)} />
        </label>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <label className="flex flex-col gap-1">
          <span className="field-label">Dispatch date</span>
          <input className={field} type="date" value={dispatchDate} onChange={(e) => setDispatchDate(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="field-label">Cancel date</span>
          <input className={field} type="date" value={cancelDate} onChange={(e) => setCancelDate(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="field-label">Expected delivery</span>
          <input className={field} type="date" value={expectedDelivery} onChange={(e) => setExpectedDelivery(e.target.value)} required />
        </label>
      </div>

      <label className="flex flex-col gap-1">
        <span className="field-label">Reason</span>
        <input
          className={field}
          list="rto-reasons"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="e.g. Delivery slot missed, transit damage…"
        />
        <datalist id="rto-reasons">
          {COMMON_REASONS.map((r) => (
            <option key={r} value={r} />
          ))}
        </datalist>
      </label>

      <div className="grid grid-cols-3 gap-3">
        <label className="flex flex-col gap-1">
          <span className="field-label">Forward freight</span>
          <input className={field} type="number" min="0" step="0.01" value={forwardFreight} onChange={(e) => setForwardFreight(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="field-label">Return freight</span>
          <input className={field} type="number" min="0" step="0.01" value={returnFreight} onChange={(e) => setReturnFreight(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="field-label">Owner</span>
          <input className={field} list="rto-owners" value={owner} onChange={(e) => setOwner(e.target.value)} placeholder="Who's handling this case" />
          <datalist id="rto-owners">
            {owners.map((o) => (
              <option key={o} value={o} />
            ))}
          </datalist>
        </label>
      </div>

      <button type="submit" disabled={busy} className="btn btn-primary w-full px-4 py-2.5">
        {busy ? "Accepting…" : "Accept RTO case"}
      </button>
    </form>
  );
}
