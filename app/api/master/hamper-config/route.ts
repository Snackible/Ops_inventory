import { getHamperConfig, isRatecardConfigured } from "@/lib/ratecard";
import { ok, route } from "@/lib/api";

// GET /api/master/hamper-config — box presets + add-ons (live from Ratecard).
export async function GET() {
  return route(async () => {
    const config = await getHamperConfig();
    return ok({ configured: isRatecardConfigured, ...config });
  });
}
