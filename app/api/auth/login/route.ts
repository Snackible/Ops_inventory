import { verifyLogin } from "@/lib/auth";
import { createSession, isAuthConfigured, type Role } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";
import { logEventSafe, EVENT_TYPES } from "@/lib/events";

// POST /api/auth/login
//   configured: { username, password }  -> verify against the shared sheet
//   dev only (sheet not set up): { username, role } -> sign in as that role
export async function POST(req: Request) {
  return route(async () => {
    const b = await req.json().catch(() => null);
    if (!b || typeof b.username !== "string") return fail("Username is required");

    if (!isAuthConfigured) {
      const role = b.role as Role;
      if (!["operator", "qc", "admin"].includes(role)) return fail("Pick a role (dev sign-in)");
      const user = { username: b.username.trim() || "dev", displayName: b.username.trim() || "Dev User", role };
      await createSession(user);
      await logEventSafe({
        type: EVENT_TYPES.AUTH_LOGIN,
        module: "m1",
        actor: user.username,
        entityType: "user",
        entityId: user.username,
        payload: { role: user.role, dev: true },
      });
      return ok({ user, dev: true });
    }

    if (typeof b.password !== "string") return fail("Password is required");
    try {
      const user = await verifyLogin(b.username, b.password);
      await createSession(user);
      await logEventSafe({
        type: EVENT_TYPES.AUTH_LOGIN,
        module: "m1",
        actor: user.username,
        entityType: "user",
        entityId: user.username,
        payload: { role: user.role },
      });
      return ok({ user });
    } catch (e) {
      const message = e instanceof Error ? e.message : "Sign-in failed";
      await logEventSafe({
        type: EVENT_TYPES.AUTH_LOGIN_FAILED,
        module: "m1",
        actor: b.username,
        entityType: "user",
        entityId: b.username,
        payload: { reason: message },
      });
      return fail(message, 401);
    }
  });
}
