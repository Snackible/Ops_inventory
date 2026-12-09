import { after } from "next/server";
import { cache } from "react";
import { optionalEnv } from "./env";
import { readSourceCache, writeSourceCache } from "./sourceCache";
import { getSyncState, isStale, recordSyncOk, recordSyncError } from "./syncState";
import { logEvent } from "./events";

// Catalog, box presets and add-ons originate in the B2B Ratecard app (the single
// source of truth; PLAN.md section 1). We used to read its HTTP endpoints on every
// Master / Hampers render — even cached, the first load and every cache expiry paid
// a blocking round trip to an app that itself cold-starts. We now mirror a snapshot
// into our own DB (migration 0009) and read that in one fast local query; the mirror
// is refreshed in the background when it goes stale and on an admin's manual resync,
// so a slow or down Ratecard never slows a page. Same shape as lib/vendors.ts.
//
// Set RATECARD_BASE_URL to the Ratecard deployment (or http://localhost:3001 in
// dev). When unset, isRatecardConfigured is false and callers show a hint.

const BASE = optionalEnv("RATECARD_BASE_URL")?.replace(/\/+$/, "");
const SYNC_SOURCE = "ratecard";
// How long a mirror is trusted before a background refresh is kicked off on read.
const TTL_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;

export const isRatecardConfigured = Boolean(BASE);

export interface CatalogItem {
  id: string;
  name: string;
  segment: string;
  category: string;
  section?: string;
  grammage?: number;
  largerPackGrammage?: number;
  shelfLifeDays?: number;
}

export interface Box {
  id: string;
  name: string;
  minItems: number | null;
  maxItems: number | null;
  cost?: number;
  transportCost?: number;
}

export interface AddOn {
  id: string;
  name: string;
  costPerUnit?: number;
}

export interface HamperConfig {
  boxes: Box[];
  addOns: AddOn[];
}

/** Everything we mirror from the Ratecard, stored as one JSON snapshot. */
interface RatecardSnapshot {
  catalog: CatalogItem[];
  hamper: HamperConfig;
}

const EMPTY: RatecardSnapshot = { catalog: [], hamper: { boxes: [], addOns: [] } };

async function fetchUpstream<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Ratecard ${path} failed (${res.status})`);
  return (await res.json()) as T;
}

/** Pull the whole snapshot straight from the Ratecard app. The only place that touches it. */
async function fetchSnapshot(): Promise<RatecardSnapshot> {
  const [catalog, hamperConfig] = await Promise.all([
    fetchUpstream<CatalogItem[]>("/api/items"),
    fetchUpstream<{ boxes: Box[]; addOns: AddOn[] }>("/api/hamper/box-types"),
  ]);
  return { catalog, hamper: { boxes: hamperConfig.boxes, addOns: hamperConfig.addOns } };
}

// Fallback: a direct (in-memory cached) read for when the cache table isn't there
// yet — i.e. before migration 0009 has been applied. Keeps Master/Hampers working
// (just not fast) during that gap instead of showing empty lists.
let memFallback: { data: RatecardSnapshot; at: number } | null = null;
async function liveSnapshot(): Promise<RatecardSnapshot> {
  if (memFallback && Date.now() - memFallback.at < TTL_MS) return memFallback.data;
  const data = await fetchSnapshot();
  memFallback = { data, at: Date.now() };
  return data;
}

// Guards against a dogpile: within one server instance, only one sync runs at a time.
let inFlight: Promise<RatecardSnapshot> | null = null;

/**
 * Pull the Ratecard and overwrite the mirror. Runs in the background (stale read) or
 * on demand (admin resync / cold start) — never on the hot path of a normal render.
 */
export async function syncRatecard(reason = "manual"): Promise<RatecardSnapshot> {
  if (inFlight) return inFlight;
  inFlight = (async () => {
    try {
      const snap = await fetchSnapshot();
      await writeSourceCache(SYNC_SOURCE, snap);
      await recordSyncOk(SYNC_SOURCE, snap.catalog.length);
      await logEvent({
        type: "ratecard.synced",
        module: "m2",
        actor: null,
        entityType: "ratecard",
        entityId: SYNC_SOURCE,
        payload: { catalog: snap.catalog.length, boxes: snap.hamper.boxes.length, reason },
      }).catch(() => {});
      return snap;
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

/**
 * The mirrored snapshot for a render. Reads the local cache (fast, offline-tolerant)
 * and, when it is stale, schedules a background refresh that runs AFTER the response
 * is sent. Memoized per request so getCatalog + getHamperConfig on one page read once.
 */
const getSnapshot = cache(async (): Promise<RatecardSnapshot> => {
  if (!isRatecardConfigured) return EMPTY;

  let snap: RatecardSnapshot | null;
  try {
    snap = await readSourceCache<RatecardSnapshot>(SYNC_SOURCE);
  } catch {
    // Cache table missing (migration 0009 not applied yet) — fall back to a live read.
    return liveSnapshot().catch(() => EMPTY);
  }

  // Cold mirror: nothing stored yet, so this one render waits for the first sync.
  if (!snap) {
    try {
      return await syncRatecard("cold-start");
    } catch {
      return liveSnapshot().catch(() => EMPTY);
    }
  }

  // Warm but stale: serve what we have, refresh out of band.
  const state = await getSyncState(SYNC_SOURCE).catch(() => null);
  if (isStale(state, TTL_MS)) {
    try {
      after(() => void syncRatecard("stale").catch(() => {}));
    } catch {
      // Not in a request context (e.g. a script) — skip the background refresh.
    }
  }
  return snap;
});

export async function getCatalog(): Promise<CatalogItem[]> {
  return (await getSnapshot()).catalog;
}

export async function getHamperConfig(): Promise<HamperConfig> {
  return (await getSnapshot()).hamper;
}

export { getSyncState as getRatecardSyncState } from "./syncState";
