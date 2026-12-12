import { voidManualInventoryEntry } from "@/lib/manualInventory";
import { getSessionUser, can } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";
import { withIdempotency } from "@/lib/idempotency";

// DELETE /api/inventory/manual/:id — void (reverse) a manual entry, admin only.
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return route(() => withIdempotency(_req, async () => {
    const user = await getSessionUser();
    if (!user) return fail("Sign in required", 401);
    if (!can(user, "admin")) return fail("Admin only", 403);
    const { id } = await params;
    try {
      await voidManualInventoryEntry({ id: Number(id), by: user.username });
      return ok({ voided: Number(id) });
    } catch (e) {
      return fail(e instanceof Error ? e.message : "Could not void this entry");
    }
  }));
}
