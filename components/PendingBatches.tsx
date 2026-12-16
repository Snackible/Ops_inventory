"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Batch } from "@/lib/batches";
import { patchJson, QueuedError } from "@/pwa/offline/mutate";
import QueuedNote from "@/pwa/components/QueuedNote";

// The admin arrival check: accept (stock becomes packable), hold, or reject with
// an optional note. Reject alerts the packer + admin via the event log (M7).

export default function PendingBatches({ batches }: { batches: Batch[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [queuedCodes, setQueuedCodes] = useState<Set<string>>(new Set());
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [photoUploading, setPhotoUploading] = useState<string | null>(null);

  async function onPhotoChange(code: string, e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoUploading(code);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/photos", { method: "POST", body: form });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) throw new Error(json.error ?? `Upload failed (${res.status})`);
      setPhotoUrls((p) => ({ ...p, [code]: json.data.photo.url }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't upload the photo");
    } finally {
      setPhotoUploading(null);
    }
  }

  async function decide(code: string, decision: "accept" | "hold" | "reject") {
    if (queuedCodes.has(code)) return; // already saved offline — don't queue a second decision
    setBusy(code);
    setError(null);
    // Open the label tab synchronously, inside the click's user gesture — a
    // window.open after the await is treated as a non-gesture popup and gets
    // blocked. We point the already-open tab at the label once accept succeeds,
    // and close it if the accept fails.
    const labelWin = decision === "accept" ? window.open("", "_blank") : null;
    try {
      await patchJson(`/api/inward/batches/${code}`, { decision, note: notes[code] || null, photoUrl: photoUrls[code] || null });
      if (labelWin) labelWin.location.href = `/inward/label/${code}`;
      router.refresh();
    } catch (e) {
      labelWin?.close();
      if (e instanceof QueuedError) {
        setQueuedCodes((q) => new Set(q).add(code));
        return;
      }
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  }

  if (batches.length === 0) {
    return <p className="text-sm text-[var(--text-muted)]">Nothing awaiting a check.</p>;
  }

  return (
    <div className="space-y-3">
      <QueuedNote show={queuedCodes.size > 0}>
        Decision saved for {[...queuedCodes].join(", ")} — it will sync when you&apos;re back online.
      </QueuedNote>
      {error && (
        <div className="rounded-lg border border-[var(--danger)] bg-[var(--danger-soft-bg)] px-3 py-2 text-sm text-[var(--danger)]">
          {error}
        </div>
      )}
      {batches.map((b) => (
        <div key={b.batch_code} className="card p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <span className="font-mono text-sm font-semibold text-[var(--accent-soft-fg)]">
                {b.batch_code}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                  b.status === "held"
                    ? "bg-[var(--warn-soft-bg)] text-[var(--warn)]"
                    : "bg-[var(--panel-border)] text-[var(--text-muted)]"
                }`}
              >
                {b.status}
              </span>
            </span>
            <span className="text-xs text-[var(--text-muted)]">
              {Number(b.quantity_kg)} {b.uom === "pcs" ? "pcs" : "kg"} · arrived {b.arrival_date}
            </span>
          </div>
          <div className="mt-1 text-sm">{b.product_name}</div>
          <div className="text-xs text-[var(--text-muted)]">
            Flavour {b.flavour_code} · Vendor {b.vendor_code}
            {b.mfg_date && ` · mfg ${b.mfg_date}`}
            {b.best_before && ` · best before ${b.best_before}`}
            {b.po_ref && ` · PO ${b.po_ref}`}
            {b.registered_by && ` · registered by ${b.registered_by}`}
          </div>
          {b.invoice_url ? (
            <a
              href={b.invoice_url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-block text-xs text-[var(--accent-soft-fg)] underline"
            >
              View invoice
            </a>
          ) : (
            <div className="mt-1 text-xs text-[var(--warn)]">No invoice uploaded</div>
          )}
          {b.status === "held" && b.decision_note && (
            <div className="mt-2 rounded-lg border border-[var(--warn)] bg-[var(--warn-soft-bg)] px-3 py-1.5 text-xs text-[var(--warn)]">
              Held: {b.decision_note}
            </div>
          )}

          <input
            className="field mt-3 w-full"
            placeholder="Note (reason for hold/reject)…"
            value={notes[b.batch_code] ?? ""}
            onChange={(e) => setNotes((n) => ({ ...n, [b.batch_code]: e.target.value }))}
          />

          <label className="btn mt-2 flex w-full cursor-pointer items-center justify-center gap-2 border-2 border-dashed border-[var(--danger)] bg-[var(--danger-soft-bg)] px-3 py-2 text-xs font-semibold text-[var(--danger)]">
            {photoUploading === b.batch_code
              ? "Uploading…"
              : photoUrls[b.batch_code]
                ? "Photo attached — tap to replace"
                : "Upload a photo (e.g. damage proof for reject)"}
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => onPhotoChange(b.batch_code, e)}
              disabled={photoUploading === b.batch_code}
            />
          </label>
          {photoUrls[b.batch_code] && (
            <a
              href={photoUrls[b.batch_code]}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-block text-xs text-[var(--accent-soft-fg)] underline"
            >
              View uploaded photo
            </a>
          )}

          <div className="mt-2 flex gap-2">
            <button
              disabled={busy === b.batch_code}
              onClick={() => decide(b.batch_code, "accept")}
              className="btn flex-1 bg-[var(--ok)] px-3 py-2 text-xs text-white"
            >
              Accept
            </button>
            <button
              disabled={busy === b.batch_code}
              onClick={() => decide(b.batch_code, "hold")}
              className="btn flex-1 bg-[var(--warn)] px-3 py-2 text-xs text-white"
            >
              Hold
            </button>
            <button
              disabled={busy === b.batch_code}
              onClick={() => decide(b.batch_code, "reject")}
              className="btn flex-1 border border-[var(--danger)] px-3 py-2 text-xs text-[var(--danger)]"
            >
              Reject
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
