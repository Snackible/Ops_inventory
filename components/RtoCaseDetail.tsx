"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, X } from "@phosphor-icons/react";
import {
  RTO_ACTIONS,
  RTO_CHANNELS,
  RTO_CONDITIONS,
  type RtoAction,
  type RtoCaseDetail as RtoCaseDetailData,
  type RtoCondition,
  type RtoStatus,
} from "@/lib/rto";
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

async function patch(url: string, body: unknown) {
  const res = await fetch(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.ok === false) throw new Error(json.error ?? `Failed (${res.status})`);
  return json.data;
}

function money(n: number): string {
  return `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}

function catalogName(catalog: CatalogItem[], sku: string): string | undefined {
  return catalog.find((c) => c.id === sku)?.name;
}

const field = "field";
const STATUS_LABEL: Record<RtoStatus, string> = { open: "Open", in_progress: "In progress", closed: "Closed" };

export default function RtoCaseDetail({ detail, catalog }: { detail: RtoCaseDetailData; catalog: CatalogItem[] }) {
  const router = useRouter();
  const { case: c, lines, log, packaging, pnl } = detail;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function changeStatus(status: RtoStatus) {
    setBusy(true);
    setError(null);
    try {
      await patch(`/api/rto/${c.case_code}`, { status });
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update status");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {error && (
        <div className="rounded-lg border border-[var(--danger)] bg-[var(--danger-soft-bg)] px-3 py-2 text-sm text-[var(--danger)]">
          {error}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="card p-4 text-sm">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">Case</h2>
          <dl className="mt-2 space-y-1.5">
            <Row label="Invoice no." value={c.invoice_no} />
            <Row label="Dispatch date" value={c.dispatch_date} />
            <Row label="Cancel date" value={c.cancel_date} />
            <Row label="Arrival date" value={c.arrival_date} />
            <Row label="Owner" value={c.owner} />
            <Row label="Forward freight" value={money(c.forward_freight)} />
            <Row label="Return freight" value={money(c.return_freight)} />
            <Row label="Vendor recovery" value={money(c.vendor_recovery)} />
          </dl>
          <div className="mt-3 flex items-center gap-2">
            <span className="badge badge-accent capitalize">{STATUS_LABEL[c.status]}</span>
            {c.status !== "in_progress" && c.status !== "closed" && (
              <button type="button" disabled={busy} onClick={() => changeStatus("in_progress")} className="btn btn-ghost px-2.5 py-1 text-xs">
                Mark in progress
              </button>
            )}
            {c.status !== "closed" && (
              <button type="button" disabled={busy} onClick={() => changeStatus("closed")} className="btn btn-ghost px-2.5 py-1 text-xs">
                Close case
              </button>
            )}
          </div>
        </div>

        <div className="card p-4 text-sm">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            P&amp;L · {pnl.result === "provisional" ? "Provisional" : "Final"}
          </h2>
          <dl className="mt-2 space-y-1.5">
            <Row label="Units returned" value={String(pnl.unitsReturned)} />
            <Row label="Product cost returned" value={money(pnl.productCostReturned)} />
            <Row label="Cash received" value={money(pnl.cashReceived)} />
            <Row label="Net loss" value={money(pnl.netLoss)} emphasis="danger" />
            <Row label="Amount saved" value={money(pnl.amountSaved)} emphasis="ok" />
            <Row label="Recovery %" value={pnl.recoveryPct === null ? "—" : `${pnl.recoveryPct.toFixed(1)}%`} />
            <Row label="Pending" value={`${pnl.pendingUnits} units · ${money(pnl.pendingCost)}`} />
          </dl>
        </div>
      </div>

      <BatchLinesSection caseCode={c.case_code} lines={lines} catalog={catalog} />
      <DispositionSection caseCode={c.case_code} log={log} lines={lines} />
      <PackagingSection
        caseCode={c.case_code}
        packaging={packaging}
        skus={Array.from(new Set(lines.map((l) => l.sku)))}
        batchNos={Array.from(new Set(lines.map((l) => l.batch_no)))}
        catalog={catalog}
      />
    </div>
  );
}

function Row({ label, value, emphasis }: { label: string; value: string | null; emphasis?: "danger" | "ok" }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-[var(--text-muted)]">{label}</dt>
      <dd
        className={`font-medium ${
          emphasis === "danger" ? "text-[var(--danger)]" : emphasis === "ok" ? "text-[var(--ok)]" : "text-[var(--text-primary)]"
        }`}
      >
        {value || "—"}
      </dd>
    </div>
  );
}

function SectionShell({
  title,
  count,
  adding,
  onToggle,
  children,
  form,
}: {
  title: string;
  count: number;
  adding: boolean;
  onToggle: () => void;
  children: React.ReactNode;
  form: React.ReactNode;
}) {
  return (
    <section className="card p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
          {title} ({count})
        </h2>
        <button type="button" onClick={onToggle} className="btn btn-ghost flex items-center gap-1 px-2 py-1 text-xs">
          {adding ? <X size={13} /> : <Plus size={13} />}
          {adding ? "Cancel" : "Add"}
        </button>
      </div>
      {adding && <div className="mt-3">{form}</div>}
      <div className="mt-3 space-y-1.5">{children}</div>
    </section>
  );
}

function BatchLinesSection({
  caseCode,
  lines,
  catalog,
}: {
  caseCode: string;
  lines: RtoCaseDetailData["lines"];
  catalog: CatalogItem[];
}) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sku, setSku] = useState("");
  const [batchNo, setBatchNo] = useState("");
  const [qtyReturned, setQtyReturned] = useState("");
  const [qtyDamaged, setQtyDamaged] = useState("");
  const [unitCost, setUnitCost] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [condition, setCondition] = useState<RtoCondition>("intact");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await post(`/api/rto/${caseCode}/lines`, {
        sku,
        batchNo,
        qtyReturned: Number(qtyReturned),
        qtyDamaged: qtyDamaged ? Number(qtyDamaged) : 0,
        unitCost: unitCost ? Number(unitCost) : 0,
        expiryDate: expiryDate || null,
        condition,
      });
      setSku("");
      setBatchNo("");
      setQtyReturned("");
      setQtyDamaged("");
      setUnitCost("");
      setExpiryDate("");
      setCondition("intact");
      setAdding(false);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add batch line");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SectionShell
      title="Batch lines"
      count={lines.length}
      adding={adding}
      onToggle={() => setAdding((a) => !a)}
      form={
        <form onSubmit={submit} className="space-y-2.5">
          {error && <p className="text-xs text-[var(--danger)]">{error}</p>}
          <div className="grid grid-cols-2 gap-2.5">
            <input className={field} list="rto-batch-catalog" placeholder="SKU" value={sku} onChange={(e) => setSku(e.target.value)} required />
            <input className={field} placeholder="Batch no." value={batchNo} onChange={(e) => setBatchNo(e.target.value)} required />
            <datalist id="rto-batch-catalog">
              {catalog.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </datalist>
          </div>
          {sku && (
            <p className="-mt-1.5 text-xs text-[var(--text-muted)]">
              {catalogName(catalog, sku) ?? "Not in the catalog — will still be saved as typed"}
            </p>
          )}
          <div className="grid grid-cols-3 gap-2.5">
            <input className={field} type="number" min="0" placeholder="Qty returned" value={qtyReturned} onChange={(e) => setQtyReturned(e.target.value)} required />
            <input className={field} type="number" min="0" placeholder="Qty damaged" value={qtyDamaged} onChange={(e) => setQtyDamaged(e.target.value)} />
            <input className={field} type="number" min="0" step="0.01" placeholder="Unit cost" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <input className={field} type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} placeholder="Expiry date" />
            <select className={field} value={condition} onChange={(e) => setCondition(e.target.value as RtoCondition)}>
              {RTO_CONDITIONS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" disabled={busy} className="btn btn-primary w-full px-3 py-2 text-sm">
            {busy ? "Adding…" : "Add batch line"}
          </button>
        </form>
      }
    >
      {lines.length === 0 ? (
        <p className="text-sm text-[var(--text-muted)]">None yet.</p>
      ) : (
        lines.map((l) => (
          <div key={l.id} className="flex items-center gap-2.5 rounded-[10px] border border-[var(--panel-border)] px-3 py-2 text-sm">
            <span className="min-w-0 flex-1">
              <span className="font-mono text-xs text-[var(--accent-soft-fg)]">{l.batch_no}</span>
              <span className="ml-2 text-[var(--text-secondary)]">{catalogName(catalog, l.sku) ?? l.sku}</span>
              <span className="ml-2 text-xs text-[var(--text-muted)]">
                {l.qty_returned} returned{l.qty_damaged > 0 ? ` · ${l.qty_damaged} damaged` : ""}
              </span>
            </span>
            <span className="shrink-0 rounded-full bg-[var(--c-rose-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--c-rose)]">
              {RTO_CONDITIONS.find((c) => c.value === l.condition)?.label ?? l.condition}
            </span>
          </div>
        ))
      )}
    </SectionShell>
  );
}

function DispositionSection({
  caseCode,
  log,
  lines,
}: {
  caseCode: string;
  log: RtoCaseDetailData["log"];
  lines: RtoCaseDetailData["lines"];
}) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [batchNo, setBatchNo] = useState("");
  const [action, setAction] = useState<RtoAction>("resold");
  const [channel, setChannel] = useState("");
  const [qty, setQty] = useState("");
  const [cashReceived, setCashReceived] = useState("");
  const [otherCost, setOtherCost] = useState("");
  const [addToStock, setAddToStock] = useState(false);

  const selectedLine = lines.find((l) => l.batch_no === batchNo);
  const canAddToStock = selectedLine?.condition === "intact";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await post(`/api/rto/${caseCode}/log`, {
        batchNo,
        action,
        channel: channel || null,
        qty: Number(qty),
        cashReceived: cashReceived ? Number(cashReceived) : 0,
        otherCost: otherCost ? Number(otherCost) : 0,
        addToStock: canAddToStock && addToStock,
      });
      setBatchNo("");
      setQty("");
      setCashReceived("");
      setOtherCost("");
      setAddToStock(false);
      setAdding(false);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not log disposition");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SectionShell
      title="Disposition log"
      count={log.length}
      adding={adding}
      onToggle={() => setAdding((a) => !a)}
      form={
        <form onSubmit={submit} className="space-y-2.5">
          {error && <p className="text-xs text-[var(--danger)]">{error}</p>}
          <div className="grid grid-cols-2 gap-2.5">
            <select
              className={field}
              value={batchNo}
              onChange={(e) => {
                setBatchNo(e.target.value);
                setAddToStock(false);
              }}
              required
            >
              <option value="">Batch no…</option>
              {Array.from(new Set(lines.map((l) => l.batch_no))).map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
            <select className={field} value={action} onChange={(e) => setAction(e.target.value as RtoAction)}>
              {RTO_ACTIONS.map((a) => (
                <option key={a.value} value={a.value}>
                  {a.label}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <select className={field} value={channel} onChange={(e) => setChannel(e.target.value)}>
              <option value="">No channel…</option>
              {RTO_CHANNELS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
            <input className={field} type="number" min="1" placeholder="Qty" value={qty} onChange={(e) => setQty(e.target.value)} required />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <input className={field} type="number" min="0" step="0.01" placeholder="Cash received" value={cashReceived} onChange={(e) => setCashReceived(e.target.value)} />
            <input className={field} type="number" min="0" step="0.01" placeholder="Other cost" value={otherCost} onChange={(e) => setOtherCost(e.target.value)} />
          </div>
          <label className={`flex items-center gap-2 text-xs ${canAddToStock ? "text-[var(--text-secondary)]" : "text-[var(--text-muted)]"}`}>
            <input
              type="checkbox"
              checked={addToStock}
              disabled={!canAddToStock}
              onChange={(e) => setAddToStock(e.target.checked)}
            />
            {canAddToStock
              ? "Add this qty back to sellable stock"
              : "Add back to stock — only for intact batch lines"}
          </label>
          <button type="submit" disabled={busy} className="btn btn-primary w-full px-3 py-2 text-sm">
            {busy ? "Logging…" : "Log disposition"}
          </button>
        </form>
      }
    >
      {log.length === 0 ? (
        <p className="text-sm text-[var(--text-muted)]">None yet.</p>
      ) : (
        log.map((d) => (
          <div key={d.id} className="flex items-center gap-2.5 rounded-[10px] border border-[var(--panel-border)] px-3 py-2 text-sm">
            <span className="min-w-0 flex-1">
              <span className="font-mono text-xs text-[var(--accent-soft-fg)]">{d.batch_no}</span>
              <span className="ml-2 text-[var(--text-secondary)]">
                {RTO_ACTIONS.find((a) => a.value === d.action)?.label ?? d.action}
              </span>
              <span className="ml-2 text-xs text-[var(--text-muted)]">{d.qty} units</span>
              {d.added_to_stock && (
                <span className="ml-2 rounded-full bg-[var(--ok-soft-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--ok)]">
                  +stock
                </span>
              )}
            </span>
            <span className="shrink-0 text-xs text-[var(--text-muted)]">{money(d.cash_received)}</span>
          </div>
        ))
      )}
    </SectionShell>
  );
}

function PackagingSection({
  caseCode,
  packaging,
  skus,
  batchNos,
  catalog,
}: {
  caseCode: string;
  packaging: RtoCaseDetailData["packaging"];
  skus: string[];
  batchNos: string[];
  catalog: CatalogItem[];
}) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [item, setItem] = useState("");
  const [sku, setSku] = useState("");
  const [batchNo, setBatchNo] = useState("");
  const [qtyReturned, setQtyReturned] = useState("");
  const [qtyReused, setQtyReused] = useState("");
  const [qtyScrapped, setQtyScrapped] = useState("");
  const [unitCost, setUnitCost] = useState("");
  const [partOfResoldGoods, setPartOfResoldGoods] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await post(`/api/rto/${caseCode}/packaging`, {
        item,
        sku: sku || null,
        batchNo: batchNo || null,
        qtyReturned: qtyReturned ? Number(qtyReturned) : 0,
        qtyReused: qtyReused ? Number(qtyReused) : 0,
        qtyScrapped: qtyScrapped ? Number(qtyScrapped) : 0,
        unitCost: unitCost ? Number(unitCost) : 0,
        partOfResoldGoods,
      });
      setItem("");
      setSku("");
      setBatchNo("");
      setQtyReturned("");
      setQtyReused("");
      setQtyScrapped("");
      setUnitCost("");
      setPartOfResoldGoods(false);
      setAdding(false);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add packaging entry");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SectionShell
      title="Packaging log"
      count={packaging.length}
      adding={adding}
      onToggle={() => setAdding((a) => !a)}
      form={
        <form onSubmit={submit} className="space-y-2.5">
          {error && <p className="text-xs text-[var(--danger)]">{error}</p>}
          <input className={field} placeholder="Item (e.g. shipper carton)" value={item} onChange={(e) => setItem(e.target.value)} required />
          <div className="grid grid-cols-2 gap-2.5">
            <input className={field} list="rto-packaging-skus" placeholder="SKU received (optional)" value={sku} onChange={(e) => setSku(e.target.value)} />
            <input className={field} list="rto-packaging-batches" placeholder="Batch no. (optional)" value={batchNo} onChange={(e) => setBatchNo(e.target.value)} />
            <datalist id="rto-packaging-skus">
              {Array.from(new Set([...skus, ...catalog.map((c) => c.id)])).map((s) => (
                <option key={s} value={s}>
                  {catalogName(catalog, s)}
                </option>
              ))}
            </datalist>
            <datalist id="rto-packaging-batches">
              {batchNos.map((b) => (
                <option key={b} value={b} />
              ))}
            </datalist>
          </div>
          {sku && (
            <p className="-mt-1.5 text-xs text-[var(--text-muted)]">
              {catalogName(catalog, sku) ?? "Not in the catalog — will still be saved as typed"}
            </p>
          )}
          <div className="grid grid-cols-3 gap-2.5">
            <input className={field} type="number" min="0" placeholder="Returned" value={qtyReturned} onChange={(e) => setQtyReturned(e.target.value)} />
            <input className={field} type="number" min="0" placeholder="Reused" value={qtyReused} onChange={(e) => setQtyReused(e.target.value)} />
            <input className={field} type="number" min="0" placeholder="Scrapped" value={qtyScrapped} onChange={(e) => setQtyScrapped(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <input className={field} type="number" min="0" step="0.01" placeholder="Unit cost" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} />
            <label className="flex items-center gap-1.5 text-sm">
              <input type="checkbox" checked={partOfResoldGoods} onChange={(e) => setPartOfResoldGoods(e.target.checked)} />
              Part of resold goods
            </label>
          </div>
          <button type="submit" disabled={busy} className="btn btn-primary w-full px-3 py-2 text-sm">
            {busy ? "Adding…" : "Add packaging entry"}
          </button>
        </form>
      }
    >
      {packaging.length === 0 ? (
        <p className="text-sm text-[var(--text-muted)]">None yet.</p>
      ) : (
        packaging.map((p) => (
          <div key={p.id} className="flex items-center gap-2.5 rounded-[10px] border border-[var(--panel-border)] px-3 py-2 text-sm">
            <span className="min-w-0 flex-1">
              {p.sku && <span className="font-mono text-xs text-[var(--accent-soft-fg)]">{p.sku}</span>}
              {p.batch_no && <span className="ml-1.5 font-mono text-xs text-[var(--text-muted)]">({p.batch_no})</span>}
              <span className="ml-2 text-[var(--text-secondary)]">{p.item}</span>
              <span className="ml-2 text-xs text-[var(--text-muted)]">
                {p.qty_reused} reused · {p.qty_scrapped} scrapped
              </span>
            </span>
            {p.part_of_resold_goods && (
              <span className="shrink-0 rounded-full bg-[var(--ok-soft-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--ok)]">
                in resale
              </span>
            )}
          </div>
        ))
      )}
    </SectionShell>
  );
}
