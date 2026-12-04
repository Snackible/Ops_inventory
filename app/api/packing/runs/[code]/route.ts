import { getPackingRun, returnPacking } from "@/lib/packing";
import { getSessionUser } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";

// GET   /api/packing/runs/:code — one run with its sources.
// PATCH /api/packing/runs/:code  { packSizeG, bagsFilled, leftovers: {batchCode: kg} }
//   Step 2: weighs the leftover back in and completes a checked-out run.
export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  return route(async () => {
    const { code } = await params;
    const run = await getPackingRun(code);
    if (!run) return fail("Packing run not found", 404);
    return ok({ run });
  });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ code: string }> }) {
  return route(async () => {
    const user = await getSessionUser();
    if (!user) return fail("Sign in required", 401);
    const { code } = await params;
    const b = await req.json().catch(() => null);
    const packSizeG = Number(b?.packSizeG);
    const bagsFilled = Number(b?.bagsFilled);
    if (!(packSizeG > 0)) return fail("packSizeG must be positive");
    if (!Number.isInteger(bagsFilled) || bagsFilled <= 0) return fail("bagsFilled must be a positive whole number");

    const leftovers: Record<string, number> = {};
    if (b?.leftovers && typeof b.leftovers === "object") {
      for (const [batchCode, kg] of Object.entries(b.leftovers as Record<string, unknown>)) {
        leftovers[batchCode] = Number(kg) || 0;
      }
    }

    const run = await returnPacking({ runCode: code, packSizeG, bagsFilled, leftovers, packedBy: user.username });
    return ok({ run });
  });
}
