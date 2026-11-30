import { getCatalog, isRatecardConfigured } from "@/lib/ratecard";
import { ok, route } from "@/lib/api";

// GET /api/master/catalog — the Ratecard catalog (live, cached).
export async function GET() {
  return route(async () => {
    const items = await getCatalog();
    return ok({ configured: isRatecardConfigured, items });
  });
}
