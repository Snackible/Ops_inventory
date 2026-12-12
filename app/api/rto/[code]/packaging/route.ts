import { addPackagingEntry } from "@/lib/rto";
import { getSessionUser, can } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";
import { withIdempotency } from "@/lib/idempotency";

// POST /api/rto/:code/packaging — { item, sku?, batchNo?, qtyReturned?,
//   qtyReused?, qtyScrapped?, unitCost?, partOfResoldGoods? }
export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  return route(() => withIdempotency(req, async () => {
    const user = await getSessionUser();
    if (!user) return fail("Sign in required", 401);
    if (!can(user, "operator", "qc", "admin")) return fail("Operator, QC or admin only", 403);
    const { code } = await params;
    const b = await req.json().catch(() => null);
    if (!b || !b.item) return fail("Item is required");
    try {
      const entry = await addPackagingEntry(code, {
        item: String(b.item),
        sku: b.sku ? String(b.sku) : null,
        batchNo: b.batchNo ? String(b.batchNo) : null,
        qtyReturned: Number(b.qtyReturned) || 0,
        qtyReused: Number(b.qtyReused) || 0,
        qtyScrapped: Number(b.qtyScrapped) || 0,
        unitCost: Number(b.unitCost) || 0,
        partOfResoldGoods: Boolean(b.partOfResoldGoods),
      });
      return ok({ entry }, 201);
    } catch (e) {
      return fail(e instanceof Error ? e.message : "Could not add packaging entry");
    }
  }));
}
