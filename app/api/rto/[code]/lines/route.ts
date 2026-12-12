import { addBatchLine, type RtoCondition } from "@/lib/rto";
import { getSessionUser, can } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";
import { withIdempotency } from "@/lib/idempotency";

const CONDITIONS = new Set<RtoCondition>(["intact", "outer_damaged", "primary_damaged"]);

// POST /api/rto/:code/lines — { sku, batchNo, mfgDate?, expiryDate?, qtyShipped?,
//   qtyReturned, qtyDamaged?, unitCost?, condition?, qcDecision?, qcApprover? }
//   mfgDate/expiryDate/condition aren't required here — only once the product line
//   is decided Reuse or Trash (POST /api/rto/:code/decide).
export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  return route(() => withIdempotency(req, async () => {
    const user = await getSessionUser();
    if (!user) return fail("Sign in required", 401);
    if (!can(user, "operator", "qc", "admin")) return fail("Operator, QC or admin only", 403);
    const { code } = await params;
    const b = await req.json().catch(() => null);
    if (!b) return fail("Invalid body");
    if (b.condition != null && !CONDITIONS.has(b.condition)) return fail("Invalid condition");
    try {
      const line = await addBatchLine(code, {
        sku: String(b.sku ?? ""),
        batchNo: String(b.batchNo ?? ""),
        mfgDate: b.mfgDate ?? null,
        expiryDate: b.expiryDate ?? null,
        qtyShipped: b.qtyShipped != null ? Number(b.qtyShipped) : null,
        qtyReturned: Number(b.qtyReturned),
        qtyDamaged: Number(b.qtyDamaged) || 0,
        unitCost: Number(b.unitCost) || 0,
        condition: b.condition ?? null,
        qcDecision: b.qcDecision ?? null,
        qcApprover: b.qcApprover ?? null,
      });
      return ok({ line }, 201);
    } catch (e) {
      return fail(e instanceof Error ? e.message : "Could not add product line");
    }
  }));
}
