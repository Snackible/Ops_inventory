import { listDispatches, createDispatch, DISPATCH_CHANNELS, type DispatchChannel } from "@/lib/dispatch";
import { getSessionUser, can } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";
import { withIdempotency } from "@/lib/idempotency";

const CHANNELS = new Set(DISPATCH_CHANNELS.map((c) => c.value));

// GET  /api/dispatch — recent dispatches.
// POST /api/dispatch — { channel?: "b2b"|"ecom"|"gtmt"|"other", customerRef?, orderRef?,
//   courier?, trackingNo?, invoiceNo?, note?, hamperCodes?:[], cartons?:[{sku,qty}] }
//   — operator or admin. orderRef (the Delivery Tracker's order sheet) only applies
//   to the "b2b" channel; other channels aren't on that sheet.
export async function GET() {
  return route(async () => {
    const dispatches = await listDispatches();
    return ok({ dispatches });
  });
}

export async function POST(req: Request) {
  return route(() => withIdempotency(req, async () => {
    const user = await getSessionUser();
    if (!user) return fail("Sign in required", 401);
    if (!can(user, "operator", "admin")) return fail("Operator or admin only", 403);
    const b = await req.json().catch(() => null);
    if (!b) return fail("Invalid body");
    const channel: DispatchChannel = CHANNELS.has(b.channel) ? b.channel : "b2b";
    const hamperCodes = Array.isArray(b.hamperCodes) ? b.hamperCodes.map(String) : [];
    const cartons = Array.isArray(b.cartons)
      ? b.cartons.map((c: Record<string, unknown>) => ({ sku: String(c.sku ?? ""), qty: Number(c.qty) }))
      : [];
    try {
      const dispatch = await createDispatch({
        channel,
        customerRef: b.customerRef ?? null,
        orderRef: channel === "b2b" ? (b.orderRef ?? null) : null,
        courier: b.courier ?? null,
        trackingNo: b.trackingNo ?? null,
        invoiceNo: b.invoiceNo ?? null,
        note: b.note ?? null,
        hamperCodes,
        cartons,
        dispatchedBy: user.username,
      });
      return ok({ dispatch }, 201);
    } catch (e) {
      return fail(e instanceof Error ? e.message : "Dispatch failed");
    }
  }));
}
