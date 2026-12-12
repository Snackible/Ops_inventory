import {
  getBatch,
  decideBatch,
  deleteAcceptedBatch,
  updateBatch,
  addBatchDecisionPhoto,
  type BatchEditInput,
} from "@/lib/batches";
import { withIdempotency } from "@/lib/idempotency";
import { getSessionUser, can } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";

// GET    /api/inward/batches/:code
// PATCH  /api/inward/batches/:code  { decision: "accept"|"hold"|"reject", note?, photoUrl? }
//                                or { photoUrl } alone - attach/replace a photo without
//                                     changing status, any time, any role that can decide
//                                or { edit: {productName?, mfgDate?, arrivalDate?,
//                                     bestBefore?, poRef?, quantityKg?} } - admin only
// DELETE /api/inward/batches/:code  - undo a mis-accepted lot, before anything's packed from it
// Deciding is the arrival check, done by admin or QC (PLAN.md section 2).
export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  return route(async () => {
    const { code } = await params;
    const batch = await getBatch(code);
    if (!batch) return fail("Batch not found", 404);
    return ok({ batch });
  });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ code: string }> }) {
  return route(() => withIdempotency(req, async () => {
    const user = await getSessionUser();
    if (!user) return fail("Sign in required", 401);
    if (!can(user, "admin", "qc")) return fail("Admin or QC only", 403);
    const { code } = await params;
    const body = await req.json().catch(() => null);

    if (body?.edit && typeof body.edit === "object") {
      if (!can(user, "admin")) return fail("Admin only", 403);
      const b = body.edit as Record<string, unknown>;
      const edit: BatchEditInput = {};
      if (typeof b.productName === "string") edit.productName = b.productName;
      if (b.mfgDate !== undefined) edit.mfgDate = b.mfgDate === null ? null : String(b.mfgDate);
      if (typeof b.arrivalDate === "string") edit.arrivalDate = b.arrivalDate;
      if (b.bestBefore !== undefined) edit.bestBefore = b.bestBefore === null ? null : String(b.bestBefore);
      if (b.poRef !== undefined) edit.poRef = b.poRef === null ? null : String(b.poRef);
      if (b.quantityKg !== undefined) edit.quantityKg = Number(b.quantityKg);
      const batch = await updateBatch({ batchCode: code, edit, by: user.username });
      return ok({ batch });
    }

    if (!body?.decision && typeof body?.photoUrl === "string") {
      const batch = await addBatchDecisionPhoto({ batchCode: code, photoUrl: body.photoUrl, by: user.username });
      return ok({ batch });
    }

    const decision = body?.decision;
    if (decision !== "accept" && decision !== "hold" && decision !== "reject") {
      return fail("decision must be accept, hold or reject");
    }
    const batch = await decideBatch({
      batchCode: code,
      decision,
      by: user.username,
      note: typeof body.note === "string" ? body.note : null,
      photoUrl: typeof body.photoUrl === "string" ? body.photoUrl : null,
    });
    return ok({ batch });
  }));
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  return route(() => withIdempotency(_req, async () => {
    const user = await getSessionUser();
    if (!user) return fail("Sign in required", 401);
    if (!can(user, "admin")) return fail("Admin only", 403);
    const { code } = await params;
    await deleteAcceptedBatch({ batchCode: code, by: user.username });
    return ok({ deleted: code });
  }));
}
