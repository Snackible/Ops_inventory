"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Package, QrCode, X } from "@phosphor-icons/react";
import type { Batch } from "@/lib/batches";
import { toneSoftBg } from "@/lib/tone";

// Recent lots list on the Inward page. Admins can delete an accepted lot to
// undo a mis-entry - the API refuses once anything's been packed from it.

const STATUS_STYLE: Record<string, string> = {
  pending: "bg-[var(--warn-soft-bg)] text-[var(--warn)]",
  accepted: "bg-[var(--ok-soft-bg)] text-[var(--ok)]",
  held: "bg-[var(--warn-soft-bg)] text-[var(--warn)]",
  rejected: "bg-[var(--danger-soft-bg)] text-[var(--danger)]",
};

export default function RecentLots({
  batches,
  canDelete,
}: {
  batches: Batch[];
  canDelete: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function remove(code: string) {
    if (!window.confirm(`Delete lot ${code}? This can't be undone.`)) return;
    setBusy(code);
    setError(null);
    try {
      const res = await fetch(`/api/inward/batches/${code}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) throw new Error(json.error ?? `Request failed (${res.status})`);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  }

  if (batches.length === 0) {
    return <p className="mt-2 text-sm text-[var(--text-muted)]">None yet.</p>;
  }

  return (
    <div className="mt-2 space-y-1.5">
      {error && (
        <div className="rounded-lg border border-[var(--danger)] bg-[var(--danger-soft-bg)] px-3 py-2 text-sm text-[var(--danger)]">
          {error}
        </div>
      )}
      <ul className="space-y-1.5">
        {batches.map((b) => (
          <li key={b.batch_code} className="card flex items-center gap-2.5 px-3 py-2 text-sm">
            <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] ${toneSoftBg.blue}`}>
              <Package size={14} weight="duotone" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="font-mono text-xs text-[var(--accent-soft-fg)]">{b.batch_code}</span>
              <span className="ml-2 text-[var(--text-secondary)]">{b.product_name}</span>
            </span>
            <span className="flex shrink-0 items-center gap-2">
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${STATUS_STYLE[b.status] ?? ""}`}
              >
                {b.status}
              </span>
              <Link
                href={`/inward/label/${b.batch_code}`}
                target="_blank"
                title="Print a QR label for this lot"
                className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--accent-soft-bg)] hover:text-[var(--accent-soft-fg)]"
              >
                <QrCode size={15} />
              </Link>
              {canDelete && b.status === "accepted" && (
                <button
                  type="button"
                  disabled={busy === b.batch_code}
                  onClick={() => remove(b.batch_code)}
                  title="Delete this lot"
                  aria-label="Delete this lot"
                  className="btn rounded-md px-1.5 py-0.5 text-[var(--text-muted)] hover:bg-[var(--danger-soft-bg)] hover:text-[var(--danger)]"
                >
                  {busy === b.batch_code ? "…" : <X size={13} />}
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
