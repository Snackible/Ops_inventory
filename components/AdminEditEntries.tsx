"use client";

import { useState } from "react";

// Admin correction tool for four kinds of past entries. Each tab loads one
// record by its code and PATCHes only the fields that change — the actual
// stock-ledger math (and the guards against corrupting it) live server-side
// in lib/batches.ts, lib/hampers.ts, lib/dispatch.ts and lib/packing.ts.

type Kind = "batch" | "hamper" | "dispatch" | "run";

const TABS: { kind: Kind; label: string }[] = [
  { kind: "batch", label: "Inward lots" },
  { kind: "hamper", label: "Hamper batches" },
  { kind: "dispatch", label: "Dispatch records" },
  { kind: "run", label: "Pack runs" },
];

async function getJson(url: string) {
  const res = await fetch(url, { cache: "no-store" });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.ok === false) throw new Error(json.error ?? `Request failed (${res.status})`);
  return json.data;
}
async function patchJson(url: string, body: unknown) {
  const res = await fetch(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.ok === false) throw new Error(json.error ?? `Request failed (${res.status})`);
  return json.data;
}

function CodeLoader({
  placeholder,
  onLoad,
}: {
  placeholder: string;
  onLoad: (code: string) => void;
}) {
  const [code, setCode] = useState("");
  return (
    <form
      className="flex gap-2"
      onSubmit={(ev) => {
        ev.preventDefault();
        if (code.trim()) onLoad(code.trim());
      }}
    >
      <input
        className="field flex-1"
        placeholder={placeholder}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        autoCapitalize="characters"
      />
      <button className="btn btn-primary px-4 py-2">Load</button>
    </form>
  );
}

function StatusLine({ error, saved }: { error: string | null; saved: boolean }) {
  if (error) {
    return (
      <div className="mt-3 rounded-lg border border-[var(--danger)] bg-[var(--danger-soft-bg)] px-3 py-2 text-sm text-[var(--danger)]">
        {error}
      </div>
    );
  }
  if (saved) {
    return (
      <div className="mt-3 rounded-lg border border-[var(--ok)] bg-[var(--ok-soft-bg)] px-3 py-2 text-sm text-[var(--ok)]">
        Saved.
      </div>
    );
  }
  return null;
}

// ── Inward lots ──────────────────────────────────────────────────────────────

function EditBatch() {
  const [batch, setBatch] = useState<Record<string, string | null> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  async function load(code: string) {
    setError(null);
    setSaved(false);
    try {
      const data = await getJson(`/api/inward/batches/${code}`);
      setBatch(data.batch);
    } catch (e) {
      setBatch(null);
      setError(e instanceof Error ? e.message : "Couldn't load that lot");
    }
  }

  async function save() {
    if (!batch) return;
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const data = await patchJson(`/api/inward/batches/${batch.batch_code}`, {
        edit: {
          productName: batch.product_name,
          mfgDate: batch.mfg_date,
          arrivalDate: batch.arrival_date,
          bestBefore: batch.best_before,
          poRef: batch.po_ref,
          quantityKg: Number(batch.quantity_kg),
        },
      });
      setBatch(data.batch);
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <CodeLoader placeholder="Batch code, e.g. PR07-00042" onLoad={load} />
      {batch && (
        <div className="card mt-4 space-y-3 p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span className="font-mono text-[var(--accent-soft-fg)]">{batch.batch_code}</span>
            <span>
              {batch.flavour_code} · {batch.vendor_code} · {batch.status}
            </span>
          </div>
          <label className="block">
            <span className="field-label">Product name</span>
            <input
              className="field mt-1 w-full"
              value={batch.product_name ?? ""}
              onChange={(e) => setBatch({ ...batch, product_name: e.target.value })}
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="field-label">Quantity (kg)</span>
              <input
                type="number"
                step="0.001"
                className="field mt-1 w-full"
                value={batch.quantity_kg ?? ""}
                onChange={(e) => setBatch({ ...batch, quantity_kg: e.target.value })}
              />
            </label>
            <label className="block">
              <span className="field-label">PO ref</span>
              <input
                className="field mt-1 w-full"
                value={batch.po_ref ?? ""}
                onChange={(e) => setBatch({ ...batch, po_ref: e.target.value || null })}
              />
            </label>
            <label className="block">
              <span className="field-label">Arrival date</span>
              <input
                type="date"
                className="field mt-1 w-full"
                value={batch.arrival_date ?? ""}
                onChange={(e) => setBatch({ ...batch, arrival_date: e.target.value })}
              />
            </label>
            <label className="block">
              <span className="field-label">Mfg date</span>
              <input
                type="date"
                className="field mt-1 w-full"
                value={batch.mfg_date ?? ""}
                onChange={(e) => setBatch({ ...batch, mfg_date: e.target.value || null })}
              />
            </label>
            <label className="block">
              <span className="field-label">Best before</span>
              <input
                type="date"
                className="field mt-1 w-full"
                value={batch.best_before ?? ""}
                onChange={(e) => setBatch({ ...batch, best_before: e.target.value || null })}
              />
            </label>
          </div>
          <p className="text-[11px] text-[var(--text-muted)]">
            Flavour and vendor are baked into the batch code and can&apos;t be changed here. A quantity change on an
            accepted lot is applied as a correction to the stock ledger, refused if it would push remaining stock
            below zero.
          </p>
          <button type="button" disabled={busy} onClick={save} className="btn btn-primary px-4 py-2">
            Save
          </button>
        </div>
      )}
      <StatusLine error={error} saved={saved} />
    </div>
  );
}

// ── Hamper batches ───────────────────────────────────────────────────────────

function EditHamper() {
  const [hamper, setHamper] = useState<Record<string, string | number | null> | null>(null);
  const [items, setItems] = useState<{ sku: string | null; label: string | null; qty_per_hamper: number }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  async function load(code: string) {
    setError(null);
    setSaved(false);
    try {
      const data = await getJson(`/api/hampers/${code}`);
      setHamper(data.hamper);
      setItems(data.items ?? []);
    } catch (e) {
      setHamper(null);
      setError(e instanceof Error ? e.message : "Couldn't load that batch");
    }
  }

  async function save() {
    if (!hamper) return;
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const data = await patchJson(`/api/hampers/${hamper.hamper_code}`, {
        edit: {
          boxName: hamper.box_name,
          clientRef: hamper.client_ref,
          itemsPerHamper: Number(hamper.items_per_hamper),
          quantity: Number(hamper.quantity),
        },
      });
      setHamper(data.hamper);
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <CodeLoader placeholder="Hamper code, e.g. HMP-00001" onLoad={load} />
      {hamper && (
        <div className="card mt-4 space-y-3 p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span className="font-mono text-[var(--accent-soft-fg)]">{hamper.hamper_code}</span>
            <span>{hamper.status}</span>
          </div>
          <label className="block">
            <span className="field-label">Box name</span>
            <input
              className="field mt-1 w-full"
              value={(hamper.box_name as string) ?? ""}
              onChange={(e) => setHamper({ ...hamper, box_name: e.target.value })}
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="field-label">Quantity (hampers)</span>
              <input
                type="number"
                className="field mt-1 w-full"
                value={hamper.quantity ?? ""}
                onChange={(e) => setHamper({ ...hamper, quantity: e.target.value })}
              />
            </label>
            <label className="block">
              <span className="field-label">Items per hamper</span>
              <input
                type="number"
                className="field mt-1 w-full"
                value={hamper.items_per_hamper ?? ""}
                onChange={(e) => setHamper({ ...hamper, items_per_hamper: e.target.value })}
              />
            </label>
            <label className="col-span-2 block">
              <span className="field-label">Client ref</span>
              <input
                className="field mt-1 w-full"
                value={(hamper.client_ref as string) ?? ""}
                onChange={(e) => setHamper({ ...hamper, client_ref: e.target.value || null })}
              />
            </label>
          </div>
          {items.length > 0 && (
            <p className="text-[11px] text-[var(--text-muted)]">
              Contents: {items.map((i) => `${i.sku ?? i.label} ×${i.qty_per_hamper}`).join(", ")}
            </p>
          )}
          <p className="text-[11px] text-[var(--text-muted)]">
            A quantity change draws more packed stock (FIFO) or credits stock back to the runs this batch took from —
            refused if there isn&apos;t enough of either.
          </p>
          <button type="button" disabled={busy} onClick={save} className="btn btn-primary px-4 py-2">
            Save
          </button>
        </div>
      )}
      <StatusLine error={error} saved={saved} />
    </div>
  );
}

// ── Dispatch records ─────────────────────────────────────────────────────────

interface DispatchLine {
  id: number;
  kind: string;
  ref: string;
  qty: number;
  run_code: string | null;
}

function EditDispatch() {
  const [dispatch, setDispatch] = useState<Record<string, string | null> | null>(null);
  const [lines, setLines] = useState<DispatchLine[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  async function load(code: string) {
    setError(null);
    setSaved(false);
    try {
      const data = await getJson(`/api/dispatch/${code}`);
      setDispatch(data.dispatch);
      setLines(data.lines ?? []);
    } catch (e) {
      setDispatch(null);
      setError(e instanceof Error ? e.message : "Couldn't load that dispatch");
    }
  }

  async function save() {
    if (!dispatch) return;
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const data = await patchJson(`/api/dispatch/${dispatch.dispatch_code}`, {
        edit: {
          customerRef: dispatch.customer_ref,
          orderRef: dispatch.order_ref,
          courier: dispatch.courier,
          trackingNo: dispatch.tracking_no,
          invoiceNo: dispatch.invoice_no,
          note: dispatch.note,
        },
        lineEdits: lines.map((l) => ({ id: l.id, qty: l.qty })),
      });
      setDispatch(data.dispatch);
      setLines(data.lines ?? []);
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <CodeLoader placeholder="Dispatch code, e.g. DSP-00007" onLoad={load} />
      {dispatch && (
        <div className="card mt-4 space-y-3 p-4">
          <div className="text-xs text-[var(--text-muted)]">
            <span className="font-mono text-[var(--accent-soft-fg)]">{dispatch.dispatch_code}</span>
            {dispatch.channel && <span className="ml-2 uppercase">{dispatch.channel}</span>}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="field-label">Customer ref</span>
              <input
                className="field mt-1 w-full"
                value={dispatch.customer_ref ?? ""}
                onChange={(e) => setDispatch({ ...dispatch, customer_ref: e.target.value || null })}
              />
            </label>
            <label className="block">
              <span className="field-label">Order ref</span>
              <input
                className="field mt-1 w-full"
                value={dispatch.order_ref ?? ""}
                onChange={(e) => setDispatch({ ...dispatch, order_ref: e.target.value || null })}
              />
            </label>
            <label className="block">
              <span className="field-label">Courier</span>
              <input
                className="field mt-1 w-full"
                value={dispatch.courier ?? ""}
                onChange={(e) => setDispatch({ ...dispatch, courier: e.target.value || null })}
              />
            </label>
            <label className="block">
              <span className="field-label">Tracking no.</span>
              <input
                className="field mt-1 w-full"
                value={dispatch.tracking_no ?? ""}
                onChange={(e) => setDispatch({ ...dispatch, tracking_no: e.target.value || null })}
              />
            </label>
            <label className="block">
              <span className="field-label">Invoice no.</span>
              <input
                className="field mt-1 w-full"
                value={dispatch.invoice_no ?? ""}
                onChange={(e) => setDispatch({ ...dispatch, invoice_no: e.target.value || null })}
              />
            </label>
            <label className="block">
              <span className="field-label">Note</span>
              <input
                className="field mt-1 w-full"
                value={dispatch.note ?? ""}
                onChange={(e) => setDispatch({ ...dispatch, note: e.target.value || null })}
              />
            </label>
          </div>

          {lines.length > 0 && (
            <div>
              <span className="field-label">Lines</span>
              <ul className="mt-1 space-y-1.5">
                {lines.map((l, i) => (
                  <li key={l.id} className="flex items-center justify-between gap-2 text-sm">
                    <span className="min-w-0 truncate">
                      {l.kind === "hamper" ? l.ref : `${l.ref} (${l.run_code})`}
                    </span>
                    <input
                      type="number"
                      className="field w-20 px-2 py-1 text-right text-xs"
                      value={l.qty}
                      onChange={(e) => {
                        const next = [...lines];
                        next[i] = { ...l, qty: Number(e.target.value) };
                        setLines(next);
                      }}
                    />
                  </li>
                ))}
              </ul>
              <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
                A carton line&apos;s qty change is applied to the exact run it came off — refused if that run doesn&apos;t
                have enough left.
              </p>
            </div>
          )}

          <button type="button" disabled={busy} onClick={save} className="btn btn-primary px-4 py-2">
            Save
          </button>
        </div>
      )}
      <StatusLine error={error} saved={saved} />
    </div>
  );
}

// ── Pack runs ─────────────────────────────────────────────────────────────

interface PackSource {
  batch_code: string;
  input_kg: string;
  leftover_kg: string;
}

function EditPackingRun() {
  const [run, setRun] = useState<Record<string, string | number | null> | null>(null);
  const [sources, setSources] = useState<PackSource[]>([]);
  const [leftovers, setLeftovers] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  async function load(code: string) {
    setError(null);
    setSaved(false);
    try {
      const data = await getJson(`/api/packing/runs/${code}`);
      setRun(data.run);
      setSources(data.run.sources ?? []);
      setLeftovers(
        Object.fromEntries((data.run.sources ?? []).map((s: PackSource) => [s.batch_code, s.leftover_kg])),
      );
    } catch (e) {
      setRun(null);
      setError(e instanceof Error ? e.message : "Couldn't load that run");
    }
  }

  async function save() {
    if (!run) return;
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const data = await patchJson(`/api/packing/runs/${run.run_code}`, {
        packSizeG: Number(run.pack_size_g),
        bagsFilled: Number(run.bags_filled),
        leftovers: Object.fromEntries(Object.entries(leftovers).map(([k, v]) => [k, Number(v)])),
      });
      setRun(data.run);
      setSources(data.run.sources ?? []);
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <CodeLoader placeholder="Run code, e.g. PR07-00042-01" onLoad={load} />
      {run && run.status !== "completed" && (
        <p className="mt-4 text-sm text-[var(--text-muted)]">
          This run is still checked out — return it from the Pack page first.
        </p>
      )}
      {run && run.status === "completed" && (
        <div className="card mt-4 space-y-3 p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span className="font-mono text-[var(--accent-soft-fg)]">{run.run_code}</span>
            <span>{run.sku}</span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="field-label">Pack size (g)</span>
              <input
                type="number"
                className="field mt-1 w-full"
                value={run.pack_size_g ?? ""}
                onChange={(e) => setRun({ ...run, pack_size_g: e.target.value })}
              />
            </label>
            <label className="block">
              <span className="field-label">Bags filled</span>
              <input
                type="number"
                className="field mt-1 w-full"
                value={run.bags_filled ?? ""}
                onChange={(e) => setRun({ ...run, bags_filled: e.target.value })}
              />
            </label>
          </div>
          {sources.length > 0 && (
            <div>
              <span className="field-label">Bulk returned per source (kg)</span>
              <ul className="mt-1 space-y-1.5">
                {sources.map((s) => (
                  <li key={s.batch_code} className="flex items-center justify-between gap-2 text-sm">
                    <span className="font-mono text-xs text-[var(--text-secondary)]">
                      {s.batch_code} <span className="text-[var(--text-muted)]">/ {s.input_kg} kg taken</span>
                    </span>
                    <input
                      type="number"
                      step="0.001"
                      className="field w-24 px-2 py-1 text-right text-xs"
                      value={leftovers[s.batch_code] ?? ""}
                      onChange={(e) => setLeftovers({ ...leftovers, [s.batch_code]: e.target.value })}
                    />
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-[11px] text-[var(--text-muted)]">
            Consumed, packed weight and loss % recompute from these numbers. A pack-size change big enough to change
            the SKU isn&apos;t supported here — start a new run instead.
          </p>
          <button type="button" disabled={busy} onClick={save} className="btn btn-primary px-4 py-2">
            Save
          </button>
        </div>
      )}
      <StatusLine error={error} saved={saved} />
    </div>
  );
}

export default function AdminEditEntries() {
  const [tab, setTab] = useState<Kind>("batch");
  return (
    <div>
      <div className="flex flex-wrap gap-1.5">
        {TABS.map((t) => (
          <button
            key={t.kind}
            type="button"
            onClick={() => setTab(t.kind)}
            className={`rounded-full px-3 py-1.5 text-xs ${
              tab === t.kind
                ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                : "bg-[var(--panel-border)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="mt-4">
        {tab === "batch" && <EditBatch />}
        {tab === "hamper" && <EditHamper />}
        {tab === "dispatch" && <EditDispatch />}
        {tab === "run" && <EditPackingRun />}
      </div>
    </div>
  );
}
