import { optionalEnv } from "./env";
import type { POCard } from "./poCardMatch";

export type { POCard, POCardOption } from "./poCardMatch";
export { poCardOptions } from "./poCardMatch";

// Saved purchase orders read live from the PO Card Generator app's read-only
// endpoint, so Inward can link an arrival to the PO that ordered it instead of
// the operator typing the PO number from memory (PLAN.md section 1: "Inward can
// optionally link to a PO ... admin can compare ordered vs received"). Never
// copied into our DB. Cached in memory for 5 minutes, same pattern as Ratecard.
//
// Set POCARD_BASE_URL to the PO Card Generator deployment (or http://localhost:3002
// in dev). When unset, isPOCardConfigured is false and the PO field falls back to
// free text, same as before. Server-only (fetch + env) — the Inward form imports
// the pure matching bits from ./poCardMatch instead, so this never reaches the
// client bundle.

const BASE = optionalEnv("POCARD_BASE_URL")?.replace(/\/+$/, "");
const TTL_MS = 5 * 60 * 1000;

export const isPOCardConfigured = Boolean(BASE);

let cache: { data: POCard[]; at: number } | null = null;

export async function getPOCards(force = false): Promise<POCard[]> {
  if (!isPOCardConfigured) return [];
  if (!force && cache && Date.now() - cache.at < TTL_MS) return cache.data;
  const res = await fetch(`${BASE}/api/pos/for-inward`, {
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`PO Card Generator /api/pos/for-inward failed (${res.status})`);
  const data = (await res.json()) as POCard[];
  cache = { data, at: Date.now() };
  return data;
}
