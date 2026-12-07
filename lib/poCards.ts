import { unstable_cache } from "next/cache";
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

export const isPOCardConfigured = Boolean(BASE);

async function fetchPOCards(): Promise<POCard[]> {
  const res = await fetch(`${BASE}/api/pos/for-inward`, {
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`PO Card Generator /api/pos/for-inward failed (${res.status})`);
  return (await res.json()) as POCard[];
}

// Next Data Cache: shared across invocations, so the PO Card Generator is hit at
// most once every few minutes rather than on every Inward page load, and a slow
// upstream only delays a background refresh.
const cachedPOCards = unstable_cache(fetchPOCards, ["pocards-for-inward"], {
  revalidate: 300,
  tags: ["pocards"],
});

export async function getPOCards(force = false): Promise<POCard[]> {
  if (!isPOCardConfigured) return [];
  return force ? fetchPOCards() : cachedPOCards();
}
