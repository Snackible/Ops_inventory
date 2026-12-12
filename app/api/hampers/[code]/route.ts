import { getHamper, updateHamper, type HamperEditInput } from "@/lib/hampers";
import { getSessionUser, can } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";
import { withIdempotency } from "@/lib/idempotency";

// GET   /api/hampers/:code — the batch and its contents.
// PATCH /api/hampers/:code  { edit: {boxName?, clientRef?, itemsPerHamper?, quantity?} } - admin only
export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  return route(async () => {
    const { code } = await params;
    const data = await getHamper(code);
    if (!data) return fail("Hamper not found", 404);
    return ok(data);
  });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ code: string }> }) {
  return route(() => withIdempotency(req, async () => {
    const user = await getSessionUser();
    if (!user) return fail("Sign in required", 401);
    if (!can(user, "admin")) return fail("Admin only", 403);
    const { code } = await params;
    const body = await req.json().catch(() => null);
    if (!body?.edit || typeof body.edit !== "object") return fail("edit is required");
    const b = body.edit as Record<string, unknown>;
    const edit: HamperEditInput = {};
    if (typeof b.boxName === "string") edit.boxName = b.boxName;
    if (b.clientRef !== undefined) edit.clientRef = b.clientRef === null ? null : String(b.clientRef);
    if (b.itemsPerHamper !== undefined) edit.itemsPerHamper = Number(b.itemsPerHamper);
    if (b.quantity !== undefined) edit.quantity = Number(b.quantity);
    const hamper = await updateHamper({ hamperCode: code, edit, by: user.username });
    return ok({ hamper });
  }));
}
