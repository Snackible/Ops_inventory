import { checkoutPacking, listPackingRuns, type PackingSourceInput, type PackingRunStatus } from "@/lib/packing";
import { getSessionUser } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";
import { withIdempotency } from "@/lib/idempotency";

// GET  /api/packing/runs?status=checked_out|completed  — recent packing runs.
// POST /api/packing/runs  { sources:[{batchCode, role, inputKg}], fifoReason? }
//   Step 1: checks bulk kg out of the batch(es). Use PATCH /api/packing/runs/:code
//   to return the leftover and complete the run (lib/packing.ts).
export async function GET(req: Request) {
  return route(async () => {
    const status = new URL(req.url).searchParams.get("status") as PackingRunStatus | null;
    const runs = await listPackingRuns({ status: status ?? undefined });
    return ok({ runs });
  });
}

export async function POST(req: Request) {
  return route(() => withIdempotency(req, async () => {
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
    }));
    for (const s of sources) {
      if (!s.batchCode) return fail("each source needs a batchCode");
      if (!Number.isFinite(s.inputKg) || s.inputKg <= 0) return fail("inputKg must be a positive number");
    }

    const run = await checkoutPacking({
      sources,
      fifoReason: typeof b.fifoReason === "string" ? b.fifoReason : null,
      packedBy: user.username,
    });
    return ok({ run }, 201);
  }));
}
