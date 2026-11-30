import { getBatch, decideBatch } from "@/lib/batches";
import { getSessionUser, can } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";

// GET   /api/inward/batches/:code
// PATCH /api/inward/batches/:code  { decision: "accept"|"hold"|"reject", note? }
// Deciding is the admin arrival check (PLAN.md section 2).
export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  return route(async () => {
    const { code } = await params;
    const batch = await getBatch(code);
    if (!batch) return fail("Batch not found", 404);
    return ok({ batch });
  });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ code: string }> }) {
  return route(async () => {
    const user = await getSessionUser();
    if (!user) return fail("Sign in required", 401);
    if (!can(user, "admin")) return fail("Admin only", 403);
    const { code } = await params;
    const body = await req.json().catch(() => null);
    const decision = body?.decision;
    if (decision !== "accept" && decision !== "hold" && decision !== "reject") {
      return fail("decision must be accept, hold or reject");
    }
    const batch = await decideBatch({
      batchCode: code,
      decision,
      by: user.username,
      note: typeof body.note === "string" ? body.note : null,
    });
    return ok({ batch });
  });
}
