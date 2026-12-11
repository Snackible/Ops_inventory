"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, X } from "@phosphor-icons/react";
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

interface ProductLineInput {
  sku: string;
  batchNo: string;
  qtyReturned: string;
  qtyDamaged: string;
  unitCost: string;
}

function emptyProductLine(): ProductLineInput {
  return { sku: "", batchNo: "", qtyReturned: "", qtyDamaged: "", unitCost: "" };
}

// Register a truck return or a bounced-back dispatch as a new RTO case — the
// Return_Cases step of the ported spreadsheet. It's "active" (awaiting
// delivery) until someone marks it delivered from the case page, where its
// product lines get decided Reuse or Trash. Any product rows filled in here
// (all optional) are created as the case's product lines in the same step —
// more can still be added later from the case's own detail page.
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
  const [products, setProducts] = useState<ProductLineInput[]>([emptyProductLine()]);
  const [dispatchDate, setDispatchDate] = useState("");
  const [cancelDate, setCancelDate] = useState("");
  const [expectedDelivery, setExpectedDelivery] = useState(todayStr());
  const [reason, setReason] = useState("");
  const [forwardFreight, setForwardFreight] = useState("");
  const [returnFreight, setReturnFreight] = useState("");
  const [owner, setOwner] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ caseCode: string; lineCount: number } | null>(null);
  const [lineErrors, setLineErrors] = useState<string[]>([]);

  function updateProduct(i: number, key: keyof ProductLineInput, value: string) {
    setProducts((prev) => prev.map((p, idx) => (idx === i ? { ...p, [key]: value } : p)));
  }

  function addProductRow() {
    setProducts((prev) => [...prev, emptyProductLine()]);
  }

  function removeProductRow(i: number) {
    setProducts((prev) => prev.filter((_, idx) => idx !== i));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setCreated(null);
    setLineErrors([]);
    try {
      const data = await post("/api/rto", {
        vendor: vendor || null,
        invoiceNo: invoiceNo || null,
        dispatchDate: dispatchDate || null,
        cancelDate: cancelDate || null,
        expectedDelivery,
        reason: reason || null,
        forwardFreight: forwardFreight ? Number(forwardFreight) : 0,
        returnFreight: returnFreight ? Number(returnFreight) : 0,
        owner: owner || null,
      });
      const caseCode = data.case.case_code as string;

      const filled = products.filter((p) => p.sku && p.batchNo);
      const failures: string[] = [];
      let added = 0;
      for (const p of filled) {
        try {
          await post(`/api/rto/${caseCode}/lines`, {
            sku: p.sku,
            batchNo: p.batchNo,
            qtyReturned: p.qtyReturned ? Number(p.qtyReturned) : 0,
            qtyDamaged: p.qtyDamaged ? Number(p.qtyDamaged) : 0,
            unitCost: p.unitCost ? Number(p.unitCost) : 0,
          });
          added += 1;
        } catch (lineErr) {
          failures.push(`${p.sku} (${p.batchNo}): ${lineErr instanceof Error ? lineErr.message : "could not be added"}`);
        }
      }

      setCreated({ caseCode, lineCount: added });
      setLineErrors(failures);
      setVendor("");
      setInvoiceNo("");
      setProducts([emptyProductLine()]);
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
          Registered <span className="font-mono font-semibold">{created.caseCode}</span>
          {created.lineCount > 0 ? ` with ${created.lineCount} product line${created.lineCount === 1 ? "" : "s"}` : ""} —
          it&apos;s in Active RTOs until marked delivered. Add more product lines from the case page.
        </div>
      )}
      {lineErrors.length > 0 && (
        <div className="space-y-1 rounded-lg border border-[var(--warn)] bg-[var(--warn-soft-bg)] px-3 py-2 text-xs text-[var(--warn)]">
          <p className="font-medium">Some product lines couldn&apos;t be added:</p>
          {lineErrors.map((msg) => (
            <p key={msg}>{msg}</p>
          ))}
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

      <div className="space-y-2.5 rounded-[10px] border border-[var(--panel-border)] p-3">
        <div className="flex items-center justify-between">
          <span className="field-label">Products returned</span>
          <button type="button" onClick={addProductRow} className="btn btn-ghost flex items-center gap-1 px-2 py-1 text-xs">
            <Plus size={13} />
            Add another product
          </button>
        </div>
        {products.map((p, i) => (
          <div key={i} className="space-y-2 rounded-[8px] border border-[var(--panel-border)] p-2.5">
            <div className="grid grid-cols-2 gap-2.5">
              <input
                className={field}
                list="rto-case-catalog"
                placeholder="SKU"
                value={p.sku}
                onChange={(e) => updateProduct(i, "sku", e.target.value)}
              />
              <input
                className={field}
                placeholder="Batch no."
                value={p.batchNo}
                onChange={(e) => updateProduct(i, "batchNo", e.target.value)}
              />
            </div>
            {p.sku && (
              <p className="text-xs text-[var(--text-muted)]">
                {catalog.find((c) => c.id === p.sku)?.name ?? "Not in the catalog — will still be saved as typed"}
              </p>
            )}
            <div className="grid grid-cols-3 gap-2.5">
              <input
                className={field}
                type="number"
                min="0"
                placeholder="Qty returned"
                value={p.qtyReturned}
                onChange={(e) => updateProduct(i, "qtyReturned", e.target.value)}
              />
              <input
                className={field}
                type="number"
                min="0"
                placeholder="Qty damaged"
                value={p.qtyDamaged}
                onChange={(e) => updateProduct(i, "qtyDamaged", e.target.value)}
              />
              <input
                className={field}
                type="number"
                min="0"
                step="0.01"
                placeholder="Unit cost"
                value={p.unitCost}
                onChange={(e) => updateProduct(i, "unitCost", e.target.value)}
              />
            </div>
            {products.length > 1 && (
              <button
                type="button"
                onClick={() => removeProductRow(i)}
                className="btn btn-ghost flex items-center gap-1 px-2 py-1 text-xs text-[var(--danger)]"
              >
                <X size={13} />
                Remove product
              </button>
            )}
          </div>
        ))}
        <datalist id="rto-case-catalog">
          {catalog.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </datalist>
        <p className="text-xs text-[var(--text-muted)]">
          Optional — leave blank and add product lines later from the case page. Manufacturing/expiry dates
          aren&apos;t needed yet — only once a line is marked Reuse.
        </p>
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
