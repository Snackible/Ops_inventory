import { after } from "next/server";
import { cache } from "react";
import { optionalEnv } from "./env";
import { readSourceCache, writeSourceCache } from "./sourceCache";
import { getSyncState, isStale, recordSyncOk, recordSyncError } from "./syncState";
import { logEvent } from "./events";
import type { POCard } from "./poCardMatch";

export type { POCard, POCardOption } from "./poCardMatch";
export { poCardOptions } from "./poCardMatch";

// Saved purchase orders originate in the PO Card Generator app (read-only), so Inward
// can link an arrival to the PO that ordered it (PLAN.md section 1). We used to read
// its endpoint live on every Inward render; now we mirror a snapshot into our own DB
// (migration 0009) and read that in one fast local query, refreshed in the background
// when stale and on an admin's manual resync — so Inward never blocks on that app.
// The PO Generator stays the source of truth; this is only a cache. Same shape as
// lib/vendors.ts and lib/ratecard.ts.
//
// Set POCARD_BASE_URL to the PO Card Generator deployment (or http://localhost:3002
// in dev). When unset, isPOCardConfigured is false and the PO field falls back to
// free text. Server-only — the Inward form imports the pure matching bits from
// ./poCardMatch instead, so this never reaches the client bundle.

const BASE = optionalEnv("POCARD_BASE_URL")?.replace(/\/+$/, "");
const SYNC_SOURCE = "pocards";
const TTL_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;

export const isPOCardConfigured = Boolean(BASE);

/** Pull the PO cards straight from the generator. The only place that touches it. */
async function fetchPOCards(): Promise<POCard[]> {
  const res = await fetch(`${BASE}/api/pos/for-inward`, {
    cache: "no-store",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`PO Card Generator /api/pos/for-inward failed (${res.status})`);
  return (await res.json()) as POCard[];
}

// Fallback for before migration 0009 is applied — keeps Inward working (just not fast).
let memFallback: { data: POCard[]; at: number } | null = null;
async function livePOCards(): Promise<POCard[]> {
  if (memFallback && Date.now() - memFallback.at < TTL_MS) return memFallback.data;
  const data = await fetchPOCards();
  memFallback = { data, at: Date.now() };
  return data;
}

let inFlight: Promise<POCard[]> | null = null;

/**
 * Pull the PO cards and overwrite the mirror. Runs in the background (stale read) or
 * on demand (admin resync / cold start) — never on the hot path of a normal render.
 */
export async function syncPOCards(reason = "manual"): Promise<POCard[]> {
  if (inFlight) return inFlight;
  inFlight = (async () => {
    try {
      const cards = await fetchPOCards();
      await writeSourceCache(SYNC_SOURCE, cards);
      await recordSyncOk(SYNC_SOURCE, cards.length);
      await logEvent({
        type: "pocards.synced",
        module: "m3",
        actor: null,
        entityType: "pocards",
        entityId: SYNC_SOURCE,
        payload: { count: cards.length, reason },
      }).catch(() => {});
      return cards;
    } catch (err) {
      await recordSyncError(SYNC_SOURCE, String(err instanceof Error ? err.message : err)).catch(
        () => {},
      );
      throw err;
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

const getCached = cache(async (): Promise<POCard[]> => {
  let cards: POCard[] | null;
  try {
    cards = await readSourceCache<POCard[]>(SYNC_SOURCE);
  } catch {
    return livePOCards().catch(() => []);
  }
  if (!cards) {
    try {
      return await syncPOCards("cold-start");
    } catch {
      return livePOCards().catch(() => []);
    }
  }
  const state = await getSyncState(SYNC_SOURCE).catch(() => null);
  if (isStale(state, TTL_MS)) {
    try {
      after(() => void syncPOCards("stale").catch(() => {}));
    } catch {
      // Not in a request context (e.g. a script) — skip the background refresh.
    }
  }
  return cards;
});

/** The PO cards for Inward. `force` bypasses the mirror for a live read (rarely needed). */
export async function getPOCards(force = false): Promise<POCard[]> {
  if (!isPOCardConfigured) return [];
  return force ? fetchPOCards() : getCached();
}

export { getSyncState as getPOCardSyncState } from "./syncState";
