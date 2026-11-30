import { createPackingRun, listPackingRuns, type PackingSourceInput } from "@/lib/packing";
import { getSessionUser } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";

// GET  /api/packing/runs  — recent packing runs.
// POST /api/packing/runs  { sources:[{batchCode, role, inputKg, leftoverKg?}],
//                           packSizeG, bagsFilled, fifoReason? }
export async function GET() {
  return route(async () => {
    const runs = await listPackingRuns();
    return ok({ runs });
  });
}

export async function POST(req: Request) {
  return route(async () => {
    const user = await getSessionUser();
    if (!user) return fail("Sign in required", 401);
    const b = await req.json().catch(() => null);
    if (!b || !Array.isArray(b.sources) || b.sources.length === 0) {
      return fail("sources is required");
    }
    const sources: PackingSourceInput[] = b.sources.map((s: Record<string, unknown>) => ({
      batchCode: String(s.batchCode ?? ""),
      role: String(s.role ?? "primary"),
      inputKg: Number(s.inputKg),
      leftoverKg: s.leftoverKg == null ? 0 : Number(s.leftoverKg),
    }));
    for (const s of sources) {
      if (!s.batchCode) return fail("each source needs a batchCode");
      if (!Number.isFinite(s.inputKg) || s.inputKg < 0) return fail("inputKg must be a number >= 0");
    }
    const packSizeG = Number(b.packSizeG);
    const bagsFilled = Number(b.bagsFilled);
    if (!(packSizeG > 0)) return fail("packSizeG must be positive");
    if (!Number.isInteger(bagsFilled) || bagsFilled <= 0) return fail("bagsFilled must be a positive whole number");

    const run = await createPackingRun({
      sources,
      packSizeG,
      bagsFilled,
      fifoReason: typeof b.fifoReason === "string" ? b.fifoReason : null,
      packedBy: user.username,
    });
    return ok({ run }, 201);
  });
}
