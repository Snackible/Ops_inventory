import { resetPassword } from "@/lib/auth";
import { isAuthConfigured } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";

// POST /api/auth/reset  { username, newPassword, resetAdminPassword }
// Gated by a reset-admin's own password (an admin with a mark in the Reset cell).
export async function POST(req: Request) {
  return route(async () => {
    if (!isAuthConfigured) return fail("Reset needs the shared logins sheet configured", 400);
    const b = await req.json().catch(() => null);
    if (!b || typeof b.username !== "string" || typeof b.newPassword !== "string") {
      return fail("Username and new password are required");
    }
    if (typeof b.resetAdminPassword !== "string") return fail("Reset admin password is required");
    try {
      const result = await resetPassword({
        username: b.username,
        newPassword: b.newPassword,
        resetAdminPassword: b.resetAdminPassword,
      });
      return ok({ user: result });
    } catch (e) {
      return fail(e instanceof Error ? e.message : "Reset failed");
    }
  });
}
