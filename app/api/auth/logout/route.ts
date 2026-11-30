import { clearSession } from "@/lib/session";
import { ok, route } from "@/lib/api";

// POST /api/auth/logout — clear the session cookie.
export async function POST() {
  return route(async () => {
    await clearSession();
    return ok({ ok: true });
  });
}
