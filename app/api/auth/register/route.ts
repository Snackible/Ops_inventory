import { registerUser } from "@/lib/auth";
import { isAuthConfigured, type Role } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";
import { logEventSafe, EVENT_TYPES } from "@/lib/events";

// POST /api/auth/register  { username, password, role, masterPassword }
// Gated by the master password (an admin/master-admin row's code).
export async function POST(req: Request) {
  return route(async () => {
    if (!isAuthConfigured) return fail("Registration needs the shared logins sheet configured", 400);
    const b = await req.json().catch(() => null);
    if (!b || typeof b.username !== "string" || typeof b.password !== "string") {
      return fail("Username and password are required");
    }
    if (typeof b.masterPassword !== "string") return fail("Master password is required");
    try {
      const result = await registerUser({
        username: b.username,
        password: b.password,
        role: b.role as Role,
        masterPassword: b.masterPassword,
      });
      await logEventSafe({
        type: EVENT_TYPES.AUTH_REGISTERED,
        module: "m1",
        actor: result.username,
        entityType: "user",
        entityId: result.username,
        payload: { role: result.role },
      });
      return ok({ user: result }, 201);
    } catch (e) {
      return fail(e instanceof Error ? e.message : "Registration failed");
    }
  });
}
