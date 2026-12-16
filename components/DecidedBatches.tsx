"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Batch } from "@/lib/batches";

// Read-only history of already-decided lots (accepted/held/rejected) — so QC
// can look back at what went through, and attach a photo to any of them at
// any time, decision already made or not.

const STATUS_STYLE: Record<string, string> = {
  accepted: "bg-[var(--ok-soft-bg)] text-[var(--ok)]",
  held: "bg-[var(--warn-soft-bg)] text-[var(--warn)]",
  rejected: "bg-[var(--danger-soft-bg)] text-[var(--danger)]",
};

async function patch(code: string, body: unknown) {
  const res = await fetch(`/api/inward/batches/${code}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.ok === false) throw new Error(json.error ?? `Request failed (${res.status})`);
  return json.data;
}

export default function DecidedBatches({ batches }: { batches: Batch[] }) {
  const router = useRouter();
  const [uploading, setUploading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onPhotoChange(code: string, e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(code);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/photos", { method: "POST", body: form });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) throw new Error(json.error ?? `Upload failed (${res.status})`);
      await patch(code, { photoUrl: json.data.photo.url });
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't upload the photo");
    } finally {
      setUploading(null);
    }
  }

  if (batches.length === 0) {
    return <p className="text-sm text-[var(--text-muted)]">No decided lots yet.</p>;
  }

  return (
    <div className="space-y-3">
      {error && (
        <div className="rounded-lg border border-[var(--danger)] bg-[var(--danger-soft-bg)] px-3 py-2 text-sm text-[var(--danger)]">
          {error}
        </div>
      )}
      {batches.map((b) => (
        <div key={b.batch_code} className="card p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <span className="font-mono text-sm font-semibold text-[var(--accent-soft-fg)]">{b.batch_code}</span>
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${STATUS_STYLE[b.status] ?? ""}`}>
                {b.status}
              </span>
            </span>
            <span className="text-xs text-[var(--text-muted)]">
              {Number(b.quantity_kg)} {b.uom === "pcs" ? "pcs" : "kg"} · decided {b.decided_at?.slice(0, 10) ?? "—"}
              {b.decided_by && ` by ${b.decided_by}`}
            </span>
          </div>
          <div className="mt-1 text-sm">{b.product_name}</div>
          <div className="text-xs text-[var(--text-muted)]">
            Flavour {b.flavour_code} · Vendor {b.vendor_code}
          </div>
          {b.decision_note && (
            <div className="mt-1 text-xs text-[var(--text-muted)]">Note: {b.decision_note}</div>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-2">
            {b.decision_photo_url && (
              <a
                href={b.decision_photo_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-[var(--accent-soft-fg)] underline"
              >
                View photo
              </a>
            )}
            <label className="btn btn-ghost cursor-pointer px-2.5 py-1 text-xs">
              {uploading === b.batch_code ? "Uploading…" : b.decision_photo_url ? "Replace photo" : "Add a photo"}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => onPhotoChange(b.batch_code, e)}
                disabled={uploading === b.batch_code}
              />
            </label>
          </div>
        </div>
      ))}
    </div>
  );
}
