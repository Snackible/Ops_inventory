import { verifyLogin } from "@/lib/auth";
import { createSession, isAuthConfigured, type Role } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";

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
      return ok({ user, dev: true });
    }

    if (typeof b.password !== "string") return fail("Password is required");
    try {
      const user = await verifyLogin(b.username, b.password);
      await createSession(user);
      return ok({ user });
    } catch (e) {
      return fail(e instanceof Error ? e.message : "Sign-in failed", 401);
    }
  });
}
