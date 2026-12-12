"use client";

import { useEffect, useState } from "react";
import { useSyncState, refreshPending } from "@/pwa/offline/status";
import { startQueueAutoFlush, discardQueued, retryQueued } from "@/pwa/offline/queue";

// Starts the offline queue and shows what is waiting. "Waiting" changes sync on
// their own; "couldn't sync" ones were rejected by the server and need a look.
export default function PendingSyncBadge() {
  const { pending, failed } = useSyncState();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    void refreshPending();
    startQueueAutoFlush();
  }, []);

  if (!pending && failed.length === 0) return null;
  return (
    <>
      {pending > 0 && (
        <div
          role="status"
          className="rounded-full bg-[var(--accent-soft-bg)] px-3 py-1 text-center text-xs font-medium text-[var(--accent-soft-fg)] shadow-[var(--shadow-md)]"
        >
          {pending} change{pending > 1 ? "s" : ""} waiting to sync…
        </div>
      )}
      {failed.length > 0 && (
        <div className="pointer-events-auto w-full max-w-[420px]">
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="mx-auto block rounded-full bg-[var(--danger-soft-bg)] px-3 py-1 text-xs font-medium text-[var(--danger)] shadow-[var(--shadow-md)]"
          >
            {failed.length} change{failed.length > 1 ? "s" : ""} couldn&apos;t sync — {open ? "hide" : "review"}
          </button>
          {open && (
            <ul className="mt-1.5 divide-y divide-[var(--panel-border)] rounded-xl border border-[var(--panel-border-strong)] bg-[var(--panel-bg)] text-xs shadow-[var(--shadow-md)]">
              {failed.map((f) => (
                <li key={f.id} className="p-2.5">
                  <div className="font-medium text-[var(--text-primary)]">{f.label}</div>
                  <div className="mt-0.5 text-[var(--danger)]">{f.error}</div>
                  <div className="mt-2 flex gap-2">
                    <button className="btn btn-ghost px-2.5 py-1 text-xs" onClick={() => void retryQueued(f.id)}>
                      Retry
                    </button>
                    <button className="btn btn-ghost px-2.5 py-1 text-xs" onClick={() => void discardQueued(f.id)}>
                      Discard
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
}
