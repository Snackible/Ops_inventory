"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, X } from "@phosphor-icons/react";
import { RTO_ACTIONS } from "@/lib/rtoActions";
import type { RtoCaseDetail as RtoCaseDetailData, RtoStatus } from "@/lib/rto";
import type { CatalogItem } from "@/lib/ratecard";
import { postJson as post, patchJson as patch, QueuedError } from "@/pwa/offline/mutate";
import QueuedNote from "@/pwa/components/QueuedNote";

function money(n: number): string {
  return `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}

function catalogName(catalog: CatalogItem[], sku: string): string | undefined {
  return catalog.find((c) => c.id === sku)?.name;
}

const field = "field";
const STATUS_LABEL: Record<RtoStatus, string> = { open: "Open", in_progress: "In progress", closed: "Closed" };

export default function RtoCaseDetail({
  detail,
  catalog,
  isAdmin,
}: {
  detail: RtoCaseDetailData;
  catalog: CatalogItem[];
  isAdmin: boolean;
}) {
  const router = useRouter();
  const { case: c, lines, log, packaging, pnl } = detail;
  const [error, setError] = useState<string | null>(null);
  const [queued, setQueued] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deliveredDate, setDeliveredDate] = useState(() => new Date().toISOString().slice(0, 10));
  const delivered = c.arrival_date !== null;
  const pendingLines = lines.filter((l) => !l.decision).length;

  async function changeStatus(status: RtoStatus) {
    setBusy(true);
    setError(null);
    setQueued(false);
    try {
      await patch(`/api/rto/${c.case_code}`, { status });
      router.refresh();
    } catch (e) {
      if (e instanceof QueuedError) setQueued(true);
      else setError(e instanceof Error ? e.message : "Could not update status");
    } finally {
      setBusy(false);
    }
  }

  async function markDelivered() {
    setBusy(true);
    setError(null);
    setQueued(false);
    try {
      await patch(`/api/rto/${c.case_code}`, { deliveredDate });
      router.refresh();
    } catch (e) {
      if (e instanceof QueuedError) setQueued(true);
      else setError(e instanceof Error ? e.message : "Could not mark delivered");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <QueuedNote show={queued} />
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
            <Row label="Expected delivery" value={c.expected_delivery} />
            <Row label="Delivered" value={c.arrival_date} />
            <Row label="Owner" value={c.owner} />
            <Row label="Forward freight" value={money(c.forward_freight)} />
            <Row label="Return freight" value={money(c.return_freight)} />
            <Row label="Vendor recovery" value={money(c.vendor_recovery)} />
          </dl>
          {isAdmin && !delivered && (
            <div className="mt-3 flex items-center gap-2 rounded-[10px] border border-[var(--panel-border)] p-2">
              <input
                className={field}
                type="date"
                value={deliveredDate}
                onChange={(e) => setDeliveredDate(e.target.value)}
              />
              <button type="button" disabled={busy} onClick={markDelivered} className="btn btn-primary shrink-0 px-2.5 py-1.5 text-xs">
                Mark delivered
              </button>
            </div>
          )}
          <div className="mt-3 flex items-center gap-2">
            <span className="badge badge-accent capitalize">{STATUS_LABEL[c.status]}</span>
            {!delivered && <span className="badge bg-[var(--warn-soft-bg)] text-[var(--warn)]">Active</span>}
            {c.status !== "in_progress" && c.status !== "closed" && (
              <button type="button" disabled={busy} onClick={() => changeStatus("in_progress")} className="btn btn-ghost px-2.5 py-1 text-xs">
                Mark in progress
              </button>
            )}
            {c.status !== "closed" && (
              <button
                type="button"
                disabled={busy || pendingLines > 0}
                onClick={() => changeStatus("closed")}
                title={pendingLines > 0 ? `${pendingLines} product line(s) still need a Reuse or Trash decision` : undefined}
                className="btn btn-ghost px-2.5 py-1 text-xs"
              >
                Close case
              </button>
            )}
          </div>
          {c.status !== "closed" && pendingLines > 0 && (
            <p className="mt-1.5 text-xs text-[var(--warn)]">
              {pendingLines} product line{pendingLines === 1 ? "" : "s"} still need{pendingLines === 1 ? "s" : ""} a Reuse
              or Trash decision before this case can be closed.
            </p>
          )}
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

      <ProductLinesSection caseCode={c.case_code} lines={lines} catalog={catalog} delivered={delivered} isAdmin={isAdmin} />
      <DispositionHistory log={log} />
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

function ProductLinesSection({
  caseCode,
  lines,
  catalog,
  delivered,
  isAdmin,
}: {
  caseCode: string;
  lines: RtoCaseDetailData["lines"];
  catalog: CatalogItem[];
  delivered: boolean;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queued, setQueued] = useState(false);
  const [sku, setSku] = useState("");
  const [batchNo, setBatchNo] = useState("");
  const [qtyReturned, setQtyReturned] = useState("");
  const [qtyDamaged, setQtyDamaged] = useState("");
  const [unitCost, setUnitCost] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setQueued(false);
    try {
      await post(`/api/rto/${caseCode}/lines`, {
        sku,
        batchNo,
        qtyReturned: Number(qtyReturned),
        qtyDamaged: qtyDamaged ? Number(qtyDamaged) : 0,
        unitCost: unitCost ? Number(unitCost) : 0,
      });
      setSku("");
      setBatchNo("");
      setQtyReturned("");
      setQtyDamaged("");
      setUnitCost("");
      setAdding(false);
      router.refresh();
    } catch (e) {
      if (e instanceof QueuedError) {
        setQueued(true);
        setSku("");
        setBatchNo("");
        setQtyReturned("");
        setQtyDamaged("");
        setUnitCost("");
        setAdding(false);
      } else setError(e instanceof Error ? e.message : "Could not add product line");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SectionShell
      title="Product lines"
      count={lines.length}
      adding={adding}
      onToggle={() => setAdding((a) => !a)}
      form={
        <form onSubmit={submit} className="space-y-2.5">
          <QueuedNote show={queued} />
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
          <p className="text-xs text-[var(--text-muted)]">
            Manufacturing/expiry date aren&apos;t needed yet — only once this line is marked Reuse.
          </p>
          <button type="submit" disabled={busy} className="btn btn-primary w-full px-3 py-2 text-sm">
            {busy ? "Adding…" : "Add product line"}
          </button>
        </form>
      }
    >
      {lines.length === 0 ? (
        <p className="text-sm text-[var(--text-muted)]">None yet.</p>
      ) : (
        lines.map((l) => (
          <ProductLineRow key={l.id} caseCode={caseCode} line={l} catalog={catalog} delivered={delivered} isAdmin={isAdmin} />
        ))
      )}
    </SectionShell>
  );
}

function ProductLineRow({
  caseCode,
  line: l,
  catalog,
  delivered,
  isAdmin,
}: {
  caseCode: string;
  line: RtoCaseDetailData["lines"][number];
  catalog: CatalogItem[];
  delivered: boolean;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [reusing, setReusing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queued, setQueued] = useState(false);
  const [mfgDate, setMfgDate] = useState(l.mfg_date ?? "");
  const [expiryDate, setExpiryDate] = useState(l.expiry_date ?? "");

  async function decide(decision: "reuse" | "trash") {
    setBusy(true);
    setError(null);
    setQueued(false);
    try {
      await post(`/api/rto/${caseCode}/decide`, {
        batchNo: l.batch_no,
        decision,
        mfgDate: mfgDate || null,
        expiryDate: expiryDate || null,
      });
      setReusing(false);
      router.refresh();
    } catch (e) {
      if (e instanceof QueuedError) {
        setQueued(true);
        setReusing(false);
      } else setError(e instanceof Error ? e.message : "Could not record the decision");
    } finally {
      setBusy(false);
    }
  }

  const canDecide = isAdmin && delivered && !l.decision;

  return (
    <div className="rounded-[10px] border border-[var(--panel-border)] px-3 py-2 text-sm">
      <div className="flex items-center gap-2.5">
        <span className="min-w-0 flex-1">
          <span className="font-mono text-xs text-[var(--accent-soft-fg)]">{l.batch_no}</span>
          <span className="ml-2 text-[var(--text-secondary)]">{catalogName(catalog, l.sku) ?? l.sku}</span>
          <span className="ml-2 text-xs text-[var(--text-muted)]">
            {l.qty_returned} returned{l.qty_damaged > 0 ? ` · ${l.qty_damaged} damaged` : ""}
          </span>
        </span>
        {l.decision ? (
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
              l.decision === "reuse" ? "bg-[var(--ok-soft-bg)] text-[var(--ok)]" : "bg-[var(--c-rose-soft)] text-[var(--c-rose)]"
            }`}
          >
            {l.decision === "reuse" ? "Reused" : "Trashed"}
          </span>
        ) : !delivered ? (
          <span className="shrink-0 text-xs text-[var(--text-muted)]">Awaiting delivery</span>
        ) : (
          <span className="shrink-0 rounded-full bg-[var(--warn-soft-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--warn)]">
            Needs decision
          </span>
        )}
      </div>
      {l.decision === "reuse" && (l.mfg_date || l.expiry_date) && (
        <p className="mt-1 text-xs text-[var(--text-muted)]">
          {l.mfg_date && `Mfd ${l.mfg_date}`}
          {l.mfg_date && l.expiry_date && " · "}
          {l.expiry_date && `Expires ${l.expiry_date}`}
        </p>
      )}
      {canDecide && !reusing && (
        <div className="mt-2.5 flex gap-2 border-t border-[var(--panel-border)] pt-2.5">
          <QueuedNote show={queued} />
          {error && <p className="w-full text-xs text-[var(--danger)]">{error}</p>}
          <button
            type="button"
            disabled={busy}
            onClick={() => setReusing(true)}
            className="btn flex-1 bg-[var(--ok)] px-3 py-2 text-sm font-semibold text-white"
          >
            Reuse
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => decide("trash")}
            className="btn flex-1 bg-[var(--danger)] px-3 py-2 text-sm font-semibold text-white"
          >
            {busy ? "Saving…" : "Trash"}
          </button>
        </div>
      )}
      {canDecide && reusing && (
        <div className="mt-2.5 space-y-2 border-t border-[var(--panel-border)] pt-2.5">
          <QueuedNote show={queued} />
          {error && <p className="text-xs text-[var(--danger)]">{error}</p>}
          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="field-label">Mfg. date</span>
              <input className={field} type="date" value={mfgDate} onChange={(e) => setMfgDate(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="field-label">Expiry date</span>
              <input className={field} type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} />
            </label>
          </div>
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => setReusing(false)} className="btn btn-ghost px-3 py-2 text-sm">
              Back
            </button>
            <button
              type="button"
              disabled={busy || !mfgDate || !expiryDate}
              onClick={() => decide("reuse")}
              className="btn flex-1 bg-[var(--ok)] px-3 py-2 text-sm font-semibold text-white"
            >
              {busy ? "Saving…" : "Confirm reuse"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Read-only history of the disposition log — Reuse/Trash (via BatchLinesSection)
 * is how new entries get made now; the detailed 7-action form that used to live
 * here is retired from the admin flow, but old cases' entries still show.
 */
function DispositionHistory({ log }: { log: RtoCaseDetailData["log"] }) {
  if (log.length === 0) return null;
  return (
    <section className="card p-4">
      <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
        Disposition history ({log.length})
      </h2>
      <div className="mt-3 space-y-1.5">
        {log.map((d) => (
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
        ))}
      </div>
    </section>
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
  const [queued, setQueued] = useState(false);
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
    setQueued(false);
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
      if (e instanceof QueuedError) {
        setQueued(true);
        setItem("");
        setSku("");
        setBatchNo("");
        setQtyReturned("");
        setQtyReused("");
        setQtyScrapped("");
        setUnitCost("");
        setPartOfResoldGoods(false);
        setAdding(false);
      } else setError(e instanceof Error ? e.message : "Could not add packaging entry");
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
          <QueuedNote show={queued} />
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
