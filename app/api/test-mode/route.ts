import { cookies } from "next/headers";
import { getCurrentUser } from "@/lib/session";
import { TEST_MODE_COOKIE } from "@/lib/testMode";
import { ok, route } from "@/lib/api";

// POST /api/test-mode  { on: boolean } — switch Test mode for this browser.
export async function POST(req: Request) {
  return route(async () => {
    await getCurrentUser();
    const b = await req.json().catch(() => ({}));
    const on = b?.on === true;
    const jar = await cookies();
    if (on) {
      jar.set(TEST_MODE_COOKIE, "1", { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 30 });
    } else {
      jar.delete(TEST_MODE_COOKIE);
    }
    return ok({ on });
  });
}
