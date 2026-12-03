import { clearSession, getSessionUser } from "@/lib/session";
import { ok, route } from "@/lib/api";
import { logEventSafe, EVENT_TYPES } from "@/lib/events";

// POST /api/auth/logout — clear the session cookie.
export async function POST() {
  return route(async () => {
    const user = await getSessionUser();
    await clearSession();
    if (user) {
      await logEventSafe({
        type: EVENT_TYPES.AUTH_LOGOUT,
        module: "m1",
        actor: user.username,
        entityType: "user",
        entityId: user.username,
      });
    }
    return ok({ ok: true });
  });
}
