import { getDispatch, updateDispatch, type DispatchEditInput } from "@/lib/dispatch";
import { getSessionUser, can } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";
import { withIdempotency } from "@/lib/idempotency";

// GET   /api/dispatch/:code — the dispatch and its lines.
// PATCH /api/dispatch/:code  { edit?: {customerRef?, orderRef?, courier?, trackingNo?,
//                               invoiceNo?, note?}, lineEdits?: [{id, qty}] } - admin only
export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  return route(async () => {
    const { code } = await params;
    const data = await getDispatch(code);
    if (!data) return fail("Dispatch not found", 404);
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

    const edit: DispatchEditInput = {};
    if (body?.edit && typeof body.edit === "object") {
      const b = body.edit as Record<string, unknown>;
      if (b.customerRef !== undefined) edit.customerRef = b.customerRef === null ? null : String(b.customerRef);
      if (b.orderRef !== undefined) edit.orderRef = b.orderRef === null ? null : String(b.orderRef);
      if (b.courier !== undefined) edit.courier = b.courier === null ? null : String(b.courier);
      if (b.trackingNo !== undefined) edit.trackingNo = b.trackingNo === null ? null : String(b.trackingNo);
      if (b.invoiceNo !== undefined) edit.invoiceNo = b.invoiceNo === null ? null : String(b.invoiceNo);
      if (b.note !== undefined) edit.note = b.note === null ? null : String(b.note);
    }
    const lineEdits = Array.isArray(body?.lineEdits)
      ? body.lineEdits.map((l: Record<string, unknown>) => ({ id: Number(l.id), qty: Number(l.qty) }))
      : undefined;

    const data = await updateDispatch({ dispatchCode: code, edit, lineEdits, by: user.username });
    return ok(data);
  }));
}
