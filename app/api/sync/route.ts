import { getSessionUser, can } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";
import { getSyncState } from "@/lib/syncState";
import { syncVendors, isVendorsConfigured } from "@/lib/vendors";
import { syncRatecard, isRatecardConfigured } from "@/lib/ratecard";
import { syncPOCards, isPOCardConfigured } from "@/lib/poCards";
import { syncDeliveryOrders, isDeliveryOrdersConfigured } from "@/lib/deliveryOrders";

export const dynamic = "force-dynamic";

// One endpoint for every mirrored source (vendors, ratecard, pocards, deliveryOrders). GET reports
// when each was last refreshed (for the admin UI); POST { source } pulls that source
// into its local mirror now — admin only, what an admin hits after changing an
// upstream so the app reflects it without waiting for the stale-refresh window.
const SOURCES = {
  vendors: { sync: syncVendors, configured: () => isVendorsConfigured },
  ratecard: { sync: syncRatecard, configured: () => isRatecardConfigured },
  pocards: { sync: syncPOCards, configured: () => isPOCardConfigured },
  deliveryOrders: { sync: syncDeliveryOrders, configured: () => isDeliveryOrdersConfigured },
} as const;
type SourceKey = keyof typeof SOURCES;

export async function GET() {
  return route(async () => {
    const keys = Object.keys(SOURCES) as SourceKey[];
    const entries = await Promise.all(
      keys.map(async (k) => [k, await getSyncState(k).catch(() => null)] as const),
    );
    const configured = Object.fromEntries(keys.map((k) => [k, SOURCES[k].configured()]));
    return ok({ states: Object.fromEntries(entries), configured });
  });
}

export async function POST(req: Request) {
  return route(async () => {
    const user = await getSessionUser();
    if (!user) return fail("Sign in required", 401);
    if (!can(user, "admin")) return fail("Admin only", 403);
    const { source } = (await req.json().catch(() => ({}))) as { source?: string };
    const entry = source && (SOURCES as Record<string, (typeof SOURCES)[SourceKey]>)[source];
    if (!entry) return fail("Unknown source", 400);
    if (!entry.configured()) return fail(`${source} is not configured`, 400);
    await entry.sync("manual");
    const state = await getSyncState(source!);
    return ok({ state });
  });
}
