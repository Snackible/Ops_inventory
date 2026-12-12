"use client";

import { qAdd, qAll, qDel, qGet } from "./idb";
import { refreshPending } from "./status";

let flushing = false;
let started = false;

// Send saved requests oldest-first. Stops (and keeps the item) on anything that
// might succeed later. A permanent rejection (bad input) is parked as "failed"
// with the server's message, so the user can see it and discard it — never
// silently lost.
export async function flushQueue(): Promise<void> {
  if (flushing || typeof navigator === "undefined" || !navigator.onLine) return;
  flushing = true;
  try {
    const items = (await qAll()).filter((r) => !r.error).sort((a, b) => a.createdAt - b.createdAt);
    for (const item of items) {
      try {
        const res = await fetch(item.url, {
          method: item.method,
          headers: item.headers,
          body: item.body ?? undefined,
        });
        if (res.status === 401) break; // session expired — sign in again, then it re-flushes
        const json = await res.json().catch(() => ({}) as { ok?: boolean; error?: string });
        const succeeded = res.ok && json.ok !== false;
        if (succeeded) {
          // Includes an idempotent replay, which returns the stored first result.
          await qDel(item.id);
        } else if (res.status >= 400 && res.status < 500) {
          // Won't improve on retry. Keep it, flagged, so someone can review it.
          await qAdd({ ...item, error: typeof json.error === "string" ? json.error : `Rejected (${res.status})` });
        } else {
          break; // 5xx / still processing — try again on the next flush
        }
      } catch {
        break; // network died mid-flush — the 'online' event will retry
      }
    }
  } finally {
    flushing = false;
    await refreshPending();
  }
}

export async function discardQueued(id: string) {
  await qDel(id);
  await refreshPending();
}

// Give a rejected item another go (e.g. after fixing the cause server-side).
export async function retryQueued(id: string) {
  const item = await qGet(id);
  if (item) {
    const { error: _error, ...rest } = item;
    void _error;
    await qAdd(rest);
  }
  await refreshPending();
  void flushQueue();
}

export function startQueueAutoFlush() {
  if (started) return;
  started = true;
  window.addEventListener("online", () => void flushQueue());
  setInterval(() => {
    if (navigator.onLine) void flushQueue();
  }, 30_000);
  void flushQueue();
}
