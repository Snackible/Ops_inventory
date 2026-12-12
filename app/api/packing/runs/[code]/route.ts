import { getPackingRun, returnPacking, updatePackingRun, type PackingRunEditInput } from "@/lib/packing";
import { getSessionUser, can } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";
import { withIdempotency } from "@/lib/idempotency";

// GET   /api/packing/runs/:code — one run with its sources.
// PATCH /api/packing/runs/:code  { packSizeG, bagsFilled, leftovers: {batchCode: kg} }
//   On a checked_out run: step 2, weighs the leftover back in and completes it.
//   On a completed run: an admin correction to the same fields (updatePackingRun).
export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  return route(async () => {
    const { code } = await params;
    const run = await getPackingRun(code);
    if (!run) return fail("Packing run not found", 404);
    return ok({ run });
  });
}

function parseLeftovers(b: Record<string, unknown> | null): Record<string, number> {
  const leftovers: Record<string, number> = {};
  if (b?.leftovers && typeof b.leftovers === "object") {
    for (const [batchCode, kg] of Object.entries(b.leftovers as Record<string, unknown>)) {
      leftovers[batchCode] = Number(kg) || 0;
    }
  }
  return leftovers;
}

export async function PATCH(req: Request, { params }: { params: Promise<{ code: string }> }) {
  return route(() => withIdempotency(req, async () => {
    const user = await getSessionUser();
    if (!user) return fail("Sign in required", 401);
    const { code } = await params;
    const existing = await getPackingRun(code);
    if (!existing) return fail("Packing run not found", 404);
    const b = await req.json().catch(() => null);

    if (existing.status === "completed") {
      if (!can(user, "admin")) return fail("Admin only", 403);
      const edit: PackingRunEditInput = {};
      if (b?.packSizeG !== undefined) edit.packSizeG = Number(b.packSizeG);
      if (b?.bagsFilled !== undefined) edit.bagsFilled = Number(b.bagsFilled);
      if (b?.leftovers && typeof b.leftovers === "object") edit.leftovers = parseLeftovers(b);
      const run = await updatePackingRun({ runCode: code, edit, by: user.username });
      return ok({ run });
    }

    const packSizeG = Number(b?.packSizeG);
    const bagsFilled = Number(b?.bagsFilled);
    if (!(packSizeG > 0)) return fail("packSizeG must be positive");
    if (!Number.isInteger(bagsFilled) || bagsFilled <= 0) return fail("bagsFilled must be a positive whole number");
    const leftovers = parseLeftovers(b);

    const run = await returnPacking({ runCode: code, packSizeG, bagsFilled, leftovers, packedBy: user.username });
    return ok({ run });
  }));
}
