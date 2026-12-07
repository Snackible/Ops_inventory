import { syncVendors, getVendorSyncState, isVendorsConfigured } from "@/lib/vendors";
import { getSessionUser, can } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";

export const dynamic = "force-dynamic";

// GET  /api/vendors/sync — when the mirror was last refreshed (for the admin UI).
// POST /api/vendors/sync — pull the vendor sheet into the local mirror now. Admin
// only; this is what an admin hits after editing the sheet so the app reflects it
// without waiting for the stale-refresh window.
export async function GET() {
  return route(async () => {
    const state = await getVendorSyncState("vendors");
    return ok({ configured: isVendorsConfigured, state });
  });
}

export async function POST() {
  return route(async () => {
    const user = await getSessionUser();
    if (!user) return fail("Sign in required", 401);
    if (!can(user, "admin")) return fail("Admin only", 403);
    if (!isVendorsConfigured) return fail("Vendor sheet is not configured", 400);
    const vendors = await syncVendors("manual");
    const state = await getVendorSyncState("vendors");
    return ok({ count: vendors.length, state });
  });
}
