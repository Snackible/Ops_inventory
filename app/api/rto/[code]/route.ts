import { getCaseDetail, setCaseStatus, type RtoStatus } from "@/lib/rto";
import { getSessionUser, can } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";

const STATUSES = new Set<RtoStatus>(["open", "in_progress", "closed"]);

// GET   /api/rto/:code — the case with its batch lines, disposition log,
//   packaging log and computed P&L.
// PATCH /api/rto/:code  { status: "open"|"in_progress"|"closed" } — operator or admin.
export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  return route(async () => {
    const { code } = await params;
    const data = await getCaseDetail(code);
    if (!data) return fail("RTO case not found", 404);
    return ok(data);
  });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ code: string }> }) {
  return route(async () => {
    const user = await getSessionUser();
    if (!user) return fail("Sign in required", 401);
    if (!can(user, "operator", "admin")) return fail("Operator or admin only", 403);
    const { code } = await params;
    const b = await req.json().catch(() => null);
    if (!b || !STATUSES.has(b.status)) return fail("Invalid status");
    try {
      const rtoCase = await setCaseStatus(code, b.status, { actor: user.username });
      return ok({ case: rtoCase });
    } catch (e) {
      return fail(e instanceof Error ? e.message : "Could not update case");
    }
  });
}
