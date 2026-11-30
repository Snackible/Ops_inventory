import { getVendors, isVendorsConfigured } from "@/lib/vendors";
import { ok, route } from "@/lib/api";

// GET /api/master/vendors — distinct vendors (SUP codes) from the shared sheet.
export async function GET() {
  return route(async () => {
    const vendors = await getVendors();
    return ok({ configured: isVendorsConfigured, vendors });
  });
}
