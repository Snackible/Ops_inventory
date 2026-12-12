"use client";

import { useSyncExternalStore } from "react";
import { qAll, type QueuedRequest } from "./idb";

// Tiny store the UI subscribes to: how many saved changes are waiting to sync,
// and which ones the server rejected (those need a person to look at them).
export interface SyncState {
  pending: number;
  failed: QueuedRequest[];
}

const EMPTY: SyncState = { pending: 0, failed: [] };
let state: SyncState = EMPTY;
const listeners = new Set<() => void>();

export async function refreshPending() {
  try {
    const all = await qAll();
    const failed = all.filter((r) => r.error).sort((a, b) => a.createdAt - b.createdAt);
    const pending = all.length - failed.length;
    if (pending === state.pending && failed.length === state.failed.length && failed.every((f, i) => f.id === state.failed[i].id)) {
      return;
    }
    state = pending === 0 && failed.length === 0 ? EMPTY : { pending, failed };
    listeners.forEach((l) => l());
  } catch {
    // IndexedDB unavailable (private mode, etc.) — behave as an empty queue.
  }
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function useSyncState(): SyncState {
  return useSyncExternalStore(subscribe, () => state, () => EMPTY);
}
