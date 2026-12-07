import { unstable_cache } from "next/cache";
import { optionalEnv } from "./env";

// Catalog, box presets and add-ons read live from the B2B Ratecard app's read
// endpoints, so the Ratecard stays the single source of truth (PLAN.md section 1).
// We never copy this into our DB. Cached in memory for 5 minutes.
//
// Set RATECARD_BASE_URL to the Ratecard deployment (or http://localhost:3001 in
// dev). When unset, isRatecardConfigured is false and callers show a hint.

const BASE = optionalEnv("RATECARD_BASE_URL")?.replace(/\/+$/, "");
const TTL_MS = 5 * 60 * 1000;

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
  cost?: number;
}

export interface HamperConfig {
  boxes: Box[];
  addOns: AddOn[];
}

const caches: Record<string, { data: unknown; at: number }> = {};

async function fetchCached<T>(path: string): Promise<T> {
  if (!BASE) throw new Error("RATECARD_BASE_URL is not set");
  const hit = caches[path];
  if (hit && Date.now() - hit.at < TTL_MS) return hit.data as T;
  const res = await fetch(`${BASE}${path}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Ratecard ${path} failed (${res.status})`);
  const data = (await res.json()) as T;
  caches[path] = { data, at: Date.now() };
  return data;
}

// Wrapped in Next's Data Cache (shared across all server invocations, unlike the
// per-instance `caches` map above) so the Ratecard app is hit at most once every
// few minutes for everyone — not once per page load per serverless instance. A
// slow Ratecard then only affects the occasional background refresh, and stale
// data keeps serving meanwhile.
const cachedCatalog = unstable_cache(
  async () => fetchCached<CatalogItem[]>("/api/items"),
  ["ratecard-catalog"],
  { revalidate: 300, tags: ["ratecard"] },
);
const cachedHamperConfig = unstable_cache(
  async (): Promise<HamperConfig> => {
    const [boxes, addOns] = await Promise.all([
      fetchCached<Box[]>("/api/hamper/boxes"),
      fetchCached<AddOn[]>("/api/hamper/addons"),
    ]);
    return { boxes, addOns };
  },
  ["ratecard-hamper-config"],
  { revalidate: 300, tags: ["ratecard"] },
);

export async function getCatalog(): Promise<CatalogItem[]> {
  if (!isRatecardConfigured) return [];
  return cachedCatalog();
}

export async function getHamperConfig(): Promise<HamperConfig> {
  if (!isRatecardConfigured) return { boxes: [], addOns: [] };
  return cachedHamperConfig();
}
