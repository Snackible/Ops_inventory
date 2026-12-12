import { addManualInventoryEntries, listManualInventoryEntries, type ManualInventoryLine } from "@/lib/manualInventory";
import { getSessionUser, can } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";
import { withIdempotency } from "@/lib/idempotency";

// GET  /api/inventory/manual?limit=50 — recent manual entries, admin only.
// POST /api/inventory/manual  { entryDate, reason, lines: [{kind, sku?, flavourCode?, productName?, qty}] }
export async function GET(req: Request) {
  return route(async () => {
    const user = await getSessionUser();
    if (!user) return fail("Sign in required", 401);
    if (!can(user, "admin")) return fail("Admin only", 403);
    const limit = Number(new URL(req.url).searchParams.get("limit")) || 50;
    const entries = await listManualInventoryEntries(limit);
    return ok({ entries });
  });
}

export async function POST(req: Request) {
  return route(() => withIdempotency(req, async () => {
    const user = await getSessionUser();
    if (!user) return fail("Sign in required", 401);
    if (!can(user, "admin")) return fail("Admin only", 403);
    const b = await req.json().catch(() => null);
    if (!b) return fail("Invalid body");
    if (!Array.isArray(b.lines) || b.lines.length === 0) return fail("Add at least one line");

    const lines: ManualInventoryLine[] = b.lines.map((l: Record<string, unknown>) => ({
      kind: l.kind === "raw" ? "raw" : "packed",
      sku: typeof l.sku === "string" ? l.sku : null,
      flavourCode: typeof l.flavourCode === "string" ? l.flavourCode : null,
      productName: typeof l.productName === "string" ? l.productName : null,
      qty: Number(l.qty),
    }));

    try {
      const entries = await addManualInventoryEntries({
        entryDate: String(b.entryDate ?? ""),
        reason: String(b.reason ?? ""),
        lines,
        actor: user.username,
      });
      return ok({ entries }, 201);
    } catch (e) {
      return fail(e instanceof Error ? e.message : "Could not add the manual entry");
    }
  }));
}
