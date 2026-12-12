import { confirmSuggestion, retireCode } from "@/lib/flavourCodes";
import { getSessionUser, can } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";
import { withIdempotency } from "@/lib/idempotency";

// PATCH /api/master/flavour-codes/:code  { action: "confirm" | "retire", overrideCode? }
// Admin only — confirming or retiring a code is an admin decision.
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  return route(() => withIdempotency(req, async () => {
    const user = await getSessionUser();
    if (!user) return fail("Sign in required", 401);
    if (!can(user, "admin")) return fail("Admin only", 403);
    const { code } = await params;
    const body = await req.json().catch(() => null);
    if (!body || typeof body.action !== "string") return fail("action is required");

    if (body.action === "confirm") {
      const row = await confirmSuggestion({
        code,
        by: user.username,
        overrideCode: typeof body.overrideCode === "string" ? body.overrideCode : undefined,
      });
      return ok({ code: row });
    }
    if (body.action === "retire") {
      await retireCode(code, user.username);
      return ok({ retired: code });
    }
    return fail(`Unknown action: ${body.action}`);
  }));
}
