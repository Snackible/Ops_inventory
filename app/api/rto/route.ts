import { listCases, listActiveCases, createCase, addBatchLine, type RtoStatus } from "@/lib/rto";
import { getSessionUser, can } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";

const STATUSES = new Set<RtoStatus>(["open", "in_progress", "closed"]);

// GET  /api/rto?status=open — recent RTO cases. ?active=1 — registered cases
//   still awaiting delivery (the Active RTOs tab), instead of the status filter.
// POST /api/rto — { vendor?, invoiceNo?, dispatchDate?, cancelDate?, expectedDelivery,
//   reason?, forwardFreight?, returnFreight?, vendorRecovery?, owner?, sku?,
//   batchNo?, qtyReturned? } — operator or admin registers the case; when sku and
//   batchNo are both given, its first batch line is created in the same step.
export async function GET(req: Request) {
  return route(async () => {
    const params = new URL(req.url).searchParams;
    if (params.get("active")) {
      const cases = await listActiveCases();
      return ok({ cases });
    }
    const status = params.get("status");
    const cases = await listCases(status && STATUSES.has(status as RtoStatus) ? (status as RtoStatus) : undefined);
    return ok({ cases });
  });
}

export async function POST(req: Request) {
  return route(async () => {
    const user = await getSessionUser();
    if (!user) return fail("Sign in required", 401);
    if (!can(user, "operator", "admin")) return fail("Operator or admin only", 403);
    const b = await req.json().catch(() => null);
    if (!b) return fail("Invalid body");
    if (!b.expectedDelivery) return fail("Expected delivery date is required");
    try {
      const rtoCase = await createCase({
        invoiceNo: b.invoiceNo ?? null,
        vendor: b.vendor ?? null,
        dispatchDate: b.dispatchDate ?? null,
        cancelDate: b.cancelDate ?? null,
        expectedDelivery: b.expectedDelivery,
        reason: b.reason ?? null,
        forwardFreight: Number(b.forwardFreight) || 0,
        returnFreight: Number(b.returnFreight) || 0,
        vendorRecovery: Number(b.vendorRecovery) || 0,
        owner: b.owner ?? null,
        acceptedBy: user.username,
      });

      let batchLineWarning: string | null = null;
      if (b.sku && b.batchNo) {
        try {
          await addBatchLine(rtoCase.case_code, {
            sku: String(b.sku),
            batchNo: String(b.batchNo),
            qtyReturned: Number(b.qtyReturned) || 0,
          });
        } catch (e) {
          batchLineWarning = e instanceof Error ? e.message : "Could not add the batch line";
        }
      }

      return ok({ case: rtoCase, batchLineWarning }, 201);
    } catch (e) {
      return fail(e instanceof Error ? e.message : "Could not accept RTO case");
    }
  });
}
