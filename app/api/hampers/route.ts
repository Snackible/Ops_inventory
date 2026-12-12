import { listHampers, createHamperBatch, type HamperStatus, type HamperItemInput } from "@/lib/hampers";
import { getSessionUser } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";
import { withIdempotency } from "@/lib/idempotency";

// GET  /api/hampers?status=submitted|approved|rejected
// POST /api/hampers  { boxName, boxPresetId?, maxItems?, quantity, items:[{sku?,label?,qtyPerHamper,isAddon?}], clientRef?, overLimitReason? }
export async function GET(req: Request) {
  return route(async () => {
    const status = new URL(req.url).searchParams.get("status") as HamperStatus | null;
    const hampers = await listHampers(status ?? undefined);
    return ok({ hampers });
  });
}

export async function POST(req: Request) {
  return route(() => withIdempotency(req, async () => {
    const user = await getSessionUser();
    if (!user) return fail("Sign in required", 401);
    const b = await req.json().catch(() => null);
    if (!b || typeof b.boxName !== "string") return fail("boxName is required");
    const quantity = Number(b.quantity);
    if (!Number.isInteger(quantity) || quantity <= 0) return fail("quantity must be a positive whole number");
    if (!Array.isArray(b.items) || b.items.length === 0) return fail("items are required");
    const items: HamperItemInput[] = b.items.map((i: Record<string, unknown>) => ({
      sku: typeof i.sku === "string" ? i.sku : undefined,
      label: typeof i.label === "string" ? i.label : undefined,
      qtyPerHamper: Number(i.qtyPerHamper),
      isAddon: Boolean(i.isAddon),
    }));
    for (const i of items) if (!Number.isInteger(i.qtyPerHamper) || i.qtyPerHamper <= 0) return fail("each item needs a positive qty");
    try {
      const hamper = await createHamperBatch({
        boxName: b.boxName,
        boxPresetId: typeof b.boxPresetId === "string" ? b.boxPresetId : null,
        maxItems: b.maxItems == null ? null : Number(b.maxItems),
        quantity,
        items,
        clientRef: typeof b.clientRef === "string" ? b.clientRef : null,
        overLimitReason: typeof b.overLimitReason === "string" ? b.overLimitReason : null,
        packedBy: user.username,
      });
      return ok({ hamper }, 201);
    } catch (e) {
      return fail(e instanceof Error ? e.message : "Could not create hamper batch");
    }
  }));
}
