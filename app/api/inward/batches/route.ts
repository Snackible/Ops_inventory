import { listBatches, registerBatch, type BatchStatus } from "@/lib/batches";
import { getSessionUser } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";
import { withIdempotency } from "@/lib/idempotency";

// GET  /api/inward/batches?status=pending|accepted|held|rejected
// POST /api/inward/batches  { flavourCode, vendorCode, productName, quantityKg, uom?: "kg"|"pcs",
//                             arrivalDate, mfgDate?, bestBefore?, poRef?, labelPhotoUrl?, invoiceUrl? }
export async function GET(req: Request) {
  return route(async () => {
    const status = new URL(req.url).searchParams.get("status") as BatchStatus | null;
    const batches = await listBatches(status ?? undefined);
    return ok({ batches });
  });
}

export async function POST(req: Request) {
  return route(() => withIdempotency(req, async () => {
    const user = await getSessionUser();
    if (!user) return fail("Sign in required", 401);
    const b = await req.json().catch(() => null);
    if (!b || typeof b.flavourCode !== "string" || typeof b.vendorCode !== "string") {
      return fail("flavourCode and vendorCode are required");
    }
    const quantityKg = Number(b.quantityKg);
    if (!(quantityKg > 0)) return fail("quantityKg must be a positive number");
    if (typeof b.arrivalDate !== "string" || !b.arrivalDate) {
      return fail("arrivalDate is required");
    }
    const batch = await registerBatch({
      flavourCode: b.flavourCode,
      vendorCode: b.vendorCode,
      productName: typeof b.productName === "string" ? b.productName : b.flavourCode,
      quantityKg,
      uom: b.uom === "pcs" ? "pcs" : "kg",
      arrivalDate: b.arrivalDate,
      mfgDate: b.mfgDate ?? null,
      bestBefore: b.bestBefore ?? null,
      poRef: b.poRef ?? null,
      labelPhotoUrl: typeof b.labelPhotoUrl === "string" ? b.labelPhotoUrl : null,
      invoiceUrl: typeof b.invoiceUrl === "string" ? b.invoiceUrl : null,
      registeredBy: user.username,
    });
    return ok({ batch }, 201);
  }));
}
