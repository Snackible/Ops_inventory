import { addDispositionEntry, type RtoAction } from "@/lib/rto";
import { getSessionUser, can } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";
import { withIdempotency } from "@/lib/idempotency";

const ACTIONS = new Set<RtoAction>([
  "resold",
  "repacked_sold",
  "clearance",
  "staff_sale",
  "donated",
  "sampled",
  "disposed",
]);

// POST /api/rto/:code/log — { batchNo, logDate?, action, channel?, qty, cashReceived?,
//   repackingLabour?, newMaterial?, otherCost?, disposalCost?, addToStock? } — only
//   after the movement has actually happened. addToStock puts qty back into
//   packed_stock and is rejected unless the batch line's condition is "intact".
export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  return route(() => withIdempotency(req, async () => {
    const user = await getSessionUser();
    if (!user) return fail("Sign in required", 401);
    if (!can(user, "operator", "qc", "admin")) return fail("Operator, QC or admin only", 403);
    const { code } = await params;
    const b = await req.json().catch(() => null);
    if (!b) return fail("Invalid body");
    if (!ACTIONS.has(b.action)) return fail("Invalid action");
    try {
      const entry = await addDispositionEntry(code, {
        batchNo: String(b.batchNo ?? ""),
        logDate: b.logDate ?? null,
        action: b.action,
        channel: b.channel ?? null,
        qty: Number(b.qty),
        cashReceived: Number(b.cashReceived) || 0,
        repackingLabour: Number(b.repackingLabour) || 0,
        newMaterial: Number(b.newMaterial) || 0,
        otherCost: Number(b.otherCost) || 0,
        disposalCost: Number(b.disposalCost) || 0,
        loggedBy: user.username,
        addToStock: b.addToStock === true,
      });
      return ok({ entry }, 201);
    } catch (e) {
      return fail(e instanceof Error ? e.message : "Could not log disposition");
    }
  }));
}
