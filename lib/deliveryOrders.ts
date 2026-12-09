import { after } from "next/server";
import { cache } from "react";
import { optionalEnv } from "./env";
import { readSourceCache, writeSourceCache } from "./sourceCache";
import { getSyncState, isStale, recordSyncOk, recordSyncError } from "./syncState";
import { logEvent } from "./events";

// B2B client orders originate in the Delivery Tracker's own Google Sheet. That app keeps
// every read behind a user login, so it exposes one read-only service endpoint just for
// this — Authorization: Bearer <DELIVERY_TRACKER_SERVICE_KEY>, not a session — and we
// mirror the result the same way vendors/Ratecard/PO cards already are: one fast local
// query, refreshed in the background when stale. This is pull-only: logging a dispatch
// here never writes anything back to the tracker's sheet.
//
// Set DELIVERY_TRACKER_BASE_URL to the deployment and DELIVERY_TRACKER_SERVICE_KEY to the
// same value as that app's SERVICE_API_KEY. When either is unset, isDeliveryOrdersConfigured
// is false and the dispatch form's B2B-order picker is hidden.

const BASE = optionalEnv("DELIVERY_TRACKER_BASE_URL")?.replace(/\/+$/, "");
const KEY = optionalEnv("DELIVERY_TRACKER_SERVICE_KEY");
const SYNC_SOURCE = "deliveryOrders";
const TTL_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;

export const isDeliveryOrdersConfigured = Boolean(BASE && KEY);

export interface DeliveryOrder {
  ref: string;
  client: string;
  kind: string;
  products: string;
  status: string;
}

/** Pull the order list straight from the Delivery Tracker. The only place that touches it. */
async function fetchOrders(): Promise<DeliveryOrder[]> {
  const res = await fetch(`${BASE}/api/service-orders`, {
    headers: { Authorization: `Bearer ${KEY}` },
    cache: "no-store",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Delivery Tracker /api/service-orders failed (${res.status})`);
  const data = (await res.json()) as { orders: DeliveryOrder[] };
  return data.orders;
}

// Fallback for before migration 0009's source_cache is reachable — keeps the picker
// working (just not fast) instead of hiding it outright.
let memFallback: { data: DeliveryOrder[]; at: number } | null = null;
async function liveOrders(): Promise<DeliveryOrder[]> {
  if (memFallback && Date.now() - memFallback.at < TTL_MS) return memFallback.data;
  const data = await fetchOrders();
  memFallback = { data, at: Date.now() };
  return data;
}

let inFlight: Promise<DeliveryOrder[]> | null = null;

/**
 * Pull the order list and overwrite the mirror. Runs in the background (stale read) or
 * on demand (admin resync / cold start) — never on the hot path of a normal render.
 */
export async function syncDeliveryOrders(reason = "manual"): Promise<DeliveryOrder[]> {
  if (inFlight) return inFlight;
  inFlight = (async () => {
    try {
      const orders = await fetchOrders();
      await writeSourceCache(SYNC_SOURCE, orders);
      await recordSyncOk(SYNC_SOURCE, orders.length);
      await logEvent({
        type: "deliveryOrders.synced",
        module: "m6",
        actor: null,
        entityType: "deliveryOrders",
        entityId: SYNC_SOURCE,
        payload: { count: orders.length, reason },
      }).catch(() => {});
      return orders;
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

const getCached = cache(async (): Promise<DeliveryOrder[]> => {
  if (!isDeliveryOrdersConfigured) return [];

  let orders: DeliveryOrder[] | null;
  try {
    orders = await readSourceCache<DeliveryOrder[]>(SYNC_SOURCE);
  } catch {
    return liveOrders().catch(() => []);
  }

  if (!orders) {
    try {
      return await syncDeliveryOrders("cold-start");
    } catch {
      return liveOrders().catch(() => []);
    }
  }

  const state = await getSyncState(SYNC_SOURCE).catch(() => null);
  if (isStale(state, TTL_MS)) {
    try {
      after(() => void syncDeliveryOrders("stale").catch(() => {}));
    } catch {
      // Not in a request context (e.g. a script) — skip the background refresh.
    }
  }
  return orders;
});

/** The B2B order list for Dispatch's "which order is this" picker. */
export async function getDeliveryOrders(): Promise<DeliveryOrder[]> {
  return getCached();
}

export { getSyncState as getDeliveryOrdersSyncState } from "./syncState";
