"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

export interface BoxOption {
  id: string;
  name: string;
  maxItems: number | null;
}
export interface SkuOption {
  sku: string;
  remaining: number;
}
export interface AddOnOption {
  id: string;
  name: string;
}

interface Line {
  sku: string;
  qty: number;
}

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

const field = "rounded-lg border border-[var(--input-border)] bg-[var(--input-bg)] px-3 py-2 text-sm";

export default function HamperForm({
  boxes,
  skus,
  addOns,
}: {
  boxes: BoxOption[];
  skus: SkuOption[];
  addOns: AddOnOption[];
}) {
  const router = useRouter();
  const [boxId, setBoxId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [lines, setLines] = useState<Line[]>([{ sku: "", qty: 1 }]);
  const [chosenAddOns, setChosenAddOns] = useState<Record<string, boolean>>({});
  const [overLimitReason, setOverLimitReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);

  const box = boxes.find((b) => b.id === boxId);
  const itemsPerHamper = lines.reduce((a, l) => a + (l.sku ? Number(l.qty) || 0 : 0), 0);
  const overLimit = Boolean(box?.maxItems && itemsPerHamper > box.maxItems);

  const skuRemaining = useMemo(() => new Map(skus.map((s) => [s.sku, s.remaining])), [skus]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setCreated(null);
    try {
      const items = [
        ...lines.filter((l) => l.sku).map((l) => ({ sku: l.sku, qtyPerHamper: Number(l.qty) })),
        ...addOns
          .filter((a) => chosenAddOns[a.id])
          .map((a) => ({ label: a.name, qtyPerHamper: 1, isAddon: true })),
      ];
      const data = await post("/api/hampers", {
        boxName: box?.name ?? "",
        boxPresetId: boxId,
        maxItems: box?.maxItems ?? null,
        quantity: Number(quantity),
        items,
        overLimitReason: overLimit ? overLimitReason : null,
      });
      setCreated(data.hamper.hamper_code);
      setLines([{ sku: "", qty: 1 }]);
      setChosenAddOns({});
      setQuantity("");
      setOverLimitReason("");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  if (skus.length === 0) {
    return (
      <div className="card p-4 text-sm text-[var(--text-muted)]">
        No packed stock to build hampers from yet. Pack some bags first.
      </div>
    );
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
          Submitted <span className="font-mono font-semibold">{created}</span> for QC.
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-[var(--text-muted)]">Box preset</span>
          <select className={field} value={boxId} onChange={(e) => setBoxId(e.target.value)} required>
            <option value="">Select box…</option>
            {boxes.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
                {b.maxItems ? ` (max ${b.maxItems})` : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-[var(--text-muted)]">How many hampers</span>
          <input className={field} type="number" min="1" step="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} required />
        </label>
      </div>

      <div className="space-y-2">
        <span className="text-xs font-medium text-[var(--text-muted)]">
          Items per hamper{box?.maxItems ? ` (${itemsPerHamper}/${box.maxItems})` : ""}
        </span>
        {lines.map((l, idx) => (
          <div key={idx} className="flex gap-2">
            <select
              className={`flex-1 ${field}`}
              value={l.sku}
              onChange={(e) => setLines((ls) => ls.map((x, i) => (i === idx ? { ...x, sku: e.target.value } : x)))}
            >
              <option value="">Select SKU…</option>
              {skus.map((s) => (
                <option key={s.sku} value={s.sku}>
                  {s.sku} ({s.remaining} left)
                </option>
              ))}
            </select>
            <input
              className={`w-16 ${field}`}
              type="number"
              min="1"
              step="1"
              value={l.qty}
              onChange={(e) => setLines((ls) => ls.map((x, i) => (i === idx ? { ...x, qty: Number(e.target.value) } : x)))}
            />
            {lines.length > 1 && (
              <button
                type="button"
                onClick={() => setLines((ls) => ls.filter((_, i) => i !== idx))}
                className="rounded-lg border border-[var(--panel-border)] px-2 text-sm text-[var(--text-muted)]"
              >
                ×
              </button>
            )}
          </div>
        ))}
        <button
          type="button"
          onClick={() => setLines((ls) => [...ls, { sku: "", qty: 1 }])}
          className="text-xs text-[var(--accent)] hover:underline"
        >
          + Add item
        </button>
      </div>

      {addOns.length > 0 && (
        <div className="space-y-1">
          <span className="text-xs font-medium text-[var(--text-muted)]">Add-ons</span>
          <div className="flex flex-wrap gap-3">
            {addOns.map((a) => (
              <label key={a.id} className="flex items-center gap-1.5 text-sm">
                <input
                  type="checkbox"
                  checked={Boolean(chosenAddOns[a.id])}
                  onChange={(e) => setChosenAddOns((c) => ({ ...c, [a.id]: e.target.checked }))}
                />
                {a.name}
              </label>
            ))}
          </div>
        </div>
      )}

      {overLimit && (
        <div className="rounded-lg border border-[var(--warn)] bg-[var(--warn-soft-bg)] p-3">
          <p className="text-xs text-[var(--warn)]">
            {itemsPerHamper} items is over the box limit of {box?.maxItems}. Give a reason.
          </p>
          <input
            className={`mt-2 w-full ${field}`}
            placeholder="Reason for going over the limit…"
            value={overLimitReason}
            onChange={(e) => setOverLimitReason(e.target.value)}
            required
          />
        </div>
      )}

      <button
        type="submit"
        disabled={busy}
        className="w-full rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-[var(--accent-fg)] disabled:opacity-50"
      >
        {busy ? "Submitting…" : "Submit hamper batch for QC"}
      </button>
    </form>
  );
}
