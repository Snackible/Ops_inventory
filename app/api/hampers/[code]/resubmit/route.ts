import { resubmitHamper } from "@/lib/hampers";
import { getSessionUser } from "@/lib/session";
import { ok, fail, route } from "@/lib/api";
import { withIdempotency } from "@/lib/idempotency";

// POST /api/hampers/:code/resubmit — packer resubmits a rejected batch.
export async function POST(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  return route(() => withIdempotency(_req, async () => {
    const user = await getSessionUser();
    if (!user) return fail("Sign in required", 401);
    const { code } = await params;
    try {
      const hamper = await resubmitHamper(code, user.username);
      return ok({ hamper });
    } catch (e) {
      return fail(e instanceof Error ? e.message : "Resubmit failed");
    }
  }));
}
