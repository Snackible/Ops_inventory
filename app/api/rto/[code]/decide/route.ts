import { decideBatchLine, type RtoDecision } from "@/lib/rto";
import { getSessionUser, can } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";
import { withIdempotency } from "@/lib/idempotency";

const DECISIONS = new Set<RtoDecision>(["reuse", "trash"]);

// POST /api/rto/:code/decide — { batchNo, decision: "reuse"|"trash", mfgDate?,
//   expiryDate? } — admin only. mfgDate/expiryDate are required for "reuse"
//   (and only then); the case must already be marked delivered.
export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  return route(() => withIdempotency(req, async () => {
    const user = await getSessionUser();
    if (!user) return fail("Sign in required", 401);
    if (!can(user, "admin")) return fail("Admin only", 403);
    const { code } = await params;
    const b = await req.json().catch(() => null);
    if (!b) return fail("Invalid body");
    if (!b.batchNo) return fail("Batch number is required");
    if (!DECISIONS.has(b.decision)) return fail("Invalid decision");
    try {
      const line = await decideBatchLine(code, String(b.batchNo), {
        decision: b.decision,
        mfgDate: b.mfgDate ?? null,
        expiryDate: b.expiryDate ?? null,
        decidedBy: user.username,
      });
      return ok({ line }, 201);
    } catch (e) {
      return fail(e instanceof Error ? e.message : "Could not record the decision");
    }
  }));
}
