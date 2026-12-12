import { getCaseDetail, setCaseStatus, markDelivered, type RtoStatus } from "@/lib/rto";
import { getSessionUser, can } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";
import { withIdempotency } from "@/lib/idempotency";

const STATUSES = new Set<RtoStatus>(["open", "in_progress", "closed"]);

// GET   /api/rto/:code — the case with its batch lines, disposition log,
//   packaging log and computed P&L.
// PATCH /api/rto/:code  { status: "open"|"in_progress"|"closed" } — operator or admin.
//   or { deliveredDate } — admin only, marks the case delivered.
export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  return route(async () => {
    const { code } = await params;
    const data = await getCaseDetail(code);
    if (!data) return fail("RTO case not found", 404);
    return ok(data);
  });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ code: string }> }) {
  return route(() => withIdempotency(req, async () => {
    const user = await getSessionUser();
    if (!user) return fail("Sign in required", 401);
    const { code } = await params;
    const b = await req.json().catch(() => null);
    if (!b) return fail("Invalid body");

    if (b.deliveredDate !== undefined) {
      if (!can(user, "admin")) return fail("Admin only", 403);
      try {
        const rtoCase = await markDelivered(code, { deliveredDate: b.deliveredDate ?? null, by: user.username });
        return ok({ case: rtoCase });
      } catch (e) {
        return fail(e instanceof Error ? e.message : "Could not mark delivered");
      }
    }

    if (!can(user, "operator", "admin")) return fail("Operator or admin only", 403);
    if (!STATUSES.has(b.status)) return fail("Invalid status");
    try {
      const rtoCase = await setCaseStatus(code, b.status, { actor: user.username });
      return ok({ case: rtoCase });
    } catch (e) {
      return fail(e instanceof Error ? e.message : "Could not update case");
    }
  }));
}
